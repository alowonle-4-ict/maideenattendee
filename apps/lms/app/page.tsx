import Link from "next/link";

export default function HomePage() {
  return (
    <main className="container flex min-h-screen flex-col items-center justify-center gap-6 py-16 text-center">
      <h1 className="font-display text-4xl font-bold tracking-tight">Maideen LMS</h1>
      <p className="max-w-xl text-muted-foreground">
        Your courses, video lessons, assessments and coding exercises. Sign in with the same
        account you use for MaideenAttendee.
      </p>
      <Link
        href="/learn"
        className="rounded-lg bg-primary px-5 py-2.5 font-medium text-primary-foreground hover:opacity-90"
      >
        Go to my courses
      </Link>
    </main>
  );
}
