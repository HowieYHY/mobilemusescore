// #42: "Back to start" takes the view to the first page even when paused (it only followed the music
// while playing). #36: a stylus touch is cancelled (so the page can't scroll under the pen) even when a
// palm rests on the screen (two touches); a lone finger with "Draw with finger" off is left to scroll.
// Needs the dev server: (cd app && npx vite --port 5180 --host 127.0.0.1)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const scorePath = path.resolve(process.argv[2] || path.join(root, "real test musescores/I am move it(howie version).mscz"));

let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };

const browser = await chromium.launch();
try {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => check(false, "page error: " + e.message));
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 180000 });
    await page.setInputFiles("#file-input", scorePath);
    await page.waitForFunction(() => app.state.score && app.state.playbackReady, null, { timeout: 180000 });

    // ---- #42: scroll away (or turn the page), pause, Back to start
    const where = () => page.evaluate(() => ({ t: document.querySelector(".viewer").scrollTop, l: document.querySelector(".viewer").scrollLeft }));
    await page.evaluate(() => { const v = document.querySelector(".viewer"); v.scrollTo({ top: 1500, left: v.scrollWidth, behavior: "instant" }); });
    await page.waitForTimeout(300);
    const away = await where();
    check(away.t > 0 || away.l > 0, `scrolled away from the start (${JSON.stringify(away)})`);
    await page.click("#rewind");
    await page.waitForTimeout(1500);
    const back = await where();
    check(back.t === 0 && back.l === 0, `Back to start returns the view to the first page (${JSON.stringify(back)})`);

    // ---- #36: touchstart on the pages with Notes open
    await page.click("#notes-toggle");
    await page.waitForSelector("#notesbar:not([hidden])");
    const fingerOn = await page.evaluate(() => document.getElementById("notes-finger").getAttribute("aria-pressed"));
    if (fingerOn === "true") {
        await page.click("#notes-finger"); // Draw with finger off
    }
    const prevented = (kinds) => page.evaluate((kinds) => {
        const el = document.querySelector(".page");
        const r = el.getBoundingClientRect();
        const mk = (kind, i) => {
            const t = new Touch({ identifier: i + 1, target: el, clientX: r.left + 50 + i * 40, clientY: r.top + 50 });
            if (kind === "stylus") {
                Object.defineProperty(t, "touchType", { value: "stylus" });
            }
            return t;
        };
        const touches = kinds.map(mk);
        const ev = new TouchEvent("touchstart", { touches, targetTouches: touches, changedTouches: [touches[touches.length - 1]], cancelable: true, bubbles: true });
        el.dispatchEvent(ev);
        return ev.defaultPrevented;
    }, kinds);
    check(await prevented(["stylus"]) === true, "a lone stylus is cancelled");
    check(await prevented(["direct", "stylus"]) === true, "a stylus with a palm resting is cancelled (failed before the fix)");
    check(await prevented(["direct"]) === false, "a lone finger with Draw with finger off is left to scroll");
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FAILED` : "all ok");
process.exit(failures ? 1 : 0);
