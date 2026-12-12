// Soft limiter (1.1.0): off by default; on, loud sound can't pass full scale and quiet sound is unchanged.
// Runs the engine's real routing (routeOutput) on an offline audio graph. Needs the dev server on :5180.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "app/package.json"))("playwright");
const url = process.env.APP_URL || "http://127.0.0.1:5180/";
let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };
const browser = await chromium.launch();
try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await page.addInitScript(() => localStorage.setItem("pocketscore.whatsnew", "99.0.0"));
    const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(url);
    await page.waitForFunction(() => document.getElementById("status").textContent.startsWith("Ready"), null, { timeout: 120000 });
    check(await page.evaluate(() => app.settings.softLimiter === false && app.engine.limiter === false), "off by default");
    // the Settings switch drives the engine
    await page.click("#settings-open, [id*=settings-open]").catch(() => {});
    await page.evaluate(() => { const i = document.querySelector('[data-set="softLimiter"]'); i.click(); });
    check(await page.evaluate(() => app.settings.softLimiter === true && app.engine.limiter === true), "the switch turns it on");
    await page.evaluate(() => document.querySelector('[data-set="softLimiter"]').click());
    check(await page.evaluate(() => app.engine.limiter === false), "and off again");
    const r = await page.evaluate(async () => {
        const render = async (on, db) => {
            const sr = 48000, n = sr, ctx = new OfflineAudioContext(2, n, sr);
            const e = app.engine; const keep = { ctx: e.ctx, out: e.out };
            e.ctx = ctx; e.out = ctx.createGain(); e.limiterNodes = [];
            e.limiter = on;
            const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0), a = 10 ** (db / 20);
            for (let i = 0; i < n; i++) d[i] = a * (Math.sin(2 * Math.PI * 220 * i / sr) + 0.5 * Math.sin(2 * Math.PI * 660 * i / sr)) / 1.5;
            const s = ctx.createBufferSource(); s.buffer = buf; s.connect(e.out); s.start();
            const o = (await ctx.startRendering()).getChannelData(0);
            let pk = 0, sq = 0, over = 0; for (let i = n / 2; i < n; i++) { pk = Math.max(pk, Math.abs(o[i])); sq += o[i] * o[i]; if (Math.abs(o[i]) > 1) over++; }
            e.ctx = keep.ctx; e.out = keep.out; e.limiterNodes = []; e.limiterOn = false;
            return { pk, rms: Math.sqrt(sq / (n / 2)), over };
        };
        return { quietOff: await render(false, -20), quietOn: await render(true, -20), midOff: await render(false, -9), midOn: await render(true, -9), loudOff: await render(false, 22), loudOn: await render(true, 22) };
    });
    const dbd = (a, b) => 20 * Math.log10(a / b);
    check(Math.abs(dbd(r.quietOn.rms, r.quietOff.rms)) < 0.3, `quiet music unchanged (${dbd(r.quietOn.rms, r.quietOff.rms).toFixed(2)} dB)`);
    check(Math.abs(dbd(r.midOn.rms, r.midOff.rms)) < 0.5, `normal loud music about the same (${dbd(r.midOn.rms, r.midOff.rms).toFixed(2)} dB)`);
    check(r.loudOff.pk > 5, `a +22 dB signal is far over full scale without it (peak ${r.loudOff.pk.toFixed(1)})`);
    check(r.loudOn.pk <= 1 && r.loudOn.over === 0, `with it nothing passes full scale (peak ${r.loudOn.pk.toFixed(3)})`);
    check(errors.length === 0, "no page errors" + errors.join("|"));
} finally { await browser.close(); }
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
