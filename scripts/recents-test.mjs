// Recent scores (1.1.0): the start page lists the scores opened before, kept as copies on this device (IndexedDB),
// and opens one again without Open score.
//   - nothing listed at first; a score opened shows on Home as "Open now"; a second goes on top;
//   - a tap on a listed score opens it (title, pages drawn) and puts it on top; a tap on the open one just goes back;
//   - the list is still there after a reload, on the start screen, and a tap there opens the score;
//   - × removes the copy (list and storage); "Show all" lists more than three;
//   - the limits: at most 12 kept, at most 50 MB together (the oldest go, the newest stays), a file over 50 MB is not kept;
//   - a copy that has gone missing is said so and dropped from the list;
//   - the setting off: nothing is kept, the list is hidden, and turning it off asks whether to remove the copies;
//   - Clear in Settings; a full device ("no room") is said, and what was kept is still there.
//
// Needs the dev server: (cd app && npx vite --host 127.0.0.1 --port 5180)
// Usage: node scripts/recents-test.mjs

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const dir = path.join(root, "real test musescores");
const file = (n) => path.join(dir, n);
const A = "Paper Hearts.mscz", B = "2002 v3.mscz", C = "midnight sun.mscz", D = "Valerie (vp added).mscz";

let failures = 0;
const check = (ok, msg) => {
    console.log((ok ? "ok   " : "FAIL ") + msg);
    failures += ok ? 0 : 1;
};

const browser = await chromium.launch();
try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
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
    const boot = async () => {
        await page.goto(url);
        await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    };
    const openFile = async (name) => {
        await page.setInputFiles("#file-input", file(name));
        await page.waitForFunction((n) => app.state.score && document.querySelector("#pages canvas") && !document.getElementById("play").disabled && app.state.scoreKey, name, { timeout: 180000 });
        await page.waitForTimeout(900); // the copy is kept just after
    };
    const home = async () => { await page.click("#menu-open"); await page.click("#menu-home"); await page.waitForTimeout(500); };
    const rows = () => page.evaluate(() => [...document.querySelectorAll("#recent-list .recent-item")].map((li) => ({
        title: li.querySelector(".recent-title").textContent,
        meta: li.querySelector(".recent-meta").textContent,
        now: !!li.querySelector(".now"),
        thumb: !!li.querySelector("img"),
    })));
    const box = () => page.evaluate(() => !document.getElementById("recent").hidden);
    const stored = () => page.evaluate(async () => (await app.recents.list()).map((r) => r.name));
    const titleNow = () => page.evaluate(() => document.getElementById("score-title").textContent);

    await boot();
    check(!(await box()), "nothing opened yet: no Recent scores list");

    // open A, then Home: one row, "Open now"
    await openFile(A);
    const titleA = await titleNow();
    await home();
    let r = await rows();
    check(r.length === 1 && r[0].now && r[0].title === titleA, `after opening ${A}: one row, "Open now" (${r[0]?.title})`);
    check((await stored()).includes(A), "a copy is kept in storage");
    check(r[0].thumb, "the picture inside the file is the row's picture");

    // open B from Home: B on top, A second
    await openFile(B);
    const titleB = await titleNow();
    await home();
    r = await rows();
    check(r.length === 2 && r[0].title === titleB && r[0].now && r[1].title === titleA && !r[1].now, `a second score goes on top (${r.map((x) => x.title).join(" | ")})`);
    check(/ago|just now/.test(r[1].meta) && !/(KB|MB)/.test(r[1].meta), `a row says when, not the file size (${r[1].meta})`);

    // tap A: opens A and puts it on top
    await page.click("#recent-list .recent-item:nth-child(2) .recent-open");
    await page.waitForFunction((t) => document.getElementById("score-title").textContent === t && document.querySelector("#pages canvas") && !document.body.classList.contains("home"), titleA, { timeout: 180000 });
    await page.waitForTimeout(900);
    check((await titleNow()) === titleA && !(await page.evaluate(() => document.body.classList.contains("home"))), "a tap on a listed score opens it");
    await home();
    r = await rows();
    check(r[0].title === titleA && r[0].now && r[1].title === titleB, "and it goes to the top");
    // tap the open one: back to it, no reopen
    const keyBefore = await page.evaluate(() => app.state.scoreKey);
    await page.click("#recent-list .recent-item:nth-child(1) .recent-open");
    await page.waitForTimeout(500);
    check(!(await page.evaluate(() => document.body.classList.contains("home"))) && (await page.evaluate(() => app.state.scoreKey)) === keyBefore, "a tap on the open score just goes back to it");

    // reload: the list is on the start screen; a tap opens the score
    await boot();
    r = await rows();
    check((await box()) && r.length === 2 && !r.some((x) => x.now), `after a reload the start screen lists them (${r.map((x) => x.title).join(" | ")})`);
    await page.click("#recent-list .recent-item:nth-child(2) .recent-open");
    await page.waitForFunction((t) => document.getElementById("score-title").textContent === t && document.querySelector("#pages canvas"), titleB, { timeout: 180000 });
    check(true, "a tap on the start screen opens the score without Open score");
    await page.waitForTimeout(900);

    // × removes a copy
    await home();
    await page.click("#recent-list .recent-item:nth-child(2) .recent-x");
    await page.waitForTimeout(500);
    r = await rows();
    check(r.length === 1 && (await stored()).length === 1, "× takes a score off the list and out of storage");

    // Show all
    await openFile(C);
    await openFile(D);
    await openFile(A);
    await home();
    r = await rows();
    const more = await page.evaluate(() => ({ hidden: document.getElementById("recent-more").hidden, text: document.getElementById("recent-more").textContent }));
    check(r.length === 3 && !more.hidden && /Show all 4/.test(more.text), `three shown, then "${more.text}"`);
    await page.click("#recent-more");
    await page.waitForTimeout(400);
    check((await rows()).length === 4, "Show all lists them all");
    await page.click("#recent-more");

    // limits, with made-up copies
    const lim = await page.evaluate(async () => {
        const mk = (i, size, at) => ({ key: "fake" + i, name: `fake${i}.mscz`, title: `Fake ${i}`, kind: "score", openedAt: at, size, thumb: null });
        await app.recents.clear();
        for (let i = 0; i < 14; i++) await app.recents.add(mk(i, 1000, Date.now() + i), new ArrayBuffer(1000));
        const n = (await app.recents.list()).length;
        const newest = (await app.recents.list())[0].key;
        await app.recents.clear();
        for (let i = 0; i < 3; i++) await app.recents.add(mk(i, 20 * 1024 * 1024, Date.now() + i), new ArrayBuffer(20 * 1024 * 1024));
        const left = (await app.recents.list()).map((r) => r.key);
        const big = await app.recents.add(mk(99, 51 * 1024 * 1024, Date.now()), new ArrayBuffer(51 * 1024 * 1024));
        await app.recents.clear();
        return { n, newest, left, big };
    });
    check(lim.n === 12 && lim.newest === "fake13", `14 copies: the newest 12 are kept (${lim.n})`);
    check(lim.left.length === 2 && lim.left.includes("fake2") && !lim.left.includes("fake0"), `3 x 20 MB: over 50 MB, the oldest goes, the newest stays (${lim.left.join(", ")})`);
    check(lim.big === "too-big", "a file over 50 MB is not kept");

    // a copy that went missing
    await page.evaluate(async () => {
        await app.recents.clear();
        await app.recents.add({ key: "gone", name: "Gone.mscz", title: "Gone", kind: "score", openedAt: Date.now(), size: 10, thumb: null }, new ArrayBuffer(10));
        await new Promise((res) => { const q = indexedDB.open("pocketscore.recents"); q.onsuccess = () => { const tx = q.result.transaction("files", "readwrite"); tx.objectStore("files").delete("gone"); tx.oncomplete = () => { q.result.close(); res(); }; }; });
    });
    await page.click("#menu-open"); await page.click("#menu-score"); await page.waitForTimeout(300); // Home again, so the list is read afresh
    await home();
    await page.click("#recent-list .recent-item .recent-open");
    await page.waitForTimeout(800);
    const gone = await page.evaluate(async () => ({ status: document.getElementById("status").textContent, left: (await app.recents.list()).length }));
    check(/no longer on this device/.test(gone.status) && gone.left === 0, `a missing copy is said and dropped (${gone.status})`);

    // the setting off
    await openFile(B);
    await home();
    await page.click("#settings-open");
    await page.waitForTimeout(400);
    check(/\d+ scores?/.test(await page.textContent("#recent-usage")), `Settings says what is kept (${await page.textContent("#recent-usage")})`);
    await page.locator('[data-set="keepRecents"]').evaluate((el) => el.click());
    await page.waitForSelector("dialog#ask[open]", { timeout: 5000 });
    check(/Remove the kept copies too/.test(await page.textContent("#ask h2")), "turning it off asks about the kept copies");
    await page.click("#ask-buttons button:has-text('Keep them'), dialog#ask button:has-text('Keep them')");
    await page.waitForTimeout(500);
    const before = (await stored()).length;
    await page.locator("#settings-back, #settings-close").locator("visible=true").first().click();
    await page.waitForTimeout(300);
    check(!(await box()), "off: the list is hidden");
    await openFile(C);
    check((await stored()).length === before, "off: a score opened is not kept");
    await page.click("#settings-open");
    await page.locator('[data-set="keepRecents"]').evaluate((el) => el.click());
    await page.waitForTimeout(500);
    await page.locator("#settings-back, #settings-close").locator("visible=true").first().click();
    await home();
    check((await box()) && (await rows()).length === before, "on again: the list is back as it was");

    // no room on the device: said, and what was kept stays (a score not kept yet is opened, with one copy already kept)
    await page.evaluate(async () => {
        await app.recents.clear();
        await app.recents.add({ key: "keepme", name: "Keep me.mscz", title: "Keep me", kind: "score", openedAt: Date.now(), size: 10, thumb: null }, new ArrayBuffer(10));
    });
    await page.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException("full", "QuotaExceededError"); }; });
    const kept = (await stored()).length;
    await openFile(D);
    await page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
    await home();
    const note = await page.evaluate(() => ({ shown: !document.getElementById("recent-note").hidden, text: document.getElementById("recent-note").textContent }));
    check(note.shown && /room/.test(note.text) && (await stored()).length === kept, `no room: said under the list, nothing lost (${note.text})`);

    // Clear in Settings
    await page.click("#settings-open");
    await page.waitForTimeout(300);
    await page.click("#recent-clear");
    await page.waitForSelector("dialog#ask[open]", { timeout: 5000 });
    await page.click("dialog#ask button:has-text('Remove')");
    await page.waitForTimeout(600);
    check((await stored()).length === 0 && (await page.textContent("#recent-usage")) === "Nothing yet.", "Clear removes every copy");

    check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
    await context.close();
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
