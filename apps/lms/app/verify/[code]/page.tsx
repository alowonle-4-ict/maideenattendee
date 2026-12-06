import { BadgeCheck, ShieldX } from "lucide-react";
import type { Metadata } from "next";

import { formatCode } from "@/lib/certificate-utils";
import { createAdminClient } from "@/lib/supabase/admin";

// Public certificate check (no sign-in), reached from the QR code. Shows
// only what the certificate itself shows, for the one code asked about.

export const metadata: Metadata = { title: "Verify certificate", robots: { index: false } };

type Params = { params: Promise<{ code: string }> };

export default async function VerifyPage({ params }: Params) {
  const { code: raw } = await params;
  const code = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);

  const { data } = code.length === 12
    ? await createAdminClient().schema("lms").rpc("verify_certificate", { p_code: code })
    : { data: null };
  const cert = (data as { student_name: string; course_code: string; course_title: string; institution_name: string; issued_at: string; revoked: boolean }[] | null)?.[0];

  const issued = cert
    ? new Intl.DateTimeFormat("en-NG", { dateStyle: "long", timeZone: "Africa/Lagos" }).format(new Date(cert.issued_at))
    : null;

  return (
    <main className="container flex min-h-screen max-w-lg flex-col items-center justify-center gap-6 py-16 text-center">
      <p className="font-display text-lg font-bold">
        Maideen <span className="text-primary">LMS</span> certificate check
      </p>
      {!cert ? (
        <section className="space-y-3 rounded-xl border bg-card p-8">
          <ShieldX className="mx-auto h-12 w-12 text-destructive" aria-hidden />
          <h1 className="text-xl font-bold">No certificate found</h1>
          <p className="text-sm text-muted-foreground">
            There is no certificate with ID {code ? formatCode(code) : "(none)"}. Check the ID printed on the certificate.
          </p>
        </section>
      ) : cert.revoked ? (
        <section className="space-y-3 rounded-xl border border-destructive/40 bg-card p-8">
          <ShieldX className="mx-auto h-12 w-12 text-destructive" aria-hidden />
          <h1 className="text-xl font-bold">This certificate has been revoked</h1>
          <p className="text-sm text-muted-foreground">
            Certificate {formatCode(code)} for {cert.course_code} at {cert.institution_name} is no longer valid.
          </p>
        </section>
      ) : (
        <section className="w-full space-y-4 rounded-xl border border-success/40 bg-card p-8">
          <BadgeCheck className="mx-auto h-12 w-12 text-success" aria-hidden />
          <h1 className="text-xl font-bold text-success">Valid certificate</h1>
          <dl className="space-y-3 text-left text-sm">
            <Row label="Awarded to" value={cert.student_name} />
            <Row label="Course" value={`${cert.course_code} · ${cert.course_title}`} />
            <Row label="Institution" value={cert.institution_name} />
            <Row label="Issued" value={issued!} />
            <Row label="Certificate ID" value={formatCode(code)} />
          </dl>
        </section>
      )}
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b pb-2 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
