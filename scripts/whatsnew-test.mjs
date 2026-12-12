// "What's new" after an update (app/src/whatsnew.ts): nobody new is bothered; a reader from before the
// pop-up gets what came after 1.0.38, once, with no look back at older tips; an updated reader gets only
// what is newer than the version they last saw; the same version never shows it twice; Settings > Good to
// know lists every tip; the website's preview never.
//
// Needs the dev server: (cd app && npx vite --host 127.0.0.1 --port 5180)
// Usage: node scripts/whatsnew-test.mjs

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const version = JSON.parse(fs.readFileSync(path.join(root, "app/package.json"), "utf8")).version;

let failures = 0;
const check = (ok, msg) => {
    console.log((ok ? "ok   " : "FAIL ") + msg);
    failures += ok ? 0 : 1;
};

const browser = await chromium.launch();
// a fresh browser profile each time; `seed` is put in storage before the app first runs
async function visit(seed, query = "") {
    const context = await browser.newContext({ viewport: { width: 420, height: 800 } });
    if (seed) {
        await context.addInitScript((seed) => {
            if (!localStorage.getItem("__seeded")) {
                localStorage.setItem("__seeded", "1");
                for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
            }
        }, seed);
    }
    const page = await context.newPage();
    await page.goto(url + query);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready") || document.getElementById("empty"), null, { timeout: 120000 });
    return { context, page };
}
const stored = (page) => page.evaluate(() => localStorage.getItem("pocketscore.whatsnew"));
const shown = async (page, ms = 7000) => {
    try {
        await page.waitForSelector("dialog#news[open]", { timeout: ms });
        return true;
    } catch {
        return false;
    }
};
const read = (page) => page.evaluate(() => ({
    heads: [...document.querySelectorAll("#news h3")].map((h) => h.textContent),
    items: [...document.querySelectorAll("#news li strong")].map((s) => s.textContent),
}));

try {
    // someone new: nothing shown, and marked up to date
    {
        const { context, page } = await visit(null);
        check(!(await shown(page, 5000)), "a new reader sees no popup");
        check((await stored(page)) === version, `...and starts up to date (${await stored(page)})`);
        await context.close();
    }
    // from before the pop-up: what is new since, once
    {
        const { context, page } = await visit({ "pocketscore.notes.abc": "{}" });
        check(await shown(page), "a reader from before the pop-up sees it");
        const r = await read(page);
        check(r.heads.join("|") === "New features|Quality of life", `only what is new, no look back (${r.heads.join(" / ")})`);
        check(r.items[0] === "Open a recent score again" && r.items.includes("A menu to go between Home and your score") && r.items.includes("Read and write on PDFs") && r.items.length === 6, `entries: ${r.items.join(" | ")}`);
        check(/^Version \d+\.\d+\.\d+ · \d+(st|nd|rd|th) \w+ \d{4}$/.test(await page.textContent("#news .news-sub")), "the header says the version and its date");
        check(!r.items.includes("Practise slowly"), "older tips are not in the pop-up");
        const text = await page.evaluate(() => document.getElementById("news").innerText);
        check(!/<|&[a-z]+;|undefined/.test(text), "plain text, nothing stray");
        const fits = await page.evaluate(() => {
            const d = document.getElementById("news").getBoundingClientRect();
            const b = document.getElementById("news-done").getBoundingClientRect();
            return d.top >= 0 && d.bottom <= innerHeight && b.bottom <= innerHeight && b.top >= d.top;
        });
        check(fits, "the box and its button fit a phone screen");
        await page.click("#news-done");
        check(!(await page.evaluate(() => document.getElementById("news").open)), "Got it closes it");
        check((await stored(page)) === version, "and the version is remembered");
        await page.reload();
        await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
        check(!(await shown(page, 5000)), "the same version does not show it again");
        // Settings: Good to know, every tip in one list
        await page.click("#settings-open");
        await page.click("#news-open");
        await page.waitForSelector("dialog#news[open]", { timeout: 5000 });
        const tips = await read(page);
        const title = await page.textContent("#news-title");
        check(title === "Good to know", `Settings opens "${title}"`);
        check(tips.items.length >= 14 && tips.items.includes("Practise slowly") && tips.items.includes("Read and write on PDFs") && !tips.items.includes("Tips, any time"), `${tips.items.length} tips, old and new, without the pop-up's pointer`);
        check(tips.heads.every((h) => h === "") || (await page.evaluate(() => [...document.querySelectorAll("#news h3")].every((h) => h.hidden))), "one list, no headings");
        await context.close();
    }
    // updated from the version before: only what is newer
    {
        const { context, page } = await visit({ "pocketscore.notes.abc": "{}", "pocketscore.whatsnew": "1.0.38" });
        check(await shown(page), "an updated reader sees it");
        const r = await read(page);
        check(!r.heads.includes("Good to know") && r.items.length === 6 && r.items.includes("Read and write on PDFs"), `only the new entries (${r.items.join(" | ")})`);
        await context.close();
    }
    // updated from 1.1.0: the new entry first, the earlier updates' notes at the bottom (front end only, newest first)
    {
        const { context, page } = await visit({ "pocketscore.notes.abc": "{}", "pocketscore.whatsnew": "1.1.0" });
        check(await shown(page), "a reader on 1.1.0 sees it");
        const r = await page.evaluate(() => {
            const body = document.querySelector("#news .news-body");
            const kids = [...body.children].filter((e) => !e.hidden);
            return {
                order: kids.map((e) => e.tagName + ":" + (e.tagName === "UL" ? e.children.length : e.textContent)),
                top: body.querySelector("li strong")?.textContent,
            };
        });
        check(r.top === "Earlier updates in What's new", `the new entry is first (${r.top})`);
        const i = r.order.indexOf("H2:Earlier updates");
        check(i > 0 && /^H3:Version 1\.1\.0 /.test(r.order[i + 1]) && r.order[i + 2] === "UL:3" && /^H3:Version 1\.0\.39 /.test(r.order[i + 3]) && r.order[i + 4] === "UL:1", `"Earlier updates" lists 1.1.0 then 1.0.39 (${r.order.join(" / ")})`);
        check(!r.order.some((o) => /1\.0\.0/.test(o)), "the always-there tips are not an update");
        await page.screenshot({ path: process.env.SHOT || "build/whatsnew-earlier.png" });
        await context.close();
    }
    // already up to date
    {
        const { context, page } = await visit({ "pocketscore.notes.abc": "{}", "pocketscore.whatsnew": version });
        check(!(await shown(page, 5000)), "an up-to-date reader sees nothing");
        await context.close();
    }
    // the website's preview: PocketScore inside the website's page (an iframe)
    {
        const context = await browser.newContext({ viewport: { width: 420, height: 800 } });
        await context.addInitScript(() => {
            if (!localStorage.getItem("__seeded")) {
                localStorage.setItem("__seeded", "1");
                localStorage.setItem("pocketscore.notes.abc", "{}");
            }
        });
        const page = await context.newPage();
        await page.setContent(`<iframe style="width:400px;height:700px" src="${url}?embed=reso"></iframe>`);
        const frame = page.frames().find((f) => f.url().includes("embed=reso"));
        await frame.waitForFunction(() => document.getElementById("news") && document.querySelector(".embedded"), null, { timeout: 60000 });
        check(await frame.evaluate(() => document.body.classList.contains("embedded") || !!document.querySelector(".embedded")), "(the page really is the embedded one)");
        await page.waitForTimeout(5000);
        check(!(await frame.evaluate(() => document.getElementById("news").open)), "the website's preview never shows it");
        await context.close();
    }
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
