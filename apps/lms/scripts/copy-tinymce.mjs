// Copies the self-hosted TinyMCE editor into public/tinymce so the LMS
// serves it itself (no TinyMCE cloud account or API key needed). Runs
// automatically before `dev` and `build`; the copy is not committed.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const source = dirname(require.resolve("tinymce/package.json"));
const target = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "tinymce");

if (existsSync(target)) rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const entry of ["tinymce.min.js", "license.md", "icons", "models", "plugins", "skins", "themes"]) {
  cpSync(join(source, entry), join(target, entry), {
    recursive: true,
    // Only the minified files are needed in the browser.
    filter: (path) => !/\.(d\.ts|md)$/.test(path) || path.endsWith("license.md"),
  });
}
console.log(`TinyMCE copied to ${target}`);
