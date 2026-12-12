// Switching scores from the menu (1.1.0): with a score open, the menu lists the other recent scores
// ("Switch to"), and a tap opens that score without going Home. Needs the dev server on :5180.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "app/package.json"))("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const file = (n) => path.join(root, "real test musescores", n);
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };
const browser = await chromium.launch();
try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await context.addInitScript(() => { if (!localStorage.getItem("__s")) { localStorage.setItem("__s", "1"); localStorage.setItem("pocketscore.whatsnew", "99.0.0"); } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    const prev = { key: "" };
    const openFile = async (n) => {
        prev.key = await page.evaluate(() => app.state.scoreKey || "");
        await page.setInputFiles("#file-input", file(n));
        await page.waitForFunction((k) => app.state.score && app.state.scoreKey && app.state.scoreKey !== k && document.querySelector("#pages canvas") && !document.getElementById("play").disabled, prev.key, { timeout: 180000 });
        await page.waitForTimeout(900);
    };
    const title = () => page.evaluate(() => document.getElementById("score-title").textContent);
    const items = async () => { await page.click("#menu-open"); await page.waitForTimeout(300); return page.evaluate(() => [...document.querySelectorAll("#menu-recent-list .menu-name")].map((e) => e.textContent)); };

    check((await items()).length === 0, "first score: the menu has no Switch to list"); await page.keyboard.press("Escape");
    await openFile("Paper Hearts.mscz"); const tA = await title();
    await openFile("2002 v3.mscz"); const tB = await title();
    let it = await items();
    check(it.length === 1 && it[0] === tA && !it.includes(tB), `with 2 kept, the menu lists only the other one (${it})`);
    check(await page.evaluate(() => !document.getElementById("menu-recent").hidden && document.getElementById("menu").getBoundingClientRect().bottom < innerHeight), "menu fits on the screen");
    await page.click("#menu-recent-list .menu-item");
    await page.waitForFunction((t) => document.getElementById("score-title").textContent === t && document.querySelector("#pages canvas") && !document.getElementById("play").disabled, tA, { timeout: 180000 });
    check(!(await page.evaluate(() => document.body.classList.contains("home"))), "switched to the other score, not Home");
    it = await items();
    check(it.length === 1 && it[0] === tB, `now the first score is the one offered (${it})`);
    check(errors.length === 0, "no page errors" + errors.join("|"));
    await context.close();
} finally { await browser.close(); }
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
