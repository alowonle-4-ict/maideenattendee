import Link from "next/link";
import { ArrowLeft, Check, CloudOff, FileSpreadsheet, QrCode, ScanLine } from "lucide-react";

import { Logo } from "@/components/brand/logo";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Form side */}
      <main className="flex min-h-screen flex-col px-6 py-6 sm:px-10 lg:px-14">
        <header className="flex items-center justify-between">
          <Logo />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back to home
          </Link>
        </header>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>

        <footer className="flex flex-col gap-2 pb-16 text-xs sm:pb-0 text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} MaideenAttendee · Developed by Maideen Info Tech
          </span>
          <nav className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms
            </Link>
            <Link href="/contact" className="hover:text-foreground">
              Help
            </Link>
          </nav>
        </footer>
      </main>

      {/* Showcase side */}
      <aside className="relative m-3 hidden overflow-hidden rounded-[28px] bg-gradient-to-br from-[#4F46E5] via-[#5B3FE0] to-[#7C3AED] text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse 80% 70% at 70% 40%, #000 30%, transparent 100%)",
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-fuchsia-400/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-indigo-300/20 blur-3xl" />

        <div className="relative max-w-lg">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> QR attendance for schools
          </p>
          <h2 className="mt-6 font-display text-4xl font-semibold leading-[1.1] tracking-tight xl:text-[44px]">
            Attendance in seconds.
            <br />
            Records that hold up.
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-white/75">
            Lecturers scan, students see their record straight away, and administrators get
            registers they can trust.
          </p>
        </div>

        {/* Product preview */}
        <div className="relative mx-auto my-10 w-full max-w-md">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between text-xs text-white/70">
              <span className="inline-flex items-center gap-1.5">
                <ScanLine className="h-3.5 w-3.5" /> CSC301 · Today, 9:00
              </span>
              <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-medium text-emerald-200">Open</span>
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-white p-3 text-slate-900 shadow-lg">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
                <Check className="h-6 w-6" strokeWidth={3} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-emerald-600">Marked present</p>
                <p className="truncate text-xs text-slate-500">Student scanned · 0.4s</p>
              </div>
            </div>
            <div className="mt-4">
              <div className="flex items-end justify-between">
                <p className="text-xs text-white/70">Present</p>
                <p className="text-sm font-semibold">
                  142 <span className="font-normal text-white/60">/ 160</span>
                </p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="h-full w-[89%] rounded-full bg-gradient-to-r from-emerald-300 to-emerald-400" />
              </div>
            </div>
          </div>

          <div className="absolute -right-6 -top-6 hidden items-center gap-2 rounded-xl border border-white/15 bg-white/15 px-3 py-2 text-xs font-medium shadow-xl backdrop-blur-md xl:flex">
            <CloudOff className="h-4 w-4" /> Works offline
          </div>
        </div>

        <ul className="relative grid grid-cols-3 gap-4 border-t border-white/15 pt-6 text-sm">
          {[
            { icon: QrCode, title: "One QR per student", text: "Scanned at the door" },
            { icon: CloudOff, title: "Offline scanning", text: "Syncs when back online" },
            { icon: FileSpreadsheet, title: "Ready registers", text: "Excel and PDF exports" },
          ].map((item) => (
            <li key={item.title}>
              <item.icon className="h-5 w-5 text-white/80" />
              <p className="mt-2 font-medium">{item.title}</p>
              <p className="text-xs text-white/60">{item.text}</p>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
