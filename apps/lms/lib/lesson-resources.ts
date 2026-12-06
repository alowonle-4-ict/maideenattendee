// Rules for files lecturers attach to lessons (tested in
// lesson-resources.test.ts). The storage bucket enforces the same size and
// types (migration 20261213000000_lms_lesson_resources.sql).

import { ALLOWED_LABEL, FILE_TYPES, extensionOf, type FileMeta } from "./assignment-files.ts";

export const RESOURCE_BUCKET = "lms-lesson-resources";
export const MAX_RESOURCE_BYTES = 20 * 1024 * 1024;
export const MAX_RESOURCES_PER_LESSON = 10;
export { ACCEPT as RESOURCE_ACCEPT, ALLOWED_LABEL as RESOURCE_TYPES_LABEL } from "./assignment-files.ts";

/** null when the file is acceptable, otherwise the reason it isn't. */
export function checkResource(file: FileMeta): string | null {
  const name = file.name.trim();
  if (!name) return "A file has no name.";
  if (!FILE_TYPES[extensionOf(name)]) return `"${name}" isn't an accepted type (${ALLOWED_LABEL}).`;
  if (file.size <= 0) return `"${name}" is empty.`;
  if (file.size > MAX_RESOURCE_BYTES) return `"${name}" is larger than 20 MB.`;
  return null;
}

/** How many more files a lesson can take, or the reason it can't take `adding`. */
export function roomFor(existing: number, adding: number): string | null {
  if (adding < 1) return "Choose at least one file.";
  if (existing + adding > MAX_RESOURCES_PER_LESSON) {
    const left = Math.max(0, MAX_RESOURCES_PER_LESSON - existing);
    return left
      ? `A lesson can have up to ${MAX_RESOURCES_PER_LESSON} files; you can add ${left} more.`
      : `A lesson can have up to ${MAX_RESOURCES_PER_LESSON} files. Remove one first.`;
  }
  return null;
}

/** <institution>/<course>/<lesson>/ */
export function resourceFolder(p: { institutionId: string; courseId: string; lessonId: string }) {
  return `${p.institutionId}/${p.courseId}/${p.lessonId}/`;
}

/** A short label for the file's kind, shown beside its name. */
export function resourceKind(name: string): string {
  const ext = extensionOf(name);
  if (ext === "pdf") return "PDF";
  if (ext === "doc" || ext === "docx") return "Word";
  if (ext === "ppt" || ext === "pptx") return "PowerPoint";
  if (ext === "xls" || ext === "xlsx" || ext === "csv") return "Spreadsheet";
  if (ext === "png" || ext === "jpg" || ext === "jpeg") return "Image";
  if (ext === "zip") return "ZIP";
  return "Text";
}
