import { NextResponse, type NextRequest } from "next/server";

import { renderCertificatePdf } from "@/lib/certificate-pdf";
import { issueCertificate, verifyUrl } from "@/lib/certificates";
import { createClient } from "@/lib/supabase/server";

/** Issues (first time) and downloads the student's certificate as a PDF. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/learn/${courseId}`, request.url));

  const result = await issueCertificate(supabase, courseId, user.id);
  if (!result.ok) {
    const back = new URL(`/learn/${courseId}`, request.url);
    back.searchParams.set("certificate_error", result.message);
    return NextResponse.redirect(back);
  }

  const c = result.certificate;
  const pdf = await renderCertificatePdf({
    studentName: c.student_name,
    courseCode: c.course_code,
    courseTitle: c.course_title,
    institutionName: c.institution_name,
    issuedAt: new Date(c.issued_at),
    code: c.code,
    verifyUrl: verifyUrl(c.code),
  });
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="certificate-${c.course_code}-${c.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
