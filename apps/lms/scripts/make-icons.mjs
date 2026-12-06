// Generates the PWA icons in public/icons from one SVG design.
// Run once with `node scripts/make-icons.mjs` after changing the design; the PNGs are committed.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(out, { recursive: true });

// scale < 1 shrinks the mark into the maskable "safe zone".
function svg({ rounded, scale = 1 }) {
  const t = (1 - scale) * 256;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/><stop offset="0.55" stop-color="#1e1b4b"/><stop offset="1" stop-color="#0c4a6e"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#bg)"/>
  <g transform="translate(${t} ${t}) scale(${scale})">
    <path d="M248 170C206 140 152 132 104 140V362C152 354 206 362 248 392Z" fill="#fff"/>
    <path d="M264 170C306 140 360 132 408 140V362C360 354 306 362 264 392Z" fill="#fff"/>
    <path d="M304 222L366 262L304 302Z" fill="#0ea5e9"/>
    <path d="M138 196h76M138 236h76M138 276h56" stroke="#c7d2fe" stroke-width="14" stroke-linecap="round"/>
  </g>
</svg>`;
}

const any = svg({ rounded: true });
const maskable = svg({ rounded: false, scale: 0.72 });
const square = svg({ rounded: false, scale: 0.86 });

writeFileSync(join(out, "icon.svg"), any);
await sharp(Buffer.from(any)).resize(192, 192).png().toFile(join(out, "icon-192.png"));
await sharp(Buffer.from(any)).resize(512, 512).png().toFile(join(out, "icon-512.png"));
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile(join(out, "icon-512-maskable.png"));
await sharp(Buffer.from(square)).resize(180, 180).png().toFile(join(out, "apple-touch-icon.png"));
await sharp(Buffer.from(any)).resize(32, 32).png().toFile(join(out, "favicon-32.png"));
console.log("icons written to", out);
