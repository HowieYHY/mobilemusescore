// Going back and forth between Home and the score, hard (the user, 12 Dec 2026: "it sometimes looks weird",
// and Focus must never start on the start page). For each screen size and view, with a real score:
//   - Home covers exactly the score's area, nothing of the score shows through, the top bar is there, and
//     Focus is not on, even after the screen is left alone long enough for auto-focus (switched on here);
//   - going back, the score is pixel for pixel what it was before Home (same place, same zoom, drawn);
//   - cycled several times, the same every time; Home itself looks the same every time;
//   - a turn of the device (resize) while on Home keeps Home covering the score area;
//   - Settings opened over Home and closed again leaves Home as it was; Back closes the menu and nothing else;
//   - playing, then Home: paused.
// Needs the dev server: (cd app && npx vite --host 127.0.0.1 --port 5180)
// Usage: node scripts/menu-home-cycle-test.mjs [score.mscz] [quick]
//   quick: phone portrait only, three views (the full run takes several minutes)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const scoreFile = process.argv[2] && process.argv[2] !== "quick" ? process.argv[2]
    : path.join(root, "real test musescores", "stayaway from the first soft universe.mscz");
const quick = process.argv.includes("quick");
const outDir = path.join(root, "build", "menu-cycle");
fs.mkdirSync(outDir, { recursive: true });

let failures = 0;
const check = (ok, msg) => {
    console.log((ok ? "ok   " : "FAIL ") + msg);
    failures += ok ? 0 : 1;
};

const SIZES = {
    phone: { width: 390, height: 844 },
    phoneSide: { width: 844, height: 390 },
    ipad: { width: 820, height: 1180 },
    desk: { width: 1280, height: 800 },
};
const PLAN = quick
    ? [["phone", ["page", "page_turn", "continuous_h"]]]
    : [
        ["phone", ["page", "page_turn", "continuous_h", "continuous_v"]],
        ["phoneSide", ["page_pair", "page_turn", "continuous_v"]],
        ["ipad", ["page", "page_turn"]],
        ["desk", ["page", "continuous_h"]],
    ];

const browser = await chromium.launch();
try {
    for (const [sizeName, views] of PLAN) {
        const context = await browser.newContext({ viewport: SIZES[sizeName], hasTouch: true, deviceScaleFactor: 1 });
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
        await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
        await page.setInputFiles("#file-input", scoreFile);
        await page.waitForFunction(() => document.querySelector("#pages canvas") && !document.getElementById("play").disabled, null, { timeout: 180000 });
        await page.waitForTimeout(1500);
        // auto-focus is on in the one step that waits for it
        await page.evaluate(() => { app.testAutoFocus = true; app.settings.autoFocus = false; app.settings.focusStoppedSecs = 2; });

        const viewerClip = () => page.evaluate(() => {
            const r = document.getElementById("viewer").getBoundingClientRect();
            return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
        });
        const shot = async () => page.screenshot({ clip: await viewerClip() });
        const settle = async (ms = 1200) => {
            await page.waitForFunction(() => document.querySelectorAll("#pages canvas").length > 0, null, { timeout: 60000 });
            await page.waitForTimeout(ms);
        };
        const state = () => page.evaluate(() => {
            const e = document.getElementById("empty"), v = document.getElementById("viewer");
            const er = e.getBoundingClientRect(), vr = v.getBoundingClientRect();
            const pts = [];
            for (const fx of [0.05, 0.5, 0.95]) for (const fy of [0.05, 0.5, 0.95]) {
                const el = document.elementFromPoint(vr.left + vr.width * fx, vr.top + vr.height * fy);
                pts.push(!!el?.closest("#empty"));
            }
            const bar = document.querySelector(".topbar").getBoundingClientRect();
            return {
                home: document.body.classList.contains("home"),
                shown: getComputedStyle(e).display !== "none",
                covers: Math.abs(er.left - vr.left) < 1 && Math.abs(er.top - vr.top) < 1 && Math.abs(er.width - vr.width) < 1 && Math.abs(er.height - vr.height) < 1,
                allHome: pts.every(Boolean),
                focus: document.documentElement.classList.contains("focus") || app.state.focus,
                barShown: bar.bottom > 0 && bar.height > 20,
                scrollTop: Math.round(v.scrollTop), scrollLeft: Math.round(v.scrollLeft),
                zoom: document.getElementById("zoom-label").textContent,
                canvases: document.querySelectorAll("#pages canvas").length,
                playing: app.state.playing,
            };
        });
        const goHome = async () => { await page.click("#menu-open"); await page.click("#menu-home"); await page.waitForTimeout(350); };
        const goScore = async () => { await page.click("#menu-open"); await page.click("#menu-score"); await page.waitForTimeout(500); };

        for (const view of views) {
            const tag = `${sizeName} / ${view}`;
            await page.selectOption("#view-mode", view);
            await settle(1800);
            // Two pages starts Focus by itself (it wants the whole screen); the menu is back once the reader
            // taps off the music, here with Escape
            if (await page.evaluate(() => app.state.focus)) {
                await page.waitForTimeout(600);
                await page.keyboard.press("Escape");
                await page.waitForFunction(() => !app.state.focus && !document.documentElement.classList.contains("focus"), null, { timeout: 5000 });
                await page.waitForTimeout(600);
                await settle(900);
            }
            // somewhere other than the start, and (where it scrolls) zoomed in
            if (view === "page" || view.startsWith("continuous")) {
                await page.click("#zoom-in");
                await settle(800);
                await page.evaluate(() => {
                    const v = document.getElementById("viewer");
                    v.scrollTop = Math.round((v.scrollHeight - v.clientHeight) * 0.4);
                    v.scrollLeft = Math.round((v.scrollWidth - v.clientWidth) * 0.3);
                });
            } else {
                await page.keyboard.press("ArrowRight");
                await page.waitForTimeout(700);
            }
            await settle(900);
            const before = await state();
            const imgBefore = await shot();
            fs.writeFileSync(path.join(outDir, `${sizeName}-${view}-before.png`), imgBefore);

            let homeImg = null;
            let allSame = true, homeSame = true, always = true, cover = true;
            for (let i = 0; i < 4; i++) {
                await goHome();
                const h = await state();
                cover = cover && h.home && h.shown && h.covers && h.allHome;
                always = always && !h.focus && h.barShown && !h.playing;
                const hi = await shot();
                if (!homeImg) homeImg = hi; else homeSame = homeSame && Buffer.compare(homeImg, hi) === 0;
                await goScore();
                const b = await state();
                const img = await shot();
                const same = Buffer.compare(img, imgBefore) === 0 && b.scrollTop === before.scrollTop && b.scrollLeft === before.scrollLeft && b.zoom === before.zoom && !b.home && !b.shown;
                if (!same) {
                    allSame = false;
                    fs.writeFileSync(path.join(outDir, `${sizeName}-${view}-after${i}.png`), img);
                    console.log(`     cycle ${i}: ${JSON.stringify({ before: { t: before.scrollTop, l: before.scrollLeft, z: before.zoom, c: before.canvases }, after: { t: b.scrollTop, l: b.scrollLeft, z: b.zoom, c: b.canvases, home: b.home, shown: b.shown } })}`);
                }
            }
            check(cover, `${tag}: Home covers the score's area exactly, nothing shows through (4 cycles)`);
            check(always, `${tag}: on Home the top bar stays, Focus is off, nothing plays`);
            check(homeSame, `${tag}: Home looks the same every time`);
            check(allSame, `${tag}: the score is pixel for pixel as it was after every return`);

            // left alone on Home with auto-focus on: no Focus; on the score the same wait does start it
            await page.evaluate(() => { app.settings.autoFocus = true; });
            await goHome();
            await page.waitForTimeout(4500);
            let s = await state();
            check(!s.focus && s.barShown && s.covers && s.allHome, `${tag}: left alone on Home for 4.5 s (auto-focus on): no Focus, Home still covers`);
            await goScore();
            await page.waitForFunction(() => app.state.focus && document.documentElement.classList.contains("focus"), null, { timeout: 9000 }).then(
                () => check(true, `${tag}: back on the score, auto-focus starts as it always did`),
                () => check(false, `${tag}: back on the score, auto-focus did not start`));
            await page.evaluate(() => { app.settings.autoFocus = false; });
            // Escape brings the bars back (as it does for a reader with a keyboard)
            await page.keyboard.press("Escape");
            await page.waitForFunction(() => !app.state.focus && !document.documentElement.classList.contains("focus"), null, { timeout: 5000 });
            await page.waitForTimeout(600);
            await settle(500);
        }

        // a turn of the device while on Home
        await goHome();
        const { width, height } = SIZES[sizeName];
        await page.setViewportSize({ width: height, height: width });
        await page.waitForTimeout(700);
        let t = await state();
        check(t.home && t.covers && t.allHome && !t.focus, `${sizeName}: Home still covers the score's area after the device turns`);
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(700);
        t = await state();
        check(t.covers && t.allHome, `${sizeName}: ...and turned back`);

        // Settings over Home, then closed
        await page.click("#settings-open");
        const opened = await page.waitForFunction(() => !document.getElementById("settings").hidden, null, { timeout: 4000 }).then(() => true, () => false);
        if (!opened) {
            console.log("     settings did not open: " + JSON.stringify(await page.evaluate(() => ({ layers: app.layers.length, home: document.body.classList.contains("home"), focus: app.state.focus, active: document.activeElement?.id, menu: !document.getElementById("menu").hidden }))));
        }
        check(opened, `${sizeName}: the gear opens Settings over Home`);
        if (opened) {
            await page.locator("#settings-back, #settings-close").locator("visible=true").first().click(); // Back on phones, Done on wider screens
            await page.waitForTimeout(300);
        }
        t = await state();
        check(t.home && t.covers && t.allHome, `${sizeName}: Settings opened and closed over Home leaves Home as it was`);

        // Back closes the menu and nothing else
        await page.click("#menu-open");
        await page.goBack().catch(() => {});
        await page.waitForTimeout(400);
        const menuHidden = await page.evaluate(() => document.getElementById("menu").hidden);
        t = await state();
        check(menuHidden && t.home && t.covers, `${sizeName}: Back closes the menu and leaves Home where it is`);
        await goScore();

        // playing, then Home
        await page.click("#play");
        await page.waitForFunction(() => app.state.playing, null, { timeout: 20000 }).catch(() => {});
        await page.waitForTimeout(800);
        await goHome();
        t = await state();
        check(!t.playing && t.home, `${sizeName}: the music was playing, Home paused it`);
        await goScore();
        await page.click("#play");
        await page.waitForFunction(() => app.state.playing, null, { timeout: 20000 }).then(
            () => check(true, `${sizeName}: Play works again after Home`),
            () => check(false, `${sizeName}: Play did not start after Home`));
        await page.click("#play");

        check(errors.length === 0, `${sizeName}: no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
        await context.close();
    }
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FAILED (images in build/menu-cycle)` : "all passed");
process.exit(failures ? 1 : 0);
