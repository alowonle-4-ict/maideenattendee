// Builds the favicon and PWA icons from public/brand/maideenattendee-icon.svg.
// Run with: node scripts/generate-icons.mjs
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(".");
const SOURCE = path.join(ROOT, "public/brand/maideenattendee-icon.svg");
const OUT_DIR = path.join(ROOT, "public/icons");

const source = await readFile(SOURCE, "utf8");

// Full-bleed square: iOS and Android apply their own corner mask, so these
// variants drop the rounded corners and transparent edges.
const square = source.replace(/<rect([^>]*?)rx="[^"]*"/, "<rect$1rx=\"0\"");

// Maskable: launchers may crop to a circle, so the mark is shrunk into the
// central safe zone (80% diameter) on a full-bleed background.
const maskable = square
  .replace(/(<g fill="none")/, '<g transform="translate(136 136) scale(0.78) translate(-136 -136)"><g fill="none"')
  .replace(/(<circle[^>]*\/>)/, "$1</g>");

async function render(svg, size, file) {
  await sharp(Buffer.from(svg), { density: Math.max(72, Math.ceil((size / 272) * 72 * 4)) })
    .resize(size, size)
    .png()
    .toFile(path.join(OUT_DIR, file));
  console.log(`  ${file} (${size}x${size})`);
}

await mkdir(OUT_DIR, { recursive: true });
console.log("Writing icons to public/icons:");
await render(source, 32, "favicon-32.png");
await render(source, 192, "icon-192.png");
await render(source, 512, "icon-512.png");
await render(square, 180, "apple-touch-icon.png");
await render(maskable, 512, "icon-512-maskable.png");
