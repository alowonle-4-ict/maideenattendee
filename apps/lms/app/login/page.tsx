import type { Metadata } from "next";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  const { next, notice } = await searchParams;

  return (
    <main className="container flex min-h-screen items-center justify-center py-16">
      <div className="w-full max-w-sm space-y-6 rounded-xl border bg-card p-6 shadow-sm">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold">Sign in</h1>
          <p className="text-sm text-muted-foreground">
            Use your MaideenAttendee email and password.
          </p>
        </div>
        {notice === "auth_unavailable" ? (
          <p className="rounded-lg bg-muted p-3 text-sm">
            Sign-in is temporarily unavailable. Please try again shortly.
          </p>
        ) : null}
        <LoginForm next={next} />
      </div>
    </main>
  );
}
