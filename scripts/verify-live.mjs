// Checks the PUBLISHED site against the build that was just deployed (the user's phone was left on a bare
// page by a half-updated copy after a deploy, 14 Dec 2026). Waits until the live precache.json has the
// build's version (GitHub Pages takes a minute or more), then downloads every listed file and compares its
// hash and size, and checks index.html names a script that is really there.
// Every request carries a throwaway query so it reaches the origin and not a cache of the last deploy.
//
// Usage: node scripts/verify-live.mjs [dist dir = app/dist] [site url]   (exit 1 on any problem)

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.resolve(process.argv[2] || path.join(root, "app/dist"));
const base = (process.argv[3] || "https://howieyhy.github.io/mobilemusescore/").replace(/\/?$/, "/");
const want = JSON.parse(fs.readFileSync(path.join(dist, "precache.json"), "utf8"));
const bust = () => "?verify=" + Date.now() + Math.random().toString(36).slice(2, 7);

console.log(`waiting for ${base} to serve build ${want.version} ...`);
const deadline = Date.now() + 10 * 60 * 1000;
let live = null;
while (Date.now() < deadline) {
    try {
        const r = await fetch(base + "precache.json" + bust(), { cache: "no-store" });
        if (r.ok) {
            live = await r.json();
            if (live.version === want.version) {
                break;
            }
        }
    } catch (err) {
        // not reachable yet
    }
    live = null;
    await new Promise((r) => setTimeout(r, 15000));
}
if (!live) {
    console.log("FAIL the site never served build " + want.version + " within 10 minutes");
    process.exit(1);
}

let bad = 0;
let count = 0;
const queue = want.files.filter((f) => f.url !== "./");
async function worker() {
    while (queue.length) {
        const f = queue.shift();
        try {
            const r = await fetch(base + f.url + bust(), { cache: "no-store" });
            if (!r.ok) {
                bad++;
                console.log(`FAIL ${f.url}: HTTP ${r.status}`);
                continue;
            }
            const b = Buffer.from(await r.arrayBuffer());
            const h = crypto.createHash("sha1").update(b).digest("hex");
            if (b.length !== f.size || (f.h && h !== f.h)) {
                bad++;
                console.log(`FAIL ${f.url}: served ${b.length} bytes, build has ${f.size}${f.h && h !== f.h ? " (different content)" : ""}`);
            }
            count++;
        } catch (err) {
            bad++;
            console.log(`FAIL ${f.url}: ${err.message}`);
        }
    }
}
await Promise.all(Array.from({ length: 8 }, worker));

// the page itself must name a script and a style sheet the site really has
const html = await (await fetch(base + "index.html" + bust(), { cache: "no-store" })).text();
for (const ref of html.match(/assets\/[A-Za-z0-9_.-]+\.(js|css)/g) || []) {
    const r = await fetch(base + ref + bust(), { cache: "no-store" });
    if (!r.ok) {
        bad++;
        console.log(`FAIL index.html names ${ref}, which gives HTTP ${r.status}`);
    }
}
console.log(bad ? `LIVE SITE PROBLEMS: ${bad} (of ${count + bad} files)` : `live site OK: ${count} files match build ${want.version}`);
process.exit(bad ? 1 : 0);
