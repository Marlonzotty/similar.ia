type LaudoPaths = {
  checksum_sha256: string;
  archived_path: string;
  searchable_pdf_path: string | null;
};

type StorageActions = {
  exists: (path: string) => Promise<boolean>;
  put: (key: string, path: string) => Promise<void>;
};

export async function migrateLaudoFiles(row: LaudoPaths, bucket: string, { exists, put }: StorageActions) {
  const prefix = `r2://${bucket}/`;
  const hash = row.checksum_sha256;
  const uploads: { key: string; path: string }[] = [];

  function plan(path: string, folder: "originals" | "searchable") {
    if (path.startsWith("r2://")) {
      if (!path.startsWith(prefix) || path.length <= prefix.length) throw new Error("Invalid R2 reference");
      return path;
    }
    const key = `${folder}/${hash.slice(0, 2)}/${hash}.pdf`;
    uploads.push({ key, path });
    return prefix + key;
  }

  const archivedPath = plan(row.archived_path, "originals");
  const searchablePdfPath = row.searchable_pdf_path === null ? null
    : row.searchable_pdf_path === row.archived_path ? archivedPath
    : plan(row.searchable_pdf_path, "searchable");

  for (const { path } of uploads) {
    if (!await exists(path)) throw new Error("Local PDF missing");
  }
  for (const { key, path } of uploads) await put(key, path);
  return { archivedPath, searchablePdfPath };
}
