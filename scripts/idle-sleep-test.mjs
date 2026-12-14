// The stopped stream (12 Dec 2026): a phone ran dry 13 times a second on the silence streamed while stopped, and a tapped note
// that landed on it was chopped until Play. Stopped and silent, the audio worker now stops rendering; a tapped note wakes it
// and starts a clean run. Checks, on the PC: after a stop and ~4 s of silence nothing is queued and no dry spell is counted
// (the old stream kept ~50-90 ms queued all the time); then a real touch tap on a note, after that rest, sounds at once with
// its whole sound (not a fragment), several times, with rests of different lengths.
// Needs the dev server: (cd app && npx vite --port 5180 --host 127.0.0.1)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "app/package.json"))("playwright");
const score = path.join(root, "real test musescores/" + (process.argv[2] || "I am move it(howie version).mscz"));
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await page.addInitScript(() => {
  window.__src = [];
  const o = AudioContext.prototype.createBufferSource;
  AudioContext.prototype.createBufferSource = function () { const s = o.call(this), os = s.start.bind(s); const rec = {};
    s.start = (w) => { const d = s.buffer.getChannelData(0); let p = 0; for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i])); rec.when = w; rec.peak = p; rec.t = performance.now(); window.__src.push(rec); return os(w); }; return s; };
});
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto("http://127.0.0.1:5180/");
await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 180000 });
await page.setInputFiles("#file-input", score);
await page.waitForFunction(() => app.state.playbackReady, null, { timeout: 180000 });
const targets = await page.evaluate(async () => { const tl = await app.engine.timeline(); const sp = app.state.score.spatium; const out = [];
  for (const [, pg, x, y, h] of tl.slice(6, 160)) { for (let yy = y; yy < y + h; yy += sp / 2) { const c = await app.engine.seekAt(pg, x + sp * 1.2, yy, 0.4 * sp, false); if (c && c.note) { out.push({ pg, ux: x + sp * 1.2, uy: yy, secs: c.secs }); break; } } if (out.length >= 3) break; }
  return out; });
const tapAt = async (t) => { const { x, y } = await page.evaluate((t) => { const r = document.querySelector(".page").getBoundingClientRect(); const w = app.state.score.pages[0].w; return { x: r.left + t.ux / w * r.width, y: r.top + t.uy / w * r.width }; }, t);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };
await tapAt(targets[0]); await page.waitForTimeout(9000); // starts the audio
await page.evaluate(() => { window.__src = []; });
await page.waitForTimeout(4000);
const idle = await page.evaluate(() => ({ queued: app.engine.stats.queuedSecs, gaps: app.engine.idleGaps }));
check(idle.queued === 0 && idle.gaps === 0, `stopped and silent: nothing queued, no dry spells (queued ${idle.queued}, dry ${idle.gaps})`);
const chunksIdle = await page.evaluate(() => window.__src.length);
check(chunksIdle === 0, `and no chunks are scheduled in the quiet (${chunksIdle})`);
for (const [k, rest] of [[1, 100], [2, 2500], [0, 5000], [1, 1500], [2, 4000]]) {
  await page.waitForTimeout(rest);
  await page.evaluate(() => { window.__src = []; });
  const t0 = await page.evaluate(() => performance.now());
  await tapAt(targets[k]);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => window.__src.map((s) => ({ t: s.t, peak: s.peak })));
  const first = r.find((s) => s.peak > 0.01);
  const lead = first ? first.t - t0 : -1;
  const loud = r.filter((s) => s.peak > 0.01).length;
  check(first && lead < 500 && loud >= 3, `tap on note ${k} after ${rest} ms rest: sounds within ${lead.toFixed(0)} ms, ${loud} sounding chunks`);
}
check(await page.evaluate(() => app.engine.idleGaps) === 0, "no dry spell counted through all of it");
await browser.close();
console.log(failures ? failures + " failure(s)" : "idle sleep and wake passed");
process.exit(failures ? 1 : 0);
