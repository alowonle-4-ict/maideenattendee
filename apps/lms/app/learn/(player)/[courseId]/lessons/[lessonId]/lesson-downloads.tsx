import { Download, FileText } from "lucide-react";

import { formatBytes } from "@/lib/assignment-files";
import { resourceKind } from "@/lib/lesson-resources";

export type LessonFile = { id: string; file_name: string; size_bytes: number };

/** The lesson's downloadable files (slides, handouts, worksheets). */
export function LessonDownloads({ courseId, lessonId, files }: { courseId: string; lessonId: string; files: LessonFile[] }) {
  if (!files.length) return null;
  return (
    <section className="space-y-2" aria-labelledby="lesson-downloads">
      <h2 id="lesson-downloads" className="font-bold">
        Lesson files
      </h2>
      <ul className="divide-y rounded-lg border">
        {files.map((f) => (
          <li key={f.id}>
            <a
              href={`/learn/${courseId}/lessons/${lessonId}/resources/${f.id}`}
              className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted"
            >
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{f.file_name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {resourceKind(f.file_name)} · {formatBytes(f.size_bytes)}
              </span>
              <Download className="h-4 w-4 shrink-0 text-primary" aria-label="Download" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
