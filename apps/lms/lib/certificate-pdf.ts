import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";

import { formatCode, pdfSafeText } from "./certificate-utils.ts";

export type CertificateDetails = {
  studentName: string;
  courseCode: string;
  courseTitle: string;
  institutionName: string;
  issuedAt: Date;
  code: string;
  verifyUrl: string;
};

const NAVY = rgb(0.12, 0.165, 0.353); // MaideenAttendee primary (#1e2a5a)
const GREY = rgb(0.4, 0.42, 0.47);

/** A one-page landscape A4 certificate with a QR code to the verification page. */
export async function renderCertificatePdf(c: CertificateDetails): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafeText(`Certificate - ${c.courseCode} - ${c.studentName}`));
  pdf.setAuthor(pdfSafeText(c.institutionName));
  pdf.setCreator("Maideen LMS");

  const page = pdf.addPage([842, 595]); // A4 landscape, points
  const { width, height } = page.getSize();
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);

  // Double border.
  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: NAVY, borderWidth: 3 });
  page.drawRectangle({ x: 34, y: 34, width: width - 68, height: height - 68, borderColor: NAVY, borderWidth: 0.75 });

  // Lines wider than the page are shrunk to fit.
  const centred = (raw: string, y: number, font: typeof serif, size: number, color = NAVY) => {
    const text = pdfSafeText(raw);
    let s = size;
    while (font.widthOfTextAtSize(text, s) > width - 140 && s > 8) s -= 1;
    page.drawText(text, { x: (width - font.widthOfTextAtSize(text, s)) / 2, y, size: s, font, color });
  };

  centred(c.institutionName.toUpperCase(), height - 100, sans, 13, GREY);
  centred("Certificate of Completion", height - 160, serifBold, 40);
  centred("This certifies that", height - 215, serif, 16, GREY);
  centred(c.studentName, height - 265, serifBold, 34);
  page.drawLine({
    start: { x: width / 2 - 200, y: height - 278 },
    end: { x: width / 2 + 200, y: height - 278 },
    thickness: 0.75,
    color: GREY,
  });
  centred("has successfully completed the course", height - 310, serif, 16, GREY);
  centred(`${c.courseCode} · ${c.courseTitle}`, height - 350, serifBold, 22);

  const issued = new Intl.DateTimeFormat("en-NG", { dateStyle: "long", timeZone: "Africa/Lagos" }).format(c.issuedAt);
  page.drawText(`Issued ${issued}`, { x: 70, y: 92, size: 12, font: sans, color: NAVY });
  page.drawText(`Certificate ID ${formatCode(c.code)}`, { x: 70, y: 74, size: 10, font: sans, color: GREY });
  page.drawText("Verify at the address in the QR code", { x: 70, y: 60, size: 9, font: sans, color: GREY });

  const qr = await QRCode.toBuffer(c.verifyUrl, { margin: 1, width: 300, errorCorrectionLevel: "M" });
  const qrImage = await pdf.embedPng(qr);
  page.drawImage(qrImage, { x: width - 70 - 96, y: 54, width: 96, height: 96 });

  return pdf.save();
}
