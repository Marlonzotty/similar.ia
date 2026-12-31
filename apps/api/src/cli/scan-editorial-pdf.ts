import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { EDITORIAL_PDF_MAX_BYTES, freshScanDefinitions, parseClamVersion, pdfDigest, signCleanReceipt } from "../modules/files/editorial-scan-receipt";

const execute = promisify(execFile);

// This CLI never uploads anything. Run only on a trusted, isolated scanner host.
// The private signing key is not a web credential; keep it out of the repository.
async function main() {
  const [scanner, reportId, pdfPath, privateKeyPath, outputPath] = process.argv.slice(2);
  if (process.argv.length !== 7 || !scanner || !reportId || !pdfPath || !privateKeyPath || !outputPath || !isAbsolute(scanner)) {
    throw new Error("Usage: scan:editorial -- <absolute clamscan path> <report ID> <final PDF> <private key PEM> <receipt JSON>");
  }
  const bytes = await readFile(pdfPath);
  if (!bytes.byteLength || bytes.byteLength > EDITORIAL_PDF_MAX_BYTES || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("Invalid PDF or size outside editorial upload limits.");
  }
  const directory = await mkdtemp(join(tmpdir(), "similar-local-scan-"));
  try {
    const file = join(directory, "document.pdf");
    await writeFile(file, bytes, { mode: 0o600, flag: "wx" });
    const options = {
      timeout: 120000, maxBuffer: 64 * 1024, windowsHide: true,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LC_ALL: "C", TZ: "UTC",
        TMPDIR: directory, TMP: directory, TEMP: directory }
    };
    const definition = async () => {
      const result = await execute(scanner, ["--version"], options);
      const parsed = parseClamVersion(result.stdout);
      if (!parsed || !freshScanDefinitions(parsed.definitionsAt, Date.now())) throw new Error("ClamAV daily definitions are missing or stale; run FreshClam.");
      return parsed;
    };
    const before = await definition();
    const result = await execute(scanner, ["--no-summary", "--official-db-only=yes", "--alert-encrypted=yes",
      "--alert-exceeds-max=yes", "--max-filesize=20M", "--max-scansize=100M", file], options);
    // Successful exit, exact file OK line, unchanged definitions, unchanged scanned bytes.
    if (!result.stdout.split(/\r?\n/u).includes(`${file}: OK`)) throw new Error("Scanner did not explicitly confirm this PDF as clean.");
    const after = await definition();
    if (JSON.stringify(before) !== JSON.stringify(after) || pdfDigest(await readFile(file)) !== pdfDigest(bytes)) {
      throw new Error("Definitions or file changed during scan; rescan before issuing proof.");
    }
    const receipt = signCleanReceipt({
      version: 1, receiptId: randomUUID(), reportId, sha256: pdfDigest(bytes), sizeBytes: bytes.byteLength,
      scannedAt: new Date().toISOString(), ...after, result: "clean"
    }, await readFile(privateKeyPath));
    await writeFile(outputPath, JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    process.stdout.write("Verified local scan receipt generated. No publication performed.\n");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
main().catch(() => {
  // Never print scanner output or private file paths (they may contain personal data).
  process.stderr.write("No receipt generated. Confirm PDF size/type, scanner exit, official current definitions, key and output destination.\n");
  process.exitCode = 1;
});
