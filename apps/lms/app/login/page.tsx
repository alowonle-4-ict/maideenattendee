import { Award, CheckCircle2, Code2, PlayCircle, Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { env } from "@/lib/env";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const FEATURES = [
  { icon: PlayCircle, title: "Video lessons", text: "Watch at your own pace; progress saves as you go." },
  { icon: Code2, title: "Hands-on coding", text: "Write and run code in the browser, even on your phone." },
  { icon: Video, title: "Live classes", text: "Join Zoom or Google Meet classes, with attendance recorded." },
  { icon: Award, title: "Certificates", text: "Finish a course and download a verifiable certificate." },
];

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2 font-display text-lg font-bold">
      <span
        className={`flex h-9 w-9 items-center justify-center rounded-lg text-sm ${
          light ? "bg-white text-primary" : "bg-primary text-primary-foreground"
        }`}
      >
        M
      </span>
      <span className={light ? "text-white" : ""}>
        Maideen <span className={light ? "text-sky-300" : "text-primary"}>LMS</span>
      </span>
    </Link>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; notice?: string }>;
}) {
  const { next, notice } = await searchParams;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel: full height on large screens, a compact header on phones */}
      <aside className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-sky-900 text-white">
        {/* Soft glows and a faint grid for depth */}
        <div aria-hidden className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-sky-500/25 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-indigo-500/25 blur-3xl" />
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
            backgroundSize: "44px 44px",
          }}
        />

        <div className="relative flex h-full flex-col gap-8 px-6 py-8 sm:px-10 lg:justify-between lg:px-14 lg:py-12">
          <Brand light />

          <div className="space-y-4 lg:space-y-6">
            <h1 className="max-w-lg font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
              Pick up right where you <span className="text-sky-300">left off.</span>
            </h1>
            <p className="max-w-md text-slate-300 lg:text-lg">
              Your courses, lessons, quizzes and live classes, all in one place.
            </p>

            <ul className="hidden max-w-lg gap-4 pt-2 sm:grid sm:grid-cols-2">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <li key={title} className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <Icon className="h-5 w-5 text-sky-300" aria-hidden />
                  <p className="mt-2 font-semibold">{title}</p>
                  <p className="mt-0.5 text-sm text-slate-300">{text}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* A small "course in progress" card, a taste of what's inside */}
          <div className="hidden max-w-sm rounded-xl bg-white p-4 text-slate-900 shadow-2xl lg:block">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-700 to-sky-500 font-display text-xs font-bold text-white">
                CSC
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">Data Structures and Algorithms</p>
                <p className="text-xs text-slate-500">Lesson 4 of 12 · Stacks and queues</p>
              </div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full w-1/3 rounded-full bg-primary" />
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden /> 33% complete
            </p>
          </div>
        </div>
      </aside>

      {/* Sign-in form */}
      <main className="flex items-center justify-center bg-background px-6 py-10 sm:px-10">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-bold tracking-tight">Welcome back</h2>
            <p className="text-muted-foreground">
              Sign in with the email and password you use for{" "}
              <span className="font-medium text-foreground">MaideenAttendee</span>.
            </p>
          </div>

          {notice === "auth_unavailable" ? (
            <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Sign-in is temporarily unavailable. Please try again shortly.
            </p>
          ) : null}
          {next ? (
            <p className="rounded-lg bg-primary/5 p-3 text-sm text-muted-foreground">
              Sign in to continue to your course.
            </p>
          ) : null}

          <LoginForm next={next} forgotPasswordUrl={`${env.attendeeUrl}/forgot-password`} />

          <div className="space-y-3 border-t pt-6 text-sm text-muted-foreground">
            <p>
              New student? Your school creates your account and enrols you in courses through MaideenAttendee.
            </p>
            <Link href="/" className="inline-flex font-medium text-primary hover:underline">
              ← Browse courses
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
