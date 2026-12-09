// The owner's own devices send their playback log to the owner's counter (tracker/worker.js, POST /log), so
// a bug that happens "sometimes" (a stutter after tapping notes, a blank page) can be read afterwards without
// anyone having to remember to send a report. Only a device that holds the owner's key (typed on the hidden
// owner screen, `pocketscore.owner`) sends anything, and the counter refuses a wrong key; every other copy of
// PocketScore sends nothing of this. What is sent is what the playback report holds: times, score names and
// the device's own figures, never notes or files. Off in the Reso preview, with no counter address built in,
// and when the reader's "Share anonymous usage counts" is off.

import { USAGE_URL } from "./usage";
import type { LogEntry, PlayLog } from "./playlog";

const SEND_MS = 20_000;
const QUEUE_MAX = 400;
const BATCH = 100;

export interface OwnerLogHooks {
    log: PlayLog;
    version: string;
    enabled: () => boolean;
}

function readKey(name: string): string {
    try {
        return localStorage.getItem(name) || "";
    } catch {
        return "";
    }
}

/** Returns the function that stops it (every subscription gives one back). */
export function startOwnerLog(hooks: OwnerLogHooks): () => void {
    if (!USAGE_URL) {
        return () => {};
    }
    let queue: LogEntry[] = [];
    let sending = false;
    let refused = false; // the counter turned the log down: stop for this visit
    let announced = false;

    const stopListening = hooks.log.subscribe((e) => {
        if (refused || !readKey("pocketscore.owner")) {
            return;
        }
        queue.push(e);
        if (queue.length > QUEUE_MAX) {
            queue.splice(0, queue.length - QUEUE_MAX);
        }
    });

    async function flush() {
        const k = readKey("pocketscore.owner");
        const id = readKey("pocketscore.usage.id");
        if (sending || refused || !k || !id || !hooks.enabled()) {
            return;
        }
        if (!queue.length) {
            return; // nothing to say yet: not even a device line on its own
        }
        if (!announced) {
            // once a visit: which device this is, so the entries after it can be told apart
            announced = true;
            const mode = (matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone) ? "installed app" : "browser tab";
            queue.unshift({ t: queue[0].t - 1, kind: "device", detail: `${mode}; ${navigator.userAgent}; screen ${screen.width}x${screen.height} at ${+devicePixelRatio.toFixed(2)}x; ${(navigator as any).hardwareConcurrency || "?"} cores, ${(navigator as any).deviceMemory || "?"} GB` });
        }
        sending = true;
        const batch = queue.slice(0, BATCH);
        try {
            const r = await fetch(USAGE_URL + "/log", {
                method: "POST",
                body: JSON.stringify({ id, k, v: hooks.version, e: batch.map((x) => [x.t, x.kind, x.detail.slice(0, 600)]) }),
                headers: { "content-type": "text/plain" },
                keepalive: true,
                credentials: "omit",
            });
            if (r.status === 401 || r.status === 404) {
                refused = true; // the key is wrong, or the counter is a version that has no log yet: stop for this visit
                queue = [];
            } else if (r.ok) {
                queue = queue.filter((x) => !batch.includes(x)); // what arrived is gone; anything added since stays
            }
            // anything else (offline, the table full): kept for the next time
        } catch {
            // offline: the next flush carries the same entries
        } finally {
            sending = false;
        }
    }

    const timer = window.setInterval(() => void flush(), SEND_MS);
    const onHide = () => {
        if (document.visibilityState === "hidden") {
            void flush(); // the app may be closed from here
        }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
        stopListening();
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", onHide);
        window.removeEventListener("pagehide", onHide);
    };
}
