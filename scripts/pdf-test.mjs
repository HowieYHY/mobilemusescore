// Opening a PDF: it is read and drawn (measured on the canvas, not only "a canvas exists"), the playing
// controls give way to the page buttons, Notes writes on it and Save keeps the ink for that file, the
// page buttons move, a file that is not a PDF leaves the open PDF alone, and a score opened afterwards
// brings its own controls back.
//
// Needs the dev server: (cd app && npx vite --host 127.0.0.1 --port 5180)
// Usage: node scripts/pdf-test.mjs [score.mscz]

import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import fs from "node:fs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");

const scorePath = path.resolve(process.argv[2] || path.join(root, "real test musescores/Paper Hearts.mscz"));
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
const work = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), "pdf-test-"));

let failures = 0;
const check = (ok, msg) => {
    console.log((ok ? "ok   " : "FAIL ") + msg);
    failures += ok ? 0 : 1;
};

const browser = await chromium.launch();
try {
    // the fixture: three pages (the second one landscape), each with black text and a red block, made by
    // the browser itself
    const maker = await browser.newPage();
    await maker.setContent(`<style>
        @page { size: 8.5in 11in } @page wide { size: 11in 8.5in }
        .p { height: 10in; page-break-after: always; font: 40px sans-serif }
        .w { page: wide; height: 7.5in; page-break-after: always }
        .r { width: 300px; height: 120px; background: #d00 }
        </style>
        <div class="p">Page one<div class="r"></div></div>
        <div class="w p">Page two<div class="r"></div></div>
        <div class="p">Page three<div class="r"></div></div>`);
    const good = path.join(work, "fixture three pages.pdf");
    fs.writeFileSync(good, await maker.pdf({ preferCSSPageSize: true, printBackground: true }));
    await maker.close();
    const bad = path.join(work, "not really.pdf");
    fs.writeFileSync(bad, "this is plain text, not a PDF");

    const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });

    const openFile = async (file) => {
        await page.setInputFiles("#file-input", file);
    };
    // how much of a page's picture is not white, and whether red is in it
    const ink = (i) => page.evaluate((i) => {
        const el = app.state.pageEls[i];
        const out = { dark: 0, red: 0, canvases: 0 };
        for (const c of el.querySelectorAll(".tile canvas")) {
            out.canvases++;
            const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
            for (let p = 0; p < d.length; p += 4) {
                if (d[p] < 80 && d[p + 1] < 80 && d[p + 2] < 80) out.dark++;
                else if (d[p] > 180 && d[p + 1] < 60 && d[p + 2] < 60) out.red++;
            }
        }
        return out;
    }, i);

    await openFile(good);
    await page.waitForFunction(() => app.state.pdf && document.querySelector(".page .tile canvas"), null, { timeout: 60000 });
    check(await page.evaluate(() => app.state.score.pages.length) === 3, "3 pages read");
    const sizes = await page.evaluate(() => app.state.score.pages.map((p) => p.w / p.h));
    check(sizes[0] < 1 && sizes[1] > 1 && sizes[2] < 1, `page shapes kept (portrait, landscape, portrait): ${sizes.map((s) => s.toFixed(2)).join(" ")}`);
    check(await page.evaluate(() => document.getElementById("score-title").textContent) === "fixture three pages", "title is the file name");
    const first = await ink(0);
    check(first.dark > 500 && first.red > 2000, `page 1 drawn: ${first.dark} dark px (text), ${first.red} red px (block)`);

    // controls
    const ctl = await page.evaluate(() => ({
        pdfClass: document.body.classList.contains("pdf"),
        play: getComputedStyle(document.getElementById("play")).display,
        nav: getComputedStyle(document.getElementById("pdf-nav")).display,
        notes: !document.getElementById("notes-toggle").disabled,
        edit: document.getElementById("edit-toggle").disabled,
        mixer: document.getElementById("mixer-toggle").disabled,
        contDisabled: [...document.getElementById("view-mode").options].filter((o) => o.disabled).map((o) => o.value),
    }));
    check(ctl.pdfClass && ctl.play === "none" && ctl.nav !== "none", "play controls hidden, page buttons shown");
    check(ctl.notes && ctl.edit && ctl.mixer, "Notes on; Edit and Mixer off");
    check(ctl.contDisabled.join() === "continuous_h,continuous_v", `continuous views off (${ctl.contDisabled})`);

    // page buttons (page view: scrolls to the next page)
    const label0 = await page.textContent("#pdf-page");
    await page.click("#pdf-next");
    await page.waitForFunction(() => document.getElementById("pdf-page").textContent.startsWith("Page 2"), null, { timeout: 5000 }).catch(() => {});
    const label1 = await page.textContent("#pdf-page");
    check(label0.startsWith("Page 1") && label1.startsWith("Page 2"), `Next goes from "${label0}" to "${label1}"`);
    await page.waitForFunction(() => document.querySelectorAll(".page")[1].querySelector(".tile canvas"), null, { timeout: 20000 });
    const second = await ink(1);
    check(second.dark > 500 && second.red > 2000, `page 2 drawn on scrolling to it: ${second.dark} dark, ${second.red} red`);

    // writing: Notes, a stroke on page 1, Save
    await page.evaluate(() => document.querySelectorAll(".page")[0].scrollIntoView({ block: "start" }));
    await page.click("#notes-toggle");
    await page.evaluate(() => app.notes.setTool("pen"));
    const box = await page.evaluate(() => {
        const r = document.querySelectorAll(".page")[0].getBoundingClientRect();
        return { x: r.left + r.width * 0.3, y: r.top + r.height * 0.5 };
    });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 20, { steps: 6 });
    await page.mouse.move(box.x + 120, box.y - 10, { steps: 6 });
    await page.mouse.up();
    check(await page.evaluate(() => document.querySelectorAll(".page")[0].querySelectorAll("svg.ink path").length) === 1, "a stroke is drawn on the page");
    check(await page.evaluate(() => !document.getElementById("save").disabled), "Save lights up");
    await page.click("#save");
    check(await page.evaluate(() => document.getElementById("save").disabled), "Save keeps it");
    await page.click("#notes-done");

    // a file that is not a PDF: said plainly, the open PDF stays
    await openFile(bad);
    await page.waitForFunction(() => /not a PDF|Could not/.test(document.getElementById("status").textContent), null, { timeout: 20000 }).catch(() => {});
    const msg = await page.textContent("#status");
    check(/PDF/.test(msg), `bad file says so: "${msg}"`);
    check(await page.evaluate(() => !!app.state.pdf && app.state.score.pages.length === 3), "the open PDF is untouched");

    // the same file again (after another PDF content): the ink comes back, found by the file's contents
    await page.evaluate(() => (document.getElementById("file-input").value = ""));
    const copy = path.join(work, "renamed copy.pdf");
    fs.copyFileSync(good, copy);
    await openFile(copy);
    await page.waitForFunction(() => document.getElementById("score-title").textContent === "renamed copy", null, { timeout: 20000 });
    await page.waitForSelector(".page svg.ink path", { timeout: 10000 }).catch(() => {});
    check(await page.evaluate(() => document.querySelectorAll(".page")[0].querySelectorAll("svg.ink path").length) === 1, "ink is back on a renamed copy of the same file");

    // Page by page
    await page.selectOption("#view-mode", "page_turn");
    await page.waitForFunction(() => app.state.pageEls[0]?.closest(".slot"), null, { timeout: 10000 });
    await page.waitForFunction(() => document.querySelector(".page .tile canvas"), null, { timeout: 20000 });
    const t0 = await page.textContent("#pdf-page");
    await page.click("#pdf-next");
    await page.waitForFunction(() => document.getElementById("pdf-page").textContent.startsWith("Page 2"), null, { timeout: 5000 }).catch(() => {});
    check(t0.startsWith("Page 1") && (await page.textContent("#pdf-page")).startsWith("Page 2"), `page by page: ${t0} then ${await page.textContent("#pdf-page")}`);
    await page.selectOption("#view-mode", "page");

    // a score after the PDF: its own controls return
    if (fs.existsSync(scorePath)) {
        await openFile(scorePath);
        await page.waitForFunction(() => !app.state.pdf && app.state.score?.tracks.length > 0, null, { timeout: 120000 });
        const after = await page.evaluate(() => ({
            pdfClass: document.body.classList.contains("pdf"),
            play: getComputedStyle(document.getElementById("play")).display,
            playOn: !document.getElementById("play").disabled,
            cont: [...document.getElementById("view-mode").options].some((o) => o.disabled),
        }));
        check(!after.pdfClass && after.play !== "none" && after.playOn && !after.cont, "a score brings Play and the continuous views back");
        await page.waitForSelector(".page .tile canvas", { timeout: 60000 });
    } else {
        console.log("skip score: not found");
    }
    check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
} finally {
    await browser.close();
    fs.rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
