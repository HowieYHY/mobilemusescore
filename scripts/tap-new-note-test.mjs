// A tap on a note while stopped must SOUND it, also when the tap moves the play position to a different note
// (the engine used to sound the note and seek in one call; the seek cut the note off: silence or a chopped
// fragment, 10 Dec 2026). Real touch taps, the page's buffer sources are inspected for sound.
// Needs the dev server: (cd app && npx vite --port 5180 --host 127.0.0.1)
// Usage: node scripts/tap-new-note-test.mjs [score.mscz]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const score = path.join(root, "real test musescores/" + (process.argv[2] || "I am move it(howie version).mscz"));
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await page.addInitScript(() => {
  window.__src = [];
  const o = AudioContext.prototype.createBufferSource;
  AudioContext.prototype.createBufferSource = function () { const s = o.call(this), os = s.start.bind(s); const rec = {};
    s.start = (w) => { const d = s.buffer.getChannelData(0); let p = 0; for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i])); rec.when = w; rec.dur = s.buffer.duration; rec.peak = p; rec.t = performance.now(); window.__src.push(rec); return os(w); }; return s; };
});
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto("http://127.0.0.1:5180/");
await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 180000 });
await page.setInputFiles("#file-input", score);
await page.waitForFunction(() => app.state.playbackReady, null, { timeout: 180000 });
const targets = await page.evaluate(async () => { const tl = await app.engine.timeline(); const sp = app.state.score.spatium; const out = [];
  for (const [, pg, x, y, h] of tl.slice(6, 160)) { for (let yy = y; yy < y + h; yy += sp / 2) { const c = await app.engine.seekAt(pg, x + sp * 1.2, yy, 0.4 * sp, false); if (c && c.note) { out.push({ pg, ux: x + sp * 1.2, uy: yy, secs: c.secs }); break; } } if (out.length >= 4) break; }
  return out; });
await page.evaluate(() => app.engine.seek(0)); await page.waitForTimeout(300);
const tapAt = async (t) => { const { x, y } = await page.evaluate((t) => { const r = document.querySelector(".page").getBoundingClientRect(); const w = app.state.score.pages[0].w; return { x: r.left + t.ux / w * r.width, y: r.top + t.uy / w * r.width }; }, t);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
const peak = async () => page.evaluate(() => { const a = window.__src; window.__src = []; return Math.max(0, ...a.map((s) => s.peak)).toFixed(3); });
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "  ok   " : "  FAIL ") + msg); failures += ok ? 0 : 1; };
await tapAt(targets[0]); await page.waitForTimeout(9000); // the first tap starts the audio (49 MB of sounds)
check(+(await peak()) > 0.02, "the first tap sounds once the sounds are loaded");
for (const k of [0, 1, 2, 0, 3, 1, 2, 3]) { // 0 first: same place as before; the rest move to a different note
  const before = await page.evaluate(() => app.state.position);
  await tapAt(targets[k]); await page.waitForTimeout(1800);
  const p = +(await peak());
  const moved = Math.abs(before - targets[k].secs) > 0.01;
  check(p > 0.02, `tap on note ${k} (${targets[k].secs.toFixed(2)} s)${moved ? ", moving there" : ""}: sounds (peak ${p.toFixed(3)})`);
}
await page.waitForTimeout(1200);
const taps = await page.evaluate(() => app.playLog.entries.filter((e) => e.kind === "tap").map((e) => e.detail));
check(taps.length >= 1 && /tap.* while stopped.*audio running.*stopped queue/.test(taps[taps.length - 1]), "the playback log has a line about the taps: " + (taps[taps.length - 1] || "none").slice(0, 200));
await browser.close();
console.log(failures ? failures + " failure(s)" : "tapped notes sound");
process.exit(failures ? 1 : 0);
