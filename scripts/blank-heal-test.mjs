// A page in view that stays blank because something it waited on never answered is drawn again by itself
// (the reader's report, 10 Dec 2026: page blank, playback line drawn, Zoom brought it back).
// The engine is made to ignore the first request for page 1's drawing commands, as a stuck engine, font
// or picture would; the page must appear within ~10 s with no zoom. Phone-sized screen, real score.
//
// Needs the dev server: (cd app && npx vite --port 5180 --host 127.0.0.1)
// Usage: node scripts/blank-heal-test.mjs [score.mscz]

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const scorePath = path.resolve(process.argv[2] || path.join(root, "real test musescores/Dream a little dream of me [RFY 2].mscz"));

let failures = 0;
const check = (ok, msg) => {
    console.log((ok ? "  ok   " : "  FAIL ") + msg);
    failures += ok ? 0 : 1;
};
const browser = await chromium.launch();
try {
    const context = await browser.newContext({ viewport: { width: 393, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:5180/");
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    // the engine ignores the first request for page 1's drawing (control: every other page is answered)
    await page.evaluate(() => {
        const orig = app.engine.page.bind(app.engine);
        let hung = false;
        window.__hung = 0;
        app.engine.page = (i) => {
            if (i === 0 && !hung) {
                hung = true;
                window.__hung++;
                return new Promise(() => {});
            }
            return orig(i);
        };
    });
    await page.setInputFiles("#file-input", scorePath);
    await page.waitForFunction(() => app.state.playbackReady, null, { timeout: 120000 });
    const blank = () => page.evaluate(() => {
        const v = document.getElementById("viewer").getBoundingClientRect();
        return [...document.querySelectorAll(".page")].filter((p) => {
            const r = p.getBoundingClientRect();
            return r.bottom > v.top && r.top < v.bottom && !p.querySelector("canvas:not(.stale)");
        }).map((p) => p.dataset.index);
    });
    await page.waitForTimeout(2500);
    check((await page.evaluate(() => window.__hung)) === 1, "the engine ignored page 1's first request");
    check((await blank()).includes("0"), "page 1 is blank while the engine is silent (the fault is in place)");
    const t0 = Date.now();
    const healed = await page.waitForFunction(() => {
        const v = document.getElementById("viewer").getBoundingClientRect();
        return [...document.querySelectorAll(".page")].every((p) => {
            const r = p.getBoundingClientRect();
            return !(r.bottom > v.top && r.top < v.bottom) || p.querySelector("canvas:not(.stale)");
        });
    }, null, { timeout: 15000, polling: 500 }).then(() => true, () => false);
    check(healed, `page 1 is drawn again by itself (${((Date.now() - t0) / 1000).toFixed(1)} s later, no zoom)`);
    const log = await page.evaluate(() => app.playLog.entries.filter((e) => e.kind === "pages").map((e) => e.detail));
    check(log.some((d) => /page 1 was blank for 6 s, stuck while waiting for the engine's drawing of the page/.test(d)), "the playback log says which step it was stuck in: " + (log[0] || "nothing logged").slice(0, 160));
    check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors[0] : ""));
} finally {
    await browser.close();
}
console.log(failures ? failures + " failure(s)" : "blank page heals");
process.exit(failures ? 1 : 0);
