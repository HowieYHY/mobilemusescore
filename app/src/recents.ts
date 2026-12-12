// Recent scores (1.1.0): a copy of each score or PDF the reader opens, kept on this device so the start page can
// open it again without Open score. The browser cannot reopen a file by its place on the device (Android's Chrome
// keeps no file handles), so the bytes are kept, in IndexedDB, the same private per-site storage as the drafts
// (editdraft.ts). Nothing is sent anywhere, and the file the reader opened is never touched.
//
// Two stores so the list never loads the files: `meta` (what a row shows, with a small picture) and `files` (the bytes).
// Kept: the newest MAX_ITEMS, and no more than MAX_BYTES together; the oldest go first, never the one just opened.
// Everything is best effort and reports what happened: a full device or a private window means no copy, and the
// caller says so.

const DB = "pocketscore.recents";
const META = "meta";
const FILES = "files";

export const MAX_ITEMS = 12;
export const MAX_BYTES = 50 * 1024 * 1024;

export interface RecentMeta {
    key: string;
    /** the file name it was opened under (used to open it again) */
    name: string;
    /** the score's title as shown at the top */
    title: string;
    kind: "score" | "pdf";
    openedAt: number;
    size: number;
    /** a small picture of the first page, when the file carries one */
    thumb: { data: ArrayBuffer; type: string } | null;
}

export type AddResult = "ok" | "too-big" | "failed";

function open(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
        try {
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => {
                req.result.createObjectStore(META);
                req.result.createObjectStore(FILES);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        } catch (err) {
            resolve(null);
        }
    });
}

/** One transaction over both stores. `ok` is false when the browser refused (full device, private window). */
async function run<T>(mode: IDBTransactionMode, fn: (meta: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T> | void): Promise<{ ok: boolean; value: T | undefined }> {
    const db = await open();
    if (!db) {
        return { ok: false, value: undefined };
    }
    return new Promise((resolve) => {
        try {
            const tx = db.transaction([META, FILES], mode);
            const req = fn(tx.objectStore(META), tx.objectStore(FILES));
            tx.oncomplete = () => { db.close(); resolve({ ok: true, value: req ? req.result : undefined }); };
            tx.onerror = tx.onabort = () => { db.close(); resolve({ ok: false, value: undefined }); };
        } catch (err) {
            db.close();
            resolve({ ok: false, value: undefined });
        }
    });
}

export const recents = {
    available: () => typeof indexedDB !== "undefined",

    /** Newest first. */
    async list(): Promise<RecentMeta[]> {
        const r = await run<RecentMeta[]>("readonly", (m) => m.getAll());
        return (r.value ?? []).sort((a, b) => b.openedAt - a.openedAt);
    },

    async has(key: string): Promise<boolean> {
        const r = await run<RecentMeta>("readonly", (m) => m.get(key));
        return !!r.value;
    },

    /** Opened again: it moves to the top. */
    async touch(key: string): Promise<boolean> {
        const db = await open();
        if (!db) {
            return false;
        }
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(META, "readwrite");
                const store = tx.objectStore(META);
                const get = store.get(key);
                get.onsuccess = () => {
                    if (get.result) {
                        store.put({ ...get.result, openedAt: Date.now() }, key);
                    }
                };
                tx.oncomplete = () => { db.close(); resolve(true); };
                tx.onerror = tx.onabort = () => { db.close(); resolve(false); };
            } catch (err) {
                db.close();
                resolve(false);
            }
        });
    },

    /** Keeps a copy, then lets the oldest go if there are too many or too much. */
    async add(meta: RecentMeta, data: ArrayBuffer): Promise<AddResult> {
        if (data.byteLength > MAX_BYTES) {
            return "too-big";
        }
        const put = await run("readwrite", (m, f) => {
            m.put(meta, meta.key);
            f.put(data, meta.key);
        });
        if (!put.ok) {
            return "failed"; // the transaction was undone: what was kept before is as it was
        }
        await recents.trim(meta.key);
        return "ok";
    },

    /** Drops the oldest until at most MAX_ITEMS and MAX_BYTES; `keep` (the one just opened) always stays. */
    async trim(keep: string): Promise<void> {
        const all = await recents.list();
        let bytes = 0;
        const drop: string[] = [];
        all.forEach((r, i) => {
            bytes += r.size;
            if (r.key !== keep && (i >= MAX_ITEMS || bytes > MAX_BYTES)) {
                drop.push(r.key);
                bytes -= r.size;
            }
        });
        if (drop.length) {
            await run("readwrite", (m, f) => {
                for (const k of drop) {
                    m.delete(k);
                    f.delete(k);
                }
            });
        }
    },

    async getData(key: string): Promise<ArrayBuffer | null> {
        const r = await run<ArrayBuffer>("readonly", (_m, f) => f.get(key));
        return r.value ?? null;
    },

    async remove(key: string): Promise<boolean> {
        return (await run("readwrite", (m, f) => { m.delete(key); f.delete(key); })).ok;
    },

    async clear(): Promise<boolean> {
        return (await run("readwrite", (m, f) => { m.clear(); f.clear(); })).ok;
    },

    async usage(): Promise<{ count: number; bytes: number }> {
        const all = await recents.list();
        return { count: all.length, bytes: all.reduce((n, r) => n + r.size, 0) };
    },
};

// ---------------------------------------------------------------- the small picture

/** One file of a zip (a .mscz is one) whose name matches, or null. Reads the central directory, then the entry. */
async function zipEntry(data: ArrayBuffer, wanted: RegExp, maxBytes: number): Promise<Uint8Array | null> {
    const v = new DataView(data);
    const u8 = new Uint8Array(data);
    let eocd = -1;
    for (let i = data.byteLength - 22; i >= Math.max(0, data.byteLength - 22 - 65535); i--) {
        if (v.getUint32(i, true) === 0x06054b50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) {
        return null;
    }
    const count = v.getUint16(eocd + 10, true);
    let p = v.getUint32(eocd + 16, true);
    for (let n = 0; n < count && p + 46 <= data.byteLength; n++) {
        if (v.getUint32(p, true) !== 0x02014b50) {
            break;
        }
        const method = v.getUint16(p + 10, true);
        const csize = v.getUint32(p + 20, true);
        const usize = v.getUint32(p + 24, true);
        const nameLen = v.getUint16(p + 28, true);
        const extraLen = v.getUint16(p + 30, true);
        const commentLen = v.getUint16(p + 32, true);
        const local = v.getUint32(p + 42, true);
        const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
        if (wanted.test(name)) {
            if (usize > maxBytes || local + 30 > data.byteLength) {
                return null;
            }
            const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
            const raw = u8.subarray(start, start + csize);
            if (method === 0) {
                return raw.slice();
            }
            if (method === 8 && typeof DecompressionStream !== "undefined") {
                const stream = new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
                return new Uint8Array(await new Response(stream).arrayBuffer());
            }
            return null;
        }
        p += 46 + nameLen + extraLen + commentLen;
    }
    return null;
}

/** The picture MuseScore saves inside a .mscz (Thumbnails/thumbnail.png), made small; null when there is none. */
export async function thumbnailOf(data: ArrayBuffer): Promise<RecentMeta["thumb"]> {
    try {
        const png = await zipEntry(data, /^Thumbnails\/thumbnail\.png$/i, 4 * 1024 * 1024);
        if (!png) {
            return null;
        }
        const bmp = await createImageBitmap(new Blob([png.slice()], { type: "image/png" }));
        const w = Math.min(160, bmp.width);
        const h = Math.max(1, Math.round(bmp.height * (w / bmp.width)));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            return null;
        }
        ctx.fillStyle = "#fff"; // the picture may be transparent: it sits on a white page
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close();
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.8));
        const out = blob && blob.size ? blob : await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
        return out ? { data: await out.arrayBuffer(), type: out.type } : null;
    } catch (err) {
        return null;
    }
}
