import Link from "next/link";

import { cn } from "@/lib/utils";

/** The MaideenAttendee mark: a QR scan frame with a verified check (public/brand/maideenattendee-icon.svg). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 272 272" className={cn("rounded-[25%]", className)} aria-hidden>
      <defs>
        <linearGradient id="maideen-brand-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4F46E5" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <rect width="272" height="272" rx="68" fill="url(#maideen-brand-gradient)" />
      <g fill="none" stroke="#fff" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round">
        <path d="M72 116V78h38M162 78h38v38M200 156v38h-38M110 194H72v-38" />
        <path d="m105 138 25 25 45-48" strokeWidth="17" />
      </g>
      <circle cx="200" cy="72" r="10" fill="#A7F3D0" />
    </svg>
  );
}

export function Logo({
  className,
  compact = false,
  href = "/",
  inverted = false,
}: {
  className?: string;
  compact?: boolean;
  href?: string;
  inverted?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn("group inline-flex items-center gap-2.5", className)}
      aria-label="MaideenAttendee home"
    >
      <LogoMark className="h-9 w-9 shrink-0 shadow-sm" />
      {!compact && (
        <span className={cn("font-display text-[17px] font-semibold tracking-tight", inverted && "text-white")}>
          Maideen<span className="text-brand-500 dark:text-brand-400">Attendee</span>
        </span>
      )}
    </Link>
  );
}
