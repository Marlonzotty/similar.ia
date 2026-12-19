import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Report } from "@similiaria/domain";
import { env } from "../../config/env";

const execute = promisify(execFile);

export async function scanEditorialPdf(bytes: Buffer): Promise<Report["file"]["malwareScanStatus"]> {
  const scanner = env.EDITORIAL_CLAMSCAN_PATH;
  if (!scanner) return "pending";
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "similar-editorial-"));
    const file = join(directory, "document.pdf");
    await writeFile(file, bytes, { mode: 0o600 });
    const result = await execute(scanner, ["--no-summary", "--alert-encrypted=yes", "--alert-exceeds-max=yes", "--max-filesize=20M", "--max-scansize=100M", file], {
      timeout: 45_000, killSignal: "SIGKILL", maxBuffer: 64 * 1024, env: { PATH: process.env.PATH, LC_ALL: "C", TMPDIR: directory }
    });
    return result.stdout.split(/\r?\n/u).includes(`${file}: OK`) ? "clean" : "failed";
  } catch (error) {
    return (error as { code?: number }).code === 1 ? "flagged" : "failed";
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
