// Cleans lesson HTML written in the TinyMCE editor before it is saved, so
// students' browsers only ever receive formatting, images and tables: no
// scripts, event handlers, iframes or javascript: links. Runs on the server
// on every save (tested in rich-text.test.ts).

import sanitizeHtml from "sanitize-html";

const ALLOWED_STYLES: sanitizeHtml.IOptions["allowedStyles"] = {
  "*": {
    color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
    "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
    "text-align": [/^(left|right|center|justify)$/],
    "text-decoration": [/^(underline|line-through|none)$/],
    "padding-left": [/^\d{1,3}px$/],
    // TinyMCE writes fractional sizes for table columns, e.g. width: 49.8311%.
    width: [/^\d{1,4}(\.\d+)?(px|%)$/],
    height: [/^\d{1,4}(\.\d+)?px$/],
    "border-collapse": [/^collapse$/],
  },
};

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s", "sub", "sup",
    "blockquote", "pre", "code", "span", "div", "ul", "ol", "li", "a", "img", "figure", "figcaption",
    "table", "caption", "colgroup", "col", "thead", "tbody", "tfoot", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan", "scope"],
    col: ["span"],
    "*": ["style"],
  },
  allowedStyles: ALLOWED_STYLES,
  // Links: web, email and phone only. Images: https only (uploads live in Supabase Storage).
  allowedSchemes: ["https", "http", "mailto", "tel"],
  allowedSchemesByTag: { img: ["https"] },
  allowProtocolRelative: false,
  // Drop images without a full https address (relative, http, or stripped).
  exclusiveFilter: (frame) => frame.tag === "img" && !/^https:\/\//i.test(frame.attribs.src ?? ""),
  transformTags: {
    // Links open in a new tab without giving that page access to the LMS.
    a: sanitizeHtml.simpleTransform("a", { target: "_blank", rel: "noopener noreferrer nofollow" }),
  },
};

export const MAX_LESSON_HTML = 200_000;

export function sanitizeLessonHtml(html: string): string {
  return sanitizeHtml(html.slice(0, MAX_LESSON_HTML), OPTIONS).trim();
}

/** True when a saved lesson body is HTML from the editor, not older plain text. */
export function isHtml(body: string): boolean {
  return /<\/?(p|div|h[1-6]|ul|ol|table|img|br|strong|em|span)\b/i.test(body);
}

/** Whether cleaned HTML has any visible content (text, an image or a table). */
export function hasContent(html: string): boolean {
  if (/<(img|table)\b/i.test(html)) return true;
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/&nbsp;|\s/g, "").length > 0;
}

/** Lesson HTML as plain text with line breaks between blocks, e.g. for AI question generation. */
export function htmlToPlainText(html: string): string {
  const marked = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|pre|table|ul|ol)>/gi, "\n");
  return sanitizeHtml(marked, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
