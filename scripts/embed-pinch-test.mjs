// #40: in the Reso preview (PocketScore in an iframe), a two-finger pinch the score can still follow is
// taken by the score (the browser's own zoom is cancelled), but one it can't follow (already at its
// biggest zoom, spreading further) is left to the browser, so the website zooms instead. Real touch
// input over CDP; "left to the browser" is read as the touchmove not being cancelled.
// What this can't show: the browser then really zooming the website (needs a real phone).
// Needs the dev server and the stand-in: see scripts/embed-host-server.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "app/package.json"));
const { chromium } = require("playwright");

let failures = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); failures += ok ? 0 : 1; };

const browser = await chromium.launch();
try {
    const ctx = await browser.newContext({ viewport: { width: 820, height: 1100 }, hasTouch: true });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => check(false, "page error: " + e.message));
    // the stand-in website (scripts/embed-host-server.mjs): the origin PocketScore trusts, handing over the score
    await page.goto(process.env.HOST_URL || "http://localhost:3000/host");
    const frame = page.frames().find((f) => f !== page.mainFrame()) ?? await new Promise((r) => page.on("frameattached", r));
    await frame.waitForFunction(() => window.app?.state.score && app.state.playbackReady, null, { timeout: 180000 });
    await frame.evaluate(() => {
        window.__moves = [];
        window.addEventListener("touchmove", (e) => window.__moves.push(e.cancelable ? (e.defaultPrevented ? 1 : 0) : -1), { passive: true }); // after the viewer's own handler
    });

    const cdp = await ctx.newCDPSession(page);
    const box = await page.locator("#f").boundingBox();
    await page.mouse.move(0, 0);
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    // two fingers from `from` px apart to `to` px apart, in steps
    const pinch = async (from, to) => {
        const pt = (d, id) => ({ x: cx + (id ? d / 2 : -d / 2), y: cy, id });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(from, 0), pt(from, 1)] });
        for (let i = 1; i <= 12; i++) {
            const d = from + ((to - from) * i) / 12;
            await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(d, 0), pt(d, 1)] });
            await page.waitForTimeout(16);
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(700);
    };
    const zoom = () => frame.evaluate(() => app.state.zoom);
    const moves = async () => { const m = await frame.evaluate(() => { const m = window.__moves; window.__moves = []; return m; }); return m; };

    // control: a first, small pinch the score can follow is cancelled (so the browser doesn't zoom the website)
    await moves();
    await pinch(100, 160);
    const first = await moves();
    check(first.length > 0 && first.includes(1) && !first.includes(0), `a pinch the score can follow is taken by it (${first.filter((m) => m === 1).length} cancelled, ${first.filter((m) => m === 0).length} left to the browser)`);

    // spread until the score is as big as it goes
    let z = await zoom();
    for (let i = 0; i < 8 && (await zoom()) < 3.99; i++) {
        await pinch(100, 300);
    }
    z = await zoom();
    check(z >= 3.99, `the score reaches its biggest zoom by pinching (${z})`);
    await moves();
    await pinch(100, 300); // spreading further: not the score's to take
    const further = await moves();
    check(further.length > 0 && !further.includes(1), `spreading at the biggest zoom is left to the browser (${further.length} moves, ${further.filter((m) => m === 1).length} cancelled)`);
    check((await zoom()) >= 3.99, "and the score's own zoom stays put");
    console.log("info: the website's own zoom after that:", await page.evaluate(() => window.visualViewport.scale));
    await pinch(300, 100); // pinching in: the score can follow
    const inward = await moves();
    check(inward.length > 0 && !inward.includes(0), `pinching in is taken by the score (${inward.filter((m) => m === 1).length} cancelled, ${inward.filter((m) => m === -1).length} not cancelable, ${inward.filter((m) => m === 0).length} left to the browser)`);
    check((await zoom()) < z, "and it zoomed out");
} finally {
    await browser.close();
}
console.log(failures ? `${failures} FAILED` : "all ok");
process.exit(failures ? 1 : 0);
