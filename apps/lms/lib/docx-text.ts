// Reads an uploaded Word (.docx) note as lines for parseNote(), using
// mammoth for the document and docxHtmlToLines() for the layout. Pictures
// are dropped, and files the document links to are never opened.

import mammoth from "mammoth";

import { docxHtmlToLines } from "./docx-lines.ts";

export async function docxToLines(data: Uint8Array): Promise<string[]> {
  const { value } = await mammoth.convertToHtml(
    { buffer: Buffer.from(data) },
    {
      externalFileAccess: false,
      convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
    },
  );
  return docxHtmlToLines(value);
}
