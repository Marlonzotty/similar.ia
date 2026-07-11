type StoredReportFile = {
  filename: string;
  mimeType: "application/pdf";
  bytes: Buffer;
};

const reportFiles = new Map<string, StoredReportFile>();

export function saveReportFile(reportId: string, file: StoredReportFile) {
  reportFiles.set(reportId, file);
}

export function getReportFile(reportId: string) {
  return reportFiles.get(reportId) ?? null;
}

export function deleteReportFile(reportId: string) {
  reportFiles.delete(reportId);
}

export function resetReportFileStore() {
  reportFiles.clear();
}
