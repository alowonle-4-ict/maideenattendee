// Rules for files students attach to assignments (tested in
// assignment-files.test.ts). The storage bucket enforces the same size and
// types (migration 20261208000000_lms_assignments.sql).

export const ASSIGNMENT_BUCKET = "lms-assignment-files";
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Extension → content type. Browsers report these types inconsistently, so the extension decides. */
export const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  zip: "application/zip",
};

export const ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(",");
export const ALLOWED_LABEL = "PDF, Word, PowerPoint, Excel, text, CSV, PNG, JPG or ZIP";

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

export type FileMeta = { name: string; size: number };

/** null when the file is acceptable, otherwise the reason it isn't. */
export function checkFile(file: FileMeta): string | null {
  const name = file.name.trim();
  if (!name) return "A file has no name.";
  if (!FILE_TYPES[extensionOf(name)]) return `"${name}" isn't an accepted type (${ALLOWED_LABEL}).`;
  if (file.size <= 0) return `"${name}" is empty.`;
  if (file.size > MAX_FILE_BYTES) return `"${name}" is larger than 10 MB.`;
  return null;
}

/** A file name safe for storage paths and download headers; keeps the extension. */
export function safeFileName(name: string): string {
  const ext = extensionOf(name);
  const base = name.trim().replace(/\.[A-Za-z0-9]{1,5}$/, "");
  const clean = base.normalize("NFKD").replace(/[^\w\- ]+/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  return `${clean || "file"}${ext ? `.${ext}` : ""}`;
}

/** <institution>/<course>/<assignment>/<student>/<random>-<name> */
export function submissionFolder(p: { institutionId: string; courseId: string; assignmentId: string; studentId: string }) {
  return `${p.institutionId}/${p.courseId}/${p.assignmentId}/${p.studentId}/`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
