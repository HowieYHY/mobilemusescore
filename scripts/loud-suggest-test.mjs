// A score that clips suggests the soft limiter (1.1.0): playing "stayaway..." (saved +12 dB master, peaks +22 dBFS) shows
// the suggestion in the status line within a few seconds; a normal score (Paper Hearts) does not; a tap turns the limiter on,
// it is asked once per score, and with the limiter on it is not asked. Needs the dev server on :5180.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "app/package.json"))("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const file = (n) => path.join(root, "real test musescores", n);
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => { if (!localStorage.getItem("__s")) { localStorage.setItem("__s", "1"); localStorage.setItem("pocketscore.whatsnew", "99.0.0"); } });
    const page = await context.newPage();
    const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    let prev = "";
    const openFile = async (n) => {
        prev = await page.evaluate(() => app.state.scoreKey || "");
        await page.setInputFiles("#file-input", file(n));
        await page.waitForFunction((k) => app.state.score && app.state.scoreKey && app.state.scoreKey !== k && document.querySelector("#pages canvas") && !document.getElementById("play").disabled, prev, { timeout: 180000 });
    };
    const banner = () => page.evaluate(() => { const s = document.getElementById("status"); return s.hidden ? "" : s.textContent; });
    const playFor = async (ms) => { await page.click("#play"); await page.waitForTimeout(ms); await page.click("#play"); await page.waitForTimeout(300); };

    await openFile("Paper Hearts.mscz");
    await playFor(8000);
    check(!(await banner()).includes("soft limiter"), `a normal score: no suggestion (loud reports ${await page.evaluate(() => app.engine.loudReports)})`);

    await openFile("stayaway from the first soft universe.mscz");
    await page.click("#play");
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("soft limiter"), null, { timeout: 30000 }).catch(() => {});
    const t = await banner();
    check(t.includes("Tap here to turn on the soft limiter"), `the loud score suggests it (${t.slice(0, 60)})`);
    await page.click("#status");
    check(await page.evaluate(() => app.settings.softLimiter === true && app.engine.limiter === true), "a tap turns it on");
    check((await banner()).includes("Soft limiter is on"), "and says so");
    await page.click("#play");
    check(await page.evaluate(() => JSON.parse(localStorage.getItem("pocketscore.limiterAsked")).length === 1), "asked once, remembered for this score");
    check(errors.length === 0, "no page errors" + errors.join("|"));
    await context.close();
} finally { await browser.close(); }
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
