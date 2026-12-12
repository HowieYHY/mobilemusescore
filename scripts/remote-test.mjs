// A private copy of the app you can open from your phone, from anywhere, without touching the real site.
//
//   node scripts/remote-test.mjs                build the working tree, serve it, publish over Tailscale
//   node scripts/remote-test.mjs --skip-build   serve the copy built last time
//   node scripts/remote-test.mjs --dev          Vite's dev server instead (live reload, no service worker/CSP)
//   node scripts/remote-test.mjs --cloudflare   a public https link instead of Tailscale (anyone with the
//                                               link can open it: for a quick look, with no Tailscale on the phone)
//
// Why it is safe for the real site and its data:
//  - it builds with --mode remote, so app/.env.production (the usage counter's address) is NOT read: nothing
//    is counted, and no playback log is sent;
//  - it builds into build/remote-dist, never app/dist, so it can't be published by mistake;
//  - the address is its own origin, so the phone's notes, drafts and settings for the real site are not touched.
// Ctrl+C stops the server and takes the link down.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = path.join(root, "app");
const out = path.join(root, "build", "remote-dist");
const args = new Set(process.argv.slice(2));
const dev = args.has("--dev"), cloudflare = args.has("--cloudflare");
const PORT = dev ? 5181 : 4181;       // not 5180/4173: the tests use those
const HTTPS_PORT = 8443;              // Tailscale's :443 is already used by another service on this PC
const vite = path.join(app, "node_modules", "vite", "bin", "vite.js");
const run = (cmd, a, o = {}) => spawnSync(cmd, a, { stdio: "inherit", cwd: app, ...o });
const children = [];
let tailscaleOn = false;

function stop() {
    if (tailscaleOn) spawnSync("tailscale", ["serve", `--https=${HTTPS_PORT}`, "off"], { stdio: "ignore" });
    for (const c of children) if (c.pid) spawnSync("taskkill", ["/pid", String(c.pid), "/t", "/f"], { stdio: "ignore" });
}
for (const s of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(s, () => { stop(); process.exit(0); });
process.on("exit", stop);

if (!dev && !args.has("--skip-build")) {
    console.log("Building a test copy (no usage counter)…");
    fs.rmSync(out, { recursive: true, force: true });
    const steps = [
        ["node", [path.join(root, "scripts", "copy-pdfjs.mjs")]],
        [process.execPath, [vite, "build", "--mode", "remote", "--outDir", out, "--emptyOutDir"]],
        ["node", [path.join(root, "scripts", "gen-precache.mjs"), out]],
    ];
    for (const [c, a] of steps) if (run(c, a).status !== 0) { console.error("Build failed."); process.exit(1); }
}
if (!dev && !fs.existsSync(path.join(out, "index.html"))) { console.error("No test copy yet: run without --skip-build."); process.exit(1); }

const viteArgs = dev
    ? [vite, "--port", String(PORT), "--host", "127.0.0.1", "--mode", "remote", "--strictPort"]
    : [vite, "preview", "--outDir", out, "--port", String(PORT), "--host", "127.0.0.1", "--mode", "remote", "--strictPort"];
const server = spawn(process.execPath, viteArgs, { cwd: app, stdio: "inherit" });
children.push(server);
server.on("exit", (c) => { console.error(`The server stopped (${c}).`); stop(); process.exit(1); });

// wait until it answers
for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 59) { console.error("The server didn't start."); process.exit(1); }
}

const version = JSON.parse(fs.readFileSync(path.join(app, "package.json"), "utf8")).version;
if (cloudflare) {
    const cf = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
    children.push(cf);
    let shown = false;
    const look = (b) => {
        const m = !shown && /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(b));
        if (m) { shown = true; console.log(`\nOpen on your phone (public link, anyone with it can open it):\n  ${m[0]}\nVersion ${version}${dev ? " (dev server)" : ""}. Ctrl+C to stop.\n`); }
    };
    cf.stdout.on("data", look); cf.stderr.on("data", look);
} else {
    const r = spawnSync("tailscale", ["serve", "--bg", `--https=${HTTPS_PORT}`, `http://127.0.0.1:${PORT}`], { encoding: "utf8" });
    if (r.status !== 0) { console.error(`tailscale serve failed:\n${r.stdout}${r.stderr}`); process.exit(1); }
    tailscaleOn = true;
    const url = /https:\/\/\S+/.exec(r.stdout + r.stderr)?.[0] ?? `(see: tailscale serve status)`;
    console.log(`\nOpen on your phone (Tailscale must be on there, signed in to the same account):\n  ${url.replace(/\/$/, "")}\nVersion ${version}${dev ? " (dev server)" : ""}. Ctrl+C to stop.\n`);
}
