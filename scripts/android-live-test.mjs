// What 1.0.38 changed, checked in the reader's INSTALLED app on a real Android phone (5 Dec 2026):
// the version, pages drawn (the canvas restore), sound without gaps (the chunk player's accounting),
// and two scores opened one right after the other (the open queue): the screen and the engine must end
// on the same, second score. Read only: opening writes nothing (only Save does), the volume is quiet
// and not saved, no setting is changed. Plain DevTools connection. Its only input is one tap on Play
// sent into the page over DevTools, after checking PocketScore is in front. Doesn't turn the screen off.
// Refuses when a score is already open in the reader's app (it would replace it).
// Usage: node scripts/android-live-test.mjs [scoreA.mscz] [scoreB.mscz]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adb } from "./lib/adb.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "real test musescores");
const scoreA = path.resolve(process.argv[2] || path.join(dir, "midnight sun.mscz"));
const scoreB = path.resolve(process.argv[3] || path.join(dir, "Paper Hearts.mscz"));
const SITE = "https://howieyhy.github.io/mobilemusescore/";
const EXPECT = process.env.VERSION || "1.0.38";
const sh = (...a) => adb("shell", ...a).toString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const webapk = sh("pm", "list", "packages").split(/\s+/).map((l) => l.replace("package:", ""))
    .filter((p) => p.startsWith("org.chromium.webapk"))
    .find((p) => {
        const apk = sh("pm", "path", p).trim().split("\n")[0].replace("package:", "");
        return adb("exec-out", "unzip", "-p", apk, "AndroidManifest.xml").toString("utf16le").includes(SITE);
    });
if (!webapk) {
    console.log("PocketScore isn't installed on this phone");
    process.exit(2);
}
const focus = () => sh("dumpsys", "window").match(/mCurrentFocus=.*/)?.[0] ?? "";
const inFront = () => new RegExp(`${webapk.replace(/\./g, "\\.")}|WebApkActivity`).test(focus());
const launch = () => sh("am", "start", "-n", sh("cmd", "package", "resolve-activity", "--brief", webapk).trim().split("\n").pop());

let failures = 0;
const check = (ok, what) => {
    console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
    if (!ok) failures++;
};

if (!sh("dumpsys", "window").includes("isKeyguardShowing=false")) {
    console.log("the phone is locked: unlock it and run again");
    process.exit(2);
}
launch();
for (let i = 0; i < 80 && !inFront(); i++) await sleep(500);
if (!inFront()) {
    console.log(`PocketScore didn't come to the front (${focus()}); stopping without any input`);
    process.exit(2);
}
adb("forward", "tcp:9223", "localabstract:chrome_devtools_remote");
let target;
for (let i = 0; i < 40 && !target; i++) {
    await sleep(1000);
    target = await fetch("http://localhost:9223/json/list").then((r) => r.json()).catch(() => [])
        .then((l) => l.find((t) => t.type === "page" && t.url.startsWith(SITE)));
}
if (!target) {
    console.log("no PocketScore page found over DevTools; stopping");
    adb("forward", "--remove", "tcp:9223");
    process.exit(2);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let nextId = 1;
const waiting = new Map();
ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
    }
};
const send = (method, params = {}) => new Promise((resolve) => {
    const id = nextId++;
    waiting.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
});
const run = async (expression) => {
    const m = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description || "evaluate failed");
    return m.result?.result?.value;
};
const until = async (expression, ms = 60000) => {
    for (const t = Date.now(); Date.now() - t < ms; await sleep(300)) {
        if (await run(expression).catch(() => false)) return true;
    }
    return false;
};
const b64 = (p) => fs.readFileSync(p).toString("base64");
// open without waiting (a string of code to run in the page); `name`/`file` are the score's
const openCode = (p) => `(() => { const bin = atob("${b64(p)}"); const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return app.openScore(${JSON.stringify(path.basename(p))}, b.buffer); })()`;
// what the screen shows and what the engine holds: they must be the same score
const both = () => run(`(async () => ({ title: document.getElementById("score-title").textContent, stateTitle: app.state.score?.title,
    uiTracks: app.state.tracks.length, engineTracks: (await app.engine.tracks()).length, key: app.state.scoreKey }))()`);
// pages drawn: the share of sampled pixels that aren't blank, on the first page's canvas
const inked = () => run(`(() => { const c = document.querySelector(".page canvas"); if (!c) return -1;
    const g = c.getContext("2d"); const w = c.width, h = c.height; let ink = 0, n = 0;
    for (let y = 0; y < h; y += 4) { const row = g.getImageData(0, y, w, 1).data;
        for (let x = 0; x < w; x += 4) { n++; if (row[x * 4 + 3] > 0 && (row[x * 4] < 200 || row[x * 4 + 1] < 200 || row[x * 4 + 2] < 200)) ink++; } }
    return ink / n; })()`);

try {
    await until(`document.getElementById("status").textContent.startsWith("Ready") || !!app.state.score`, 180000);
    const version = await run(`document.getElementById("version").textContent`);
    console.log("installed app:", webapk, version);
    check(version.includes(EXPECT), `the installed app shows ${EXPECT}`);
    if (!version.includes(EXPECT)) {
        console.log("  still on the old version: close PocketScore completely, reopen it with internet, run again");
        throw new Error("old version");
    }
    if (await run(`!!app.state.score`)) {
        console.log("a score is already open in the reader's app: not replacing it; stopping");
        process.exit(2);
    }

    // 1. one score: pages drawn, sound without gaps
    await run(openCode(scoreA));
    await until(`app.state.playbackReady && !!document.querySelector(".page canvas")`, 180000);
    await sleep(1500);
    const a = await both();
    console.log("  A alone:", JSON.stringify(a));
    check(a.engineTracks === a.uiTracks && a.title.length > 0, "one score: the screen and the engine agree");
    const ink = await inked();
    check(ink > 0.002, `page 1 of ${path.basename(scoreA)} has notation drawn (${(ink * 100).toFixed(1)}% of the page inked)`);
    await run(`app.engine.setMasterVolume(-30)`); // quiet; not saved
    if (!inFront()) throw new Error(`PocketScore isn't in front (${focus()}): no tap`);
    const p = await run(`(() => { const r = document.getElementById("play").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    check(await until(`app.state.playing`, 30000), "Play starts the music");
    const g0 = await run(`app.engine.underruns`);
    let heard = 0;
    for (let i = 0; i < 20; i++) { // 20 s
        await sleep(1000);
        if (await run(`performance.now() - app.engine.levelAt < 1000 && app.engine.level > 0.0005`).catch(() => false)) heard++;
    }
    const g1 = await run(`app.engine.underruns`);
    check(heard >= 10, `sound was heard in ${heard} of 20 seconds`);
    check(g1 - g0 === 0, `no sound gaps in 20 s of play (${g1 - g0})`);
    await run(`app.engine.pause()`);

    // 2. two scores, the second asked for at once: both must end on the second
    await run(openCode(scoreB));
    await until(`app.state.playbackReady && !!document.querySelector(".page canvas")`, 180000);
    await sleep(1500);
    const b = await both();
    console.log("  B alone:", JSON.stringify(b));
    const inkB = await inked();
    check(inkB > 0.002, `page 1 of ${path.basename(scoreB)} has notation drawn (${(inkB * 100).toFixed(1)}% inked)`);
    const raced = await run(`(async () => {
        const code = (name, data) => { const bin = atob(data); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return app.openScore(name, b.buffer); };
        const first = code(${JSON.stringify(path.basename(scoreA))}, "${b64(scoreA)}");
        const second = code(${JSON.stringify(path.basename(scoreB))}, "${b64(scoreB)}");
        return [await first, await second];
    })()`);
    console.log("  both opens answered:", JSON.stringify(raced));
    await until(`app.state.playbackReady`, 180000);
    await sleep(1500);
    const r = await both();
    console.log("  after A then B at once:", JSON.stringify(r));
    check(r.engineTracks === r.uiTracks, "A then B at once: the screen and the engine hold the same score");
    check(r.title === b.title && r.uiTracks === b.uiTracks, "A then B at once: it ends on the second score, B");
} finally {
    console.log("  health:", JSON.stringify(await run(`app.engine.health`).catch(() => null)));
    await run(`app.state?.playing && app.engine.pause()`).catch(() => {});
    ws.close();
    adb("forward", "--remove", "tcp:9223");
}
console.log(failures ? `\n${failures} FAILED` : "\nall passed");
process.exit(failures ? 1 : 0);
