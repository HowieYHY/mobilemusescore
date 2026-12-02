// Abrupt-action hunt for two reports: #41 "the page jerks back to the first page after zooming or other abrupt
// actions" and #37 "Play does nothing until Restart is pressed". Seeded random runs of fast actions on a real score
// with touch input (zoom buttons, real two-finger pinches, view switches, rotating, rewind, seek, play and pause
// pressed back to back, the page leaving and coming back, the sound stopped by the device, panels opening), each
// judged by what it must not do:
//   JERK   a pure zoom/pinch/resize/panel/scroll action left the reader at the start, from somewhere far on
//   NOPLAY Play pressed while stopped and the music not running 3 s later (and not a message saying why)
//   ERROR  a page error
// Prints the action trail leading to each finding, to replay it: SEED=7 RUNS=1.
// Needs the dev server: (cd app && npx vite --host 127.0.0.1 --port 5180)
// Usage: [SEED=1 RUNS=6 STEPS=40 SCORE=...] node scripts/abrupt-fuzz-test.mjs

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const scorePath = path.resolve(process.env.SCORE || path.join(root, "real test musescores/I am move it(howie version).mscz"));
const SEED = Number(process.env.SEED || 1), RUNS = Number(process.env.RUNS || 6), STEPS = Number(process.env.STEPS || 40);

let seed = SEED;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const findings = [];
const stats = { actions: 0, playsStarted: 0, playsPressed: 0, keepChecked: 0 };
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const b64 = fs.readFileSync(scorePath).toString("base64");
const VIEWS = ["page", "page_turn", "page_pair", "continuous_h", "continuous_v"];
const SIZES = [[390, 800], [820, 1180], [844, 390], [1180, 820]];

for (let run = 0; run < RUNS; run++) {
    const startSeed = seed;
    const [W, H] = SIZES[run % SIZES.length];
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(2500); // a click on a button that is not there must not wait 30 s
    const cdp = await ctx.newCDPSession(page);
    const trail = [];
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (process.env.CONTROL) {
        // control: a deliberately broken copy (zoom throws the reader back to the start; Play is swallowed half the time),
        // to show the hunt can find these when they are there
        await page.addInitScript(() => {
            document.addEventListener("click", (e) => {
                const id = e.target.closest && e.target.closest("button")?.id;
                if (id === "zoom-in" || id === "zoom-out") setTimeout(() => document.getElementById("viewer").scrollTo({ top: 0, left: 0, behavior: "instant" }), 120);
                if (id === "play" && Math.random() < 0.5) e.stopImmediatePropagation();
            }, true);
        });
    }
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    await page.evaluate(async ({ name, b64 }) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        await app.openScore(name, bytes.buffer);
    }, { name: path.basename(scorePath), b64 });
    await page.waitForSelector(".page canvas", { timeout: 120000 });
    await page.waitForFunction(() => app.state.playbackReady, null, { timeout: 120000 });
    await sleep(500);

    const place = () => page.evaluate(() => { const v = document.getElementById("viewer"); return { t: v.scrollTop, l: v.scrollLeft, mt: v.scrollHeight - v.clientHeight, ml: v.scrollWidth - v.clientWidth, view: document.getElementById("view-mode").value }; });
    const far = (p) => p.t > 250 || p.l > 250;
    const atStart = (p) => p.t < 8 && p.l < 8;
    const pinch = async (from, to) => {
        const cx = W / 2, cy = H / 2;
        const pt = (d, id) => ({ x: cx + (id ? d / 2 : -d / 2), y: cy, id });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(from, 0), pt(from, 1)] });
        for (let i = 1; i <= 6; i++) {
            const d = from + ((to - from) * i) / 6;
            await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(d, 0), pt(d, 1)] });
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    // a pure action must keep the reader's place (kind "keep"); the others move it on purpose (kind "move") or are about sound
    const ACTIONS = {
        zoomIn: ["keep", () => page.click("#zoom-in")],
        zoomOut: ["keep", () => page.click("#zoom-out")],
        zoomBurst: ["keep", async () => { for (let i = 0; i < 4; i++) await page.click(pick(["#zoom-in", "#zoom-out"]), { delay: 0 }); }],
        pinchOut: ["keep", () => pinch(80, 260)],
        pinchIn: ["keep", () => pinch(260, 80)],
        pinchTiny: ["keep", () => pinch(100, 112)],
        scrollRandom: ["keep", () => page.evaluate(() => { const v = document.getElementById("viewer"); v.scrollTo({ top: Math.random() * (v.scrollHeight - v.clientHeight), left: Math.random() * (v.scrollWidth - v.clientWidth), behavior: "instant" }); })],
        wheel: ["keep", () => page.mouse.wheel(0, pick([300, -300, 900]))],
        mixer: ["keep", async () => { await page.click("#mixer-toggle"); await sleep(120); await page.click("#mixer-toggle").catch(() => {}); }],
        notes: ["keep", async () => { await page.click("#notes-toggle"); await sleep(120); await page.click("#notes-done").catch(() => {}); }],
        edit: ["keep", async () => { await page.click("#edit-toggle").catch(() => {}); await sleep(150); await page.click("#edit-done").catch(() => {}); }],
        resize: ["keep", async () => { const [w, h] = pick(SIZES); await page.setViewportSize({ width: w, height: h }); }],
        rotate: ["keep", async () => { const s = page.viewportSize(); await page.setViewportSize({ width: s.height, height: s.width }); }],
        view: ["move", () => page.selectOption("#view-mode", pick(VIEWS))],
        rewind: ["move", () => page.click("#rewind")],
        seek: ["move", () => page.evaluate(() => { const s = document.getElementById("seek"); s.value = String(Math.floor(Math.random() * 1000)); s.dispatchEvent(new Event("input")); s.dispatchEvent(new Event("change")); })],
        playPause: ["sound", () => page.click("#play")],
        playPauseFast: ["sound", async () => { for (let i = 0; i < 3; i++) await page.click("#play", { delay: 0 }); }],
        playThenRewind: ["sound", async () => { await page.click("#play"); await page.click("#rewind"); }],
        leaveAndReturn: ["sound", async () => {
            await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
            await sleep(300);
            await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); Object.defineProperty(document, "hidden", { value: false, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
        }],
        deviceStopsSound: ["sound", () => page.evaluate(async () => { const c = app.engine.ctx; if (c && c.state === "running") await c.suspend(); })],
        endOfScore: ["sound", () => page.evaluate(async () => { const s = document.getElementById("seek"); s.value = "985"; s.dispatchEvent(new Event("input")); s.dispatchEvent(new Event("change")); })],
    };
    const names = Object.keys(ACTIONS);
    const note = (f) => { findings.push({ run, seed: startSeed, W, H, trail: [...trail], ...f }); console.log(`FOUND ${f.kind}: ${f.msg}\n   run ${run} (SEED=${startSeed} RUNS=1), ${W}x${H}, trail: ${trail.slice(-8).join(" > ")}`); };

    for (let step = 0; step < STEPS; step++) {
        const name = pick(names);
        const [kind, fn] = ACTIONS[name];
        trail.push(name);
        // before a pure action: be somewhere far on and stopped, so a jump to the start can be told from staying
        if (kind === "keep") {
            const playing = await page.evaluate(() => app.state.playing);
            if (playing) await page.click("#play").catch(() => {});
            await page.evaluate(() => { const v = document.getElementById("viewer"); v.scrollTo({ top: v.scrollHeight * 0.6, left: v.scrollWidth * 0.6, behavior: "instant" }); });
            await sleep(60);
        }
        stats.actions++;
        if (kind === "keep" ) stats.keepChecked++;
        const before = await place();
        const wasPlaying = await page.evaluate(() => app.state.playing);
        await fn().catch((e) => trail.push("(" + String(e.message).split("\n")[0].slice(0, 40) + ")"));
        await sleep(kind === "keep" ? 450 : 200);
        const after = await place();
        if (kind === "keep" && far(before) && atStart(after) && (after.mt > 8 || after.ml > 8) && before.view === after.view) {
            note({ kind: "JERK", msg: `${name}: was at ${Math.round(before.t)},${Math.round(before.l)} of ${Math.round(before.mt)},${Math.round(before.ml)}, now at the start (${after.view})` });
        }
        // sound: Play pressed while stopped must start the music
        if ((name === "playPause" || name === "playThenRewind") && !wasPlaying) {
            // (playThenRewind stops it again on purpose)
            if (name === "playPause") {
                stats.playsPressed++;
                let ok = false;
                for (let i = 0; i < 12 && !ok; i++) {
                    ok = await page.evaluate(() => app.state.playing);
                    if (!ok) await sleep(250);
                }
                if (ok) stats.playsStarted++;
                if (!ok) {
                    const info = await page.evaluate(() => ({ audio: app.engine.audioRunning, ready: app.state.playbackReady, status: document.getElementById("status").textContent, pos: app.state.position, dur: app.state.duration }));
                    note({ kind: "NOPLAY", msg: `Play did nothing for 3 s: ${JSON.stringify(info)}` });
                    // does a second press work, or only Restart? (what the report says)
                    await page.click("#play").catch(() => {});
                    await sleep(1500);
                    const second = await page.evaluate(() => app.state.playing);
                    trail.push(second ? "(second Play works)" : "(second Play also does nothing)");
                }
            }
        }
        // sound stopped by the device: the next Play must bring it back
        if (name === "deviceStopsSound") {
            await sleep(200);
            const playing = await page.evaluate(() => app.state.playing);
            if (playing) trail.push("(still says playing with the sound suspended)");
        }
    }
    if (errors.length) note({ kind: "ERROR", msg: [...new Set(errors)].slice(0, 3).join(" | ") });
    await ctx.close();
}
await browser.close();
const by = {};
for (const f of findings) by[f.kind] = (by[f.kind] || 0) + 1;
console.log("ran:", JSON.stringify(stats));
console.log(findings.length ? `\n${findings.length} findings: ${JSON.stringify(by)}` : "\nno findings");
process.exit(findings.length ? 1 : 0);
