// The owner's devices send their playback log to the owner's counter (app/src/ownerlog.ts, tracker/worker.js
// POST /log). The real Worker runs on an SQLite stand-in for D1 and the real page (dev server, counter built
// in) sends. Checks:
//   - /log refuses a missing or wrong key and stores nothing; a resend of the same entries adds no rows,
//   - an ordinary copy (no owner key on the device) sends no log, however much it logs,
//   - a device holding the owner's key sends its log (a "device" line first, then the entries, with its install id),
//   - a wrong key kept on a device is refused once and the device stops sending,
//   - Settings' "Share anonymous usage counts" off sends nothing even on the owner's device.
//
// Starts its own dev server (port 5193) and counter (port 8798).
// Usage: node scripts/ownerlog-test.mjs

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");
const { default: worker } = await import("../tracker/worker.js");

let failures = 0;
const check = (ok, what) => {
    console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
    if (!ok) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const db = new DatabaseSync(":memory:");
db.exec(fs.readFileSync(path.join(root, "tracker/schema.sql"), "utf8"));
const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return {}; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
});
const env = {
    DB: { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) },
    STATS_KEY: "test-key-0123456789",
};
let logRequests = 0;
const counter = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    if (req.url === "/log") logRequests++;
    const r = await worker.fetch(new Request("http://127.0.0.1:8798" + req.url, {
        method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
    }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((r) => counter.listen(8798, "127.0.0.1", r));
const COUNTER = "http://127.0.0.1:8798";

const e = { ...process.env, VITE_USAGE_URL: COUNTER };
const server = spawn("npx.cmd", ["vite", "--port", "5193", "--strictPort", "--host", "127.0.0.1"], { cwd: path.join(root, "app"), env: e, shell: true, stdio: "ignore" });
const killAll = () => spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
const rows = () => db.prepare("SELECT * FROM logs ORDER BY t, rowid").all();
const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };

let browser;
try {
    for (let i = 0; i < 60; i++) {
        try { if ((await fetch("http://127.0.0.1:5193/")).ok) break; } catch { /* not up yet */ }
        await sleep(500);
    }
    // ---- the counter itself
    const post = (body) => fetch(COUNTER + "/log", { method: "POST", body: JSON.stringify(body) });
    const entries = [[1000, "tap", "one"], [2000, "pages", "two"]];
    check((await post({ id: "abcdefgh-1", e: entries })).status === 401 && rows().length === 0, "/log with no key: refused, nothing stored");
    check((await post({ id: "abcdefgh-1", k: "wrong", e: entries })).status === 401 && rows().length === 0, "/log with a wrong key: refused, nothing stored");
    check((await post({ id: "abcdefgh-1", k: env.STATS_KEY, v: "9.9.9", e: entries })).status === 200 && rows().length === 2, "/log with the key stores the entries");
    await post({ id: "abcdefgh-1", k: env.STATS_KEY, v: "9.9.9", e: entries });
    check(rows().length === 2, "the same entries sent again add no rows");
    check((await post({ id: "bad id", k: env.STATS_KEY, e: entries })).status === 400, "bad install id: refused");
    db.exec("DELETE FROM logs");

    browser = await chromium.launch();
    const visit = async (setup, act) => {
        const ctx = await browser.newContext({ viewport: { width: 400, height: 800 } });
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", (x) => errors.push(String(x)));
        await page.goto("http://127.0.0.1:5193/");
        await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
        await page.evaluate(setup);
        await page.reload();
        await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
        await page.evaluate(act);
        await page.evaluate(() => { // the app goes to the background: what is queued is sent at once
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
        });
        await sleep(2500);
        await ctx.close();
        return errors;
    };
    const add = () => { app.playLog.add("tap", "2 taps while stopped"); app.playLog.add("pages", "page 2 was blank for 6 s"); };

    // an ordinary copy: no key on the device
    let before = logRequests;
    let errors = await visit(() => localStorage.removeItem("pocketscore.owner"), add);
    check(logRequests === before && rows().length === 0, "an ordinary copy (no owner key) sends no log");

    // the owner's device
    errors = await visit(() => localStorage.setItem("pocketscore.owner", "test-key-0123456789"), add);
    const got = rows();
    check(got.length >= 3 && got[0].kind === "device" && /Mozilla|HeadlessChrome/.test(got[0].detail), `the owner's device sends a device line first (${got[0]?.kind})`);
    check(got.some((r) => r.kind === "tap" && r.detail === "2 taps while stopped") && got.some((r) => r.kind === "pages"), "...then its entries");
    check(new Set(got.map((r) => r.id)).size === 1 && /^[a-z0-9-]{8,40}$/.test(got[0].id) && got.every((r) => r.v), "all under one install id, with the app version");
    check(errors.length === 0, "no page errors");
    db.exec("DELETE FROM logs");

    // a wrong key kept on a device: refused, then silent
    before = logRequests;
    await visit(() => localStorage.setItem("pocketscore.owner", "not-the-key"), add);
    check(rows().length === 0 && logRequests - before >= 1 && logRequests - before <= 2, `a wrong key is refused and stores nothing (${logRequests - before} request)`);

    // the reader's off switch
    before = logRequests;
    await visit(() => localStorage.setItem("pocketscore.owner", "test-key-0123456789"), () => { app.settings.shareUsage = false; app.playLog.add("tap", "taps"); });
    check(rows().length === 0 && logRequests === before, "Share anonymous usage counts off: nothing is sent, even on the owner's device");
} finally {
    await browser?.close();
    killAll();
    counter.close();
}
console.log(failures ? failures + " failure(s)" : "owner log checks passed");
process.exit(failures ? 1 : 0);
