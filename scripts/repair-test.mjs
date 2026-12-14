// The safety net for a page whose script does not run (14 Dec 2026: the user's installed app was left on the
// bare start page after a half-finished update, with nothing to say so). index.html's own small script offers a
// Repair button when the app's script has not run to its end 12 seconds after the page loaded; Repair removes
// the app's service worker and cache (not scores, notes or settings) and reloads.
//   1. a healthy start shows no banner (waited past the 12 s);
//   2. with the stored copy missing the app's script and the network not giving it either, the banner appears
//      after about 12 s and the page is bare (no version line);
//   3. Repair (the network now good) brings the app up, keeps what the reader had saved, leaves no banner.
//
// Needs a production build: (cd app && npm run build)
// Usage: node scripts/repair-test.mjs [dist dir = app/dist]      Runs on 127.0.0.1:5192 in a profile of its own.

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "app/package.json"))("playwright");
const dist = path.resolve(process.argv[2] || path.join(root, "app/dist"));
const pre = JSON.parse(fs.readFileSync(path.join(dist, "precache.json"), "utf8"));
const script = pre.files.find((f) => /^assets\/index-.*\.js$/.test(f.url)).url;

let breakScript = false;
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) {
        p += "index.html";
    }
    const file = path.join(dist, p);
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory() || (breakScript && p === "/" + script)) {
        res.writeHead(404).end();
        return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(5192, "127.0.0.1", r));
const url = "http://127.0.0.1:5192/";

let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ps-repair-"));
const ctx = await chromium.launchPersistentContext(profile);
const page = ctx.pages()[0] || await ctx.newPage();
const ready = () => page.waitForFunction(() => document.getElementById("status")?.textContent.startsWith("Ready"), null, { timeout: 120000 });
const bar = () => page.evaluate(() => !!document.getElementById("repair-bar"));

// 1. healthy
await page.goto(url);
await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 300000 });
await ready();
await page.evaluate(() => localStorage.setItem("pocketscore.repairtest", "kept"));
await page.waitForTimeout(13500);
check(!(await bar()), "a healthy start shows no repair banner after 13.5 s");

// 2. the stored copy loses the app's script, and the network does not give it either
await page.evaluate(async (s) => {
    for (const key of await caches.keys()) {
        const c = await caches.open(key);
        for (const req of await c.keys()) {
            if (req.url.endsWith(s)) {
                await c.delete(req);
            }
        }
    }
}, script);
breakScript = true;
const t0 = Date.now();
await page.goto(url);
await page.waitForTimeout(6000);
check(!(await bar()), "no banner yet at 6 s");
await page.waitForSelector("#repair-bar", { timeout: 20000 });
const after = (Date.now() - t0) / 1000;
check(after > 10 && after < 20, `the banner comes up about 12 s after the load (${after.toFixed(1)} s)`);
const bare = await page.evaluate(() => ({ version: document.getElementById("version").textContent, text: document.getElementById("repair-bar").textContent }));
check(bare.version === "", `the page is bare, as on the phone (version line ${JSON.stringify(bare.version)})`);
check(/Repair/.test(bare.text), `the banner says what to do: ${JSON.stringify(bare.text)}`);

// 3. Repair, with the network good again
breakScript = false;
await page.click("#repair-bar button");
await ready();
const after3 = await page.evaluate(async () => ({
    kept: localStorage.getItem("pocketscore.repairtest"),
    bar: !!document.getElementById("repair-bar"),
    version: document.getElementById("version").textContent,
    regs: (await navigator.serviceWorker.getRegistrations()).length,
    caches: (await caches.keys()).filter((k) => k.startsWith("pocketscore-")).length,
}));
check(/^PocketScore \d/.test(after3.version), `Repair brings the app up (${after3.version})`);
check(after3.kept === "kept", "what the reader had saved on the device is still there");
check(!after3.bar, "and the banner is gone");
await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 120000 });
check(after3.regs >= 1, `the service worker is registered again (${after3.regs})`);

await ctx.close();
server.close();
fs.rmSync(profile, { recursive: true, force: true });
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
