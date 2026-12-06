// Copies what pdf.js fetches while it reads a PDF (fonts, character maps, decoders) into the web app's
// public folder, so a PDF opens offline like everything else. Run by `npm run dev`, `build` and
// `prepare-assets`; the copies are not committed.
//
// Usage: node scripts/copy-pdfjs.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = path.join(root, "app/node_modules/pdfjs-dist");
const to = path.join(root, "app/public/pdfjs");

if (!fs.existsSync(from)) {
    console.error("pdfjs-dist is not installed: run npm install in app/");
    process.exit(1);
}
let files = 0;
let bytes = 0;
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
    fs.mkdirSync(path.join(to, dir), { recursive: true });
    for (const name of fs.readdirSync(path.join(from, dir))) {
        const src = path.join(from, dir, name);
        const dst = path.join(to, dir, name);
        if (!fs.statSync(src).isFile()) {
            continue;
        }
        if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) {
            fs.copyFileSync(src, dst);
        }
        files++;
        bytes += fs.statSync(dst).size;
    }
}
console.log(`public/pdfjs: ${files} files, ${(bytes / 1048576).toFixed(1)} MB`);
