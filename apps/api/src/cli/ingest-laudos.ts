import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, copyFile, mkdir, open, readFile, readdir, rename, rm, stat } from "node:fs/promises";
import { cpus } from "node:os";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { closeDatabase } from "../db/client";
import { env } from "../config/env";
import { enrichCatalogPreview } from "../modules/ingestion/catalog-preview-service";
import { isAiProviderConfigured } from "../modules/ai/provider";
import {
  createIngestionRun,
  discoverDocument,
  finishIngestionRun,
  markDocumentFailed,
  markDocumentProcessing,
  saveExtractedDocument,
  saveInspection,
  updateRunDiscoveryCount,
  type DiscoveredDocument,
  type ExtractedPage,
  type TextChunk
} from "../modules/ingestion/repository";

type Inspection = {
  pageCount: number;
  textualPages: number;
  sparsePages: number;
  emptyPages: number;
  lowQualityPages: number;
  textCharacterCount: number;
  requiresOcr: boolean;
};

type CliOptions = {
  source: string;
  workers: number;
  limit: number | null;
  aiPreview: boolean;
};

function projectRoot() {
  return basename(process.cwd()).toLowerCase() === "api" ? resolve(process.cwd(), "../..") : process.cwd();
}

function parseArguments(): CliOptions {
  const args = process.argv.slice(2);
  const readValue = (name: string) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const source = readValue("--source");

  if (!source) {
    throw new Error("Use --source with the directory containing the PDFs");
  }

  const workers = Math.min(Math.max(Number(readValue("--workers") ?? 2), 1), 4);
  const limitValue = readValue("--limit");
  if (args.includes("--ai-preview") && (!limitValue || !Number.isInteger(Number(limitValue)) || Number(limitValue) < 1 || Number(limitValue) > 100)) {
    throw new Error("A prévia IA exige --limit de 1 a 100 para controlar os custos.");
  }

  return {
    source: resolve(source),
    workers,
    limit: limitValue ? Math.max(Number(limitValue), 1) : null,
    aiPreview: args.includes("--ai-preview")
  };
}

async function pathExists(path: string) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function listPdfs(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const nested: string[][] = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(root, entry.name);
      if (entry.isDirectory()) {
        return listPdfs(path);
      }

      return entry.isFile() && entry.name.toLowerCase().endsWith(".pdf") ? [path] : [];
    })
  );

  return nested.flat().sort((left, right) => left.localeCompare(right));
}

async function checksumFile(path: string) {
  const hash = createHash("sha256");
  const stream = createReadStream(path);
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

async function archiveOriginal(sourcePath: string, checksum: string, storageRoot: string) {
  const archivePath = resolve(storageRoot, "originals", checksum.slice(0, 2), `${checksum}.pdf`);

  if (await pathExists(archivePath)) {
    return archivePath;
  }

  await mkdir(dirname(archivePath), { recursive: true });
  const partialPath = `${archivePath}.partial-${process.pid}`;
  await rm(partialPath, { force: true });
  await copyFile(sourcePath, partialPath);
  await rename(partialPath, archivePath);
  return archivePath;
}

async function acquireIngestionLock(storageRoot: string) {
  const lockPath = resolve(storageRoot, ".ingestion.lock");

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await open(lockPath, "wx");
      await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), "utf8");
      return async () => {
        await handle.close();
        await rm(lockPath, { force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }

      const current = JSON.parse(await readFile(lockPath, "utf8")) as { pid?: number };
      let running = false;
      if (current.pid) {
        try {
          process.kill(current.pid, 0);
          running = true;
        } catch {
          running = false;
        }
      }

      if (running) {
        throw new Error(`Another ingestion process is active with PID ${current.pid}`);
      }
      await rm(lockPath, { force: true });
    }
  }

  throw new Error("Could not acquire ingestion lock");
}

function runProcess(command: string, args: string[], options: { maxOutputBytes?: number } = {}) {
  return new Promise<{ stdout: string; stderr: string }>((resolvePromise, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputBytes = 0;
    const maxOutputBytes = options.maxOutputBytes ?? 2 * 1024 * 1024;

    child.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes <= maxOutputBytes) {
        stdout.push(chunk);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      const stderrText = Buffer.concat(stderr).toString("utf8");
      if (code !== 0) {
        reject(new Error(`${command} exited with code ${code}: ${stderrText.slice(-3_000)}`));
        return;
      }
      resolvePromise({ stdout: Buffer.concat(stdout).toString("utf8"), stderr: stderrText });
    });
  });
}

async function inspectPdf(helperPath: string, pdfPath: string): Promise<Inspection> {
  const result = await runProcess("python", [helperPath, "inspect", pdfPath]);
  return JSON.parse(result.stdout.trim()) as Inspection;
}

async function runOcr(inputPath: string, outputPath: string, mode: "skip" | "redo" | "force" = "skip") {
  await mkdir(dirname(outputPath), { recursive: true });
  const partialPath = `${outputPath}.partial-${process.pid}`;
  await rm(partialPath, { force: true });

  const workerJobs = Math.max(1, Math.min(2, Math.floor(cpus().length / 2)));
  const args = [
    "run",
    "--rm",
    "-i",
    env.LAUD_OCR_IMAGE,
    "--mode",
    mode,
    "-l",
    "por+eng",
    "--output-type",
    "pdf",
    "--optimize",
    "1",
    "--jobs",
    String(workerJobs),
    "--tesseract-timeout",
    "300",
    "-",
    "-"
  ];
  if (mode !== "redo") {
    args.splice(8, 0, "--rotate-pages", "--deskew", "--clean");
  }
  const child = spawn("docker", args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const stderr: Buffer[] = [];
  child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
  const exitPromise = new Promise<number>((resolvePromise, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolvePromise(code ?? 1));
  });

  const inputPipeline = pipeline(createReadStream(inputPath), child.stdin);
  const outputPipeline = pipeline(child.stdout, createWriteStream(partialPath));
  try {
    const [exit, input, output] = await Promise.allSettled([exitPromise, inputPipeline, outputPipeline]);
    if (exit.status === "rejected") throw exit.reason;
    if (exit.value !== 0) {
      throw new Error(`OCR failed with code ${exit.value}: ${Buffer.concat(stderr).toString("utf8").slice(-3_000)}`);
    }
    if (input.status === "rejected") throw input.reason;
    if (output.status === "rejected") throw output.reason;
    await rename(partialPath, outputPath);
  } finally {
    await rm(partialPath, { force: true });
  }
}

async function extractPages(helperPath: string, pdfPath: string, tempPath: string) {
  await runProcess("python", [helperPath, "extract", pdfPath, tempPath]);
  const lines = (await readFile(tempPath, "utf8")).split(/\r?\n/u).filter(Boolean);
  return lines.map((line) => JSON.parse(line) as ExtractedPage);
}

function buildChunks(pages: ExtractedPage[], maxCharacters = 12_000): TextChunk[] {
  const chunks: TextChunk[] = [];
  let pageStart = 1;
  let pageEnd = 1;
  let content = "";

  const flush = () => {
    if (!content.trim()) {
      return;
    }
    chunks.push({
      index: chunks.length,
      pageStart,
      pageEnd,
      text: content.trim()
    });
    content = "";
  };

  for (const page of pages) {
    const pageContent = `--- Página ${page.pageNumber} ---\n${page.text}\n`;
    if (content && content.length + pageContent.length > maxCharacters) {
      flush();
      pageStart = page.pageNumber;
    }
    if (!content) {
      pageStart = page.pageNumber;
    }
    pageEnd = page.pageNumber;

    if (pageContent.length <= maxCharacters) {
      content += pageContent;
      continue;
    }

    for (let offset = 0; offset < pageContent.length; offset += maxCharacters) {
      content = pageContent.slice(offset, offset + maxCharacters);
      flush();
    }
  }
  flush();
  return chunks;
}

async function processDocument(input: {
  runId: string;
  document: DiscoveredDocument;
  storageRoot: string;
  helperPath: string;
  position: number;
  total: number;
}) {
  const { document } = input;
  const shortId = document.checksumSha256.slice(0, 10);
  const tempJsonl = resolve(input.storageRoot, "tmp", `${document.id}.jsonl`);

  process.stdout.write(`[${input.position}/${input.total}] ${shortId} iniciando\n`);
  await markDocumentProcessing(input.runId, document.id);

  try {
    const before = await inspectPdf(input.helperPath, document.archivedPath);
    await saveInspection(document.id, before);
    let searchablePdfPath = document.archivedPath;
    let ocrApplied = false;

    if (before.requiresOcr) {
      searchablePdfPath = resolve(
        input.storageRoot,
        "ocr",
        document.checksumSha256.slice(0, 2),
        `${document.checksumSha256}.pdf`
      );
      if (!(await pathExists(searchablePdfPath))) {
        process.stdout.write(`[${input.position}/${input.total}] ${shortId} OCR\n`);
        await runOcr(document.archivedPath, searchablePdfPath);
      }
      ocrApplied = true;
    }

    const after = await inspectPdf(input.helperPath, searchablePdfPath);
    let verifiedInspection = after;

    if (ocrApplied && after.textCharacterCount < Math.max(500, after.pageCount * 40)) {
      const redoPath = `${searchablePdfPath}.redo.pdf`;
      const forcePath = `${searchablePdfPath}.force.pdf`;
      process.stdout.write(`[${input.position}/${input.total}] ${shortId} OCR de recuperação\n`);

      try {
        await runOcr(document.archivedPath, redoPath, "redo");
        const redoInspection = await inspectPdf(input.helperPath, redoPath);
        if (redoInspection.textCharacterCount > verifiedInspection.textCharacterCount) {
          await rm(searchablePdfPath, { force: true });
          await rename(redoPath, searchablePdfPath);
          verifiedInspection = redoInspection;
        } else {
          await rm(redoPath, { force: true });
        }
      } catch {
        await rm(redoPath, { force: true });
      }

      if (verifiedInspection.textCharacterCount < Math.max(500, verifiedInspection.pageCount * 40)) {
        await runOcr(document.archivedPath, forcePath, "force");
        const forceInspection = await inspectPdf(input.helperPath, forcePath);
        if (forceInspection.textCharacterCount > verifiedInspection.textCharacterCount) {
          await rm(searchablePdfPath, { force: true });
          await rename(forcePath, searchablePdfPath);
          verifiedInspection = forceInspection;
        } else {
          await rm(forcePath, { force: true });
        }
      }
    }

    if (verifiedInspection.pageCount !== before.pageCount) {
      throw new Error(`Page count changed from ${before.pageCount} to ${verifiedInspection.pageCount}`);
    }

    await mkdir(dirname(tempJsonl), { recursive: true });
    const pages = await extractPages(input.helperPath, searchablePdfPath, tempJsonl);
    const qualityNotes: string[] = [];
    const lowQualityPages = pages.filter((page) => page.qualityStatus !== "textual").length;
    const nonEmptyCharacters = pages.reduce((sum, page) => sum + page.characterCount, 0);

    if (pages.length !== before.pageCount) {
      qualityNotes.push(`Extração retornou ${pages.length} de ${before.pageCount} páginas.`);
    }
    if (lowQualityPages > Math.max(2, Math.ceil(pages.length * 0.1))) {
      qualityNotes.push(`${lowQualityPages} páginas permanecem vazias, esparsas ou com baixa qualidade.`);
    }
    if (nonEmptyCharacters < Math.max(500, pages.length * 40)) {
      qualityNotes.push("Quantidade de texto extraído abaixo do limiar esperado.");
    }

    await saveExtractedDocument({
      runId: input.runId,
      documentId: document.id,
      searchablePdfPath,
      ocrApplied,
      pages,
      chunks: buildChunks(pages),
      qualityStatus: qualityNotes.length ? "needs_review" : "passed",
      qualityNotes,
      aiConfigured: isAiProviderConfigured()
    });
    process.stdout.write(
      `[${input.position}/${input.total}] ${shortId} concluído páginas=${pages.length} caracteres=${nonEmptyCharacters} qualidade=${qualityNotes.length ? "revisar" : "ok"}\n`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await markDocumentFailed(input.runId, document.id, message);
    process.stderr.write(`[${input.position}/${input.total}] ${shortId} falhou: ${message.slice(0, 500)}\n`);
  } finally {
    await rm(tempJsonl, { force: true });
  }
}

async function runWithConcurrency<T>(items: T[], concurrency: number, callback: (item: T, index: number) => Promise<void>) {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      await callback(items[index]!, index);
    }
  });
  await Promise.all(workers);
}

async function main() {
  const options = parseArguments();
  const root = projectRoot();
  const storageRoot = isAbsolute(env.LAUD_STORAGE_DIR)
    ? env.LAUD_STORAGE_DIR
    : resolve(root, env.LAUD_STORAGE_DIR);
  const helperPath = resolve(root, "scripts/pdf_extract.py");
  const sourceInfo = await stat(options.source);
  if (!sourceInfo.isDirectory()) {
    throw new Error("The source path is not a directory");
  }

  await mkdir(storageRoot, { recursive: true });
  const releaseLock = await acquireIngestionLock(storageRoot);

  try {
    const runId = await createIngestionRun(options.source);
    const discoveredPdfs = await listPdfs(options.source);
    const pdfs = options.limit ? discoveredPdfs.slice(0, options.limit) : discoveredPdfs;
    const pendingById = new Map<string, DiscoveredDocument>();
    process.stdout.write(`Lote ${runId}: descobertos ${pdfs.length} PDFs.\n`);

    for (let index = 0; index < pdfs.length; index += 1) {
      const sourcePath = pdfs[index]!;
      const checksumSha256 = await checksumFile(sourcePath);
      const archivedPath = await archiveOriginal(sourcePath, checksumSha256, storageRoot);
      const fileInfo = await stat(sourcePath);
      const document = await discoverDocument({
        runId,
        checksumSha256,
        originalFilename: basename(sourcePath),
        sourcePath,
        relativePath: relative(options.source, sourcePath),
        archivedPath,
        sizeBytes: fileInfo.size
      });

      if (document.shouldProcess) {
        pendingById.set(document.id, document);
      }

      if ((index + 1) % 25 === 0 || index + 1 === pdfs.length) {
        process.stdout.write(`Descoberta e arquivo: ${index + 1}/${pdfs.length}\n`);
      }
    }

    await updateRunDiscoveryCount(runId, pdfs.length);
    const pending = Array.from(pendingById.values());
    process.stdout.write(`Processamento: ${pending.length} pendentes, ${pdfs.length - pending.length} já concluídos.\n`);
    await runWithConcurrency(pending, options.workers, (document, index) =>
      processDocument({
        runId,
        document,
        storageRoot,
        helperPath,
        position: index + 1,
        total: pending.length
      })
    );
    if (options.aiPreview) {
      for (const document of pending) {
        const result = await enrichCatalogPreview(document.id);
        process.stdout.write(`Prévia IA ${document.checksumSha256.slice(0, 10)}: ${result.kind}\n`);
        if (result.kind === "no_key" || result.kind === "provider_failed") break;
      }
    }
    await finishIngestionRun(runId);
    process.stdout.write(`Lote ${runId} finalizado.\n`);
  } finally {
    await releaseLock();
  }
}

main()
  .catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
