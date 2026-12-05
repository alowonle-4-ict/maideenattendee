import { GraduationCap } from "lucide-react";

/** Shown to users whose institution hasn't switched the LMS on. */
export function LmsNotEnabled({
  institutionName,
  isAdmin,
}: {
  institutionName: string | null;
  isAdmin: boolean;
}) {
  return (
    <main className="container flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <GraduationCap className="h-7 w-7 text-muted-foreground" aria-hidden />
      </span>
      <h1 className="font-display text-2xl font-bold">The LMS isn&apos;t enabled for {institutionName ?? "your institution"}</h1>
      <p className="text-muted-foreground">
        {isAdmin
          ? "Your institution uses MaideenAttendee for attendance. To add courses, video lessons and quizzes, contact the MaideenAttendee team to enable the LMS."
          : "Your institution uses MaideenAttendee for attendance only. If you expected to find courses here, ask your institution's administrator."}
      </p>
      <p className="text-sm text-muted-foreground">Attendance in MaideenAttendee isn&apos;t affected.</p>
    </main>
  );
}
