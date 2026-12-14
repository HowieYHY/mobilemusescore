// Service worker: keeps the whole app on the device so scores open and play
// offline after the first visit. The list of files comes from precache.json,
// written at build time by scripts/gen-precache.mjs.

// Replaced with the build's content hash by scripts/gen-precache.mjs, so every
// build is a new service worker and a new cache (old ones are deleted).
const VERSION = "__BUILD_VERSION__";
const CACHE = "pocketscore-" + VERSION;

async function sha1(res) {
    const digest = await crypto.subtle.digest("SHA-1", await res.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Downloads one listed file and checks it is the one this build lists (its hash). GitHub Pages' servers
// keep every file for 10 minutes, each on its own clock, so just after a deploy a phone can be handed an
// older copy of a single file (a stale index.html beside new scripts left the installed app on a bare page,
// 14 Dec 2026). A wrong copy is asked for again under a different address, which that cache has not seen;
// still wrong or missing, the file counts as not downloaded. Returns { res } or { why }.
async function download(f) {
    const tries = [f.url, f.url + (f.url.includes("?") ? "&" : "?") + "v=" + (f.h || "x")];
    let why = "";
    for (const u of tries) {
        try {
            const r = await fetch(u, { cache: "no-store" });
            if (!r.ok) {
                why = "HTTP " + r.status;
            } else if (!f.h || await sha1(r.clone()) === f.h) {
                return { res: r };
            } else {
                why = "an out-of-date copy was sent";
            }
        } catch (err) {
            why = (err && err.message) || "the connection failed";
        }
    }
    return { why };
}

// The copy of `url` kept by an earlier version, if any
async function previous(url) {
    for (const key of await caches.keys()) {
        if (key !== CACHE && key.startsWith("pocketscore-")) {
            const hit = await (await caches.open(key)).match(url);
            if (hit) {
                return hit;
            }
        }
    }
    return null;
}

async function tellPages(msg) {
    for (const c of await self.clients.matchAll({ includeUncontrolled: true })) {
        c.postMessage(msg);
    }
}

self.addEventListener("install", (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        const res = await fetch("precache.json", { cache: "no-store" });
        const { files } = await res.json();
        const total = files.reduce((a, f) => a + f.size, 0);
        let done = 0;
        let lastTold = 0;
        // files that could not be downloaded (the connection dropped, the server said no), and why: the
        // page writes the first few into its log, since "1 file" alone told nothing (14 Dec 2026)
        let missing = 0;
        const failed = [];
        // a write failed because the device is out of storage
        let noRoom = false;
        // one by one (addAll fails as a whole). An update keeps the files that
        // haven't changed (same content hash) instead of downloading the whole
        // app again, so it finishes quickly, before the app is closed.
        for (const f of files) {
            const url = new URL(f.url, self.registration.scope).href;
            try {
                // stored already by an earlier try of this same install that did not finish
                const mine = f.h ? await cache.match(url) : null;
                if (!mine || await sha1(mine) !== f.h) {
                    const prev = f.h ? await previous(url) : null;
                    if (prev && await sha1(prev.clone()) === f.h) {
                        await cache.put(url, prev);
                    } else {
                        const got = await download(f);
                        if (got.res) {
                            await cache.put(url, got.res);
                        } else {
                            missing++;
                            failed.push(`${f.url} (${got.why})`);
                        }
                    }
                }
            } catch (err) {
                // no room for the new copy beside the older one. The reader chose offline first (6 Dec 2026):
                // an update that can't be stored whole is not installed, so the version that works offline
                // stays as it is (see below)
                missing++;
                failed.push(`${f.url} (${(err && err.name) || "error"})`);
                if (err && err.name === "QuotaExceededError") {
                    noRoom = true;
                    if (self.registration.active) {
                        break; // nothing more will fit; stop filling the disk
                    }
                }
            }
            done += f.size;
            if (done - lastTold > total / 50) {
                lastTold = done;
                await tellPages({ type: "sw-progress", done, total });
            }
        }
        // An update with files missing must not take over: activating deletes the older version's
        // complete copy, and the app would then need the network for what is missing (no sound, or no
        // engine, offline, where it worked before). Failing here keeps the older version as it is;
        // the browser tries again at the next visit, and what was downloaded this time is kept.
        // (A first install has nothing to lose: it goes on, and the fetch handler fills the gaps.)
        if (missing && self.registration.active) {
            if (noRoom) {
                // a half-filled copy of the new version would only take room the older one needs to
                // stay whole, and cannot finish; the page tells the reader and offers a retry
                await caches.delete(CACHE).catch(() => {});
            }
            await tellPages({ type: "sw-update-failed", missing, noRoom, failed: failed.slice(0, 5) });
            throw new Error(`update not installed: ${missing} file(s) could not be downloaded`);
        }
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) {
            // only PocketScore's own versions: other apps on this address keep their caches
            if (key !== CACHE && key.startsWith("pocketscore-")) {
                await caches.delete(key);
            }
        }
        await self.clients.claim();
    })());
});

// A score shared to PocketScore from another app (Android's Share list, from
// the manifest's share_target) arrives as a form POST. Keep it until the app
// picks it up (main.ts, ?shared=1), then show the app.
const SHARED = "shared-score";

async function receiveShared(req) {
    try {
        const file = (await req.formData()).getAll("score").find((f) => f instanceof File);
        if (file) {
            const cache = await caches.open(SHARED);
            await cache.put(new URL("shared-score", self.registration.scope).href, new Response(file, {
                headers: { "x-name": encodeURIComponent(file.name || "shared.mscz") },
            }));
        }
    } catch (err) {
        // the app says there was nothing to open
    }
    return Response.redirect(new URL("./?shared=1", self.registration.scope).href, 303);
}

// Cache first (everything here is versioned by the build), falling back to the
// network and remembering what it returns.
self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method === "POST" && new URL(req.url).pathname.endsWith("/share")) {
        event.respondWith(receiveShared(req));
        return;
    }
    if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) {
        return;
    }
    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const url = new URL(req.url);
        // a folder's page is kept as its index.html, whatever follows the "?" (href would put the
        // query in the middle: "/?shared=1index.html")
        const key = url.pathname.endsWith("/") ? url.origin + url.pathname + "index.html" : url.href;
        const hit = await cache.match(key, { ignoreSearch: true }) || await cache.match(req, { ignoreSearch: true });
        if (hit) {
            return hit;
        }
        try {
            const res = await fetch(req);
            if (res.ok && res.type === "basic") {
                cache.put(key, res.clone()).catch(() => {}); // no room: served from the network instead
            }
            return res;
        } catch (err) {
            if (req.mode === "navigate") {
                const shell = await cache.match(new URL("index.html", self.registration.scope).href);
                if (shell) {
                    return shell;
                }
            }
            throw err;
        }
    })());
});
