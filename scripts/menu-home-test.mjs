// The menu (Home and the open score): with a score open, Home covers the score without closing it; the music
// pauses; the score's own buttons wait; going back finds the score's place and zoom as they were; opening a score
// from Home shows that score; with no score the menu's "Your score" is off.
//
// Needs the dev server: (cd app && npx vite --host 127.0.0.1 --port 5180)
// Usage: node scripts/menu-home-test.mjs [score.mscz]   (default: real test musescores/Paper Hearts.mscz)

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const score = process.argv[2] || path.join(root, "real test musescores", "Paper Hearts.mscz");

let failures = 0;
const check = (ok, msg) => {
    console.log((ok ? "ok   " : "FAIL ") + msg);
    failures += ok ? 0 : 1;
};

const browser = await chromium.launch();
try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    // up to date, so the what's-new pop-up does not get in the way
    await context.addInitScript(() => {
        if (!localStorage.getItem("__seeded")) {
            localStorage.setItem("__seeded", "1");
            localStorage.setItem("pocketscore.notes.abc", "{}");
            localStorage.setItem("pocketscore.whatsnew", "99.0.0");
        }
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.waitForSelector("#menu-open");
    // the page exists before the app runs: wait until it says it is ready (a file chosen sooner is ignored)
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    const $ = (id) => page.evaluate((id) => {
        const el = document.getElementById(id);
        return el && { hidden: el.hidden, disabled: el.disabled, inert: el.inert, current: el.getAttribute("aria-current") };
    }, id);
    const playLabel = () => page.evaluate(() => document.getElementById("play").getAttribute("aria-label"));
    const homeState = () => page.evaluate(() => {
        const e = document.getElementById("empty"), v = document.getElementById("viewer");
        const er = e.getBoundingClientRect(), vr = v.getBoundingClientRect();
        const mid = document.elementFromPoint(er.left + er.width / 2, er.top + er.height / 2);
        return {
            shown: getComputedStyle(e).display !== "none",
            covers: Math.abs(er.top - vr.top) < 1 && Math.abs(er.height - vr.height) < 1 && Math.abs(er.width - vr.width) < 1,
            onTop: !!mid?.closest("#empty"),
            scrollTop: v.scrollTop,
            zoom: document.getElementById("zoom-label").textContent,
            body: document.body.classList.contains("home"),
            edit: document.getElementById("edit-toggle").inert,
        };
    });

    // no score: the menu opens, Home is where we are, "Your score" is off, Escape closes it
    await page.click("#menu-open");
    check(!(await $("menu")).hidden, "the menu opens");
    check((await $("menu-home")).current === "page" && (await $("menu-score")).disabled, "no score: Home is current and Your score is off");
    await page.keyboard.press("Escape");
    check((await $("menu")).hidden, "Escape closes the menu");

    // open a score, zoom in and move, play
    await page.setInputFiles("#file-input", score);
    await page.waitForFunction(() => document.querySelector("#pages canvas") && !document.getElementById("play").disabled, null, { timeout: 120000 });
    await page.click("#zoom-in");
    await page.click("#zoom-in");
    await page.waitForTimeout(800);
    await page.evaluate(() => { document.getElementById("viewer").scrollTop = 300; });
    await page.click("#play");
    await page.waitForFunction(() => document.getElementById("play").getAttribute("aria-label") === "Pause", null, { timeout: 20000 });
    await page.waitForTimeout(1500);
    const before = await homeState();

    // Home
    await page.click("#menu-open");
    await page.click("#menu-home");
    await page.waitForTimeout(600);
    const home = await homeState();
    check(home.shown && home.covers, "Home covers exactly the score's area");
    check(home.onTop, "a tap in that area lands on Home, not on the score");
    check(home.body && home.edit, "the score's buttons wait");
    check((await playLabel()) === "Play", "the music paused");
    check(home.scrollTop === before.scrollTop && home.zoom === before.zoom, `the score's place and zoom are kept (${home.scrollTop}, ${home.zoom})`);
    await page.click("#menu-open");
    const m = [await $("menu-home"), await $("menu-score")];
    check(m[0].current === "page" && !m[1].disabled && m[1].current === "false", "menu: Home is current, Your score is on offer");
    // back
    await page.click("#menu-score");
    await page.waitForTimeout(600);
    const back = await homeState();
    check(!back.shown && !back.body && !back.edit, "back on the score, its buttons live again");
    check(back.scrollTop === before.scrollTop && back.zoom === before.zoom, "place and zoom as they were left");

    // opening a score from Home shows that score
    await page.click("#menu-open");
    await page.click("#menu-home");
    await page.setInputFiles("#file-input", score);
    await page.waitForFunction(() => !document.body.classList.contains("home") && document.querySelector("#pages canvas"), null, { timeout: 120000 });
    check(!(await homeState()).shown, "opening a score from Home shows it");

    check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
    await context.close();
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
