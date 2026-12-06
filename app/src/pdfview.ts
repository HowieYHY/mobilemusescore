// Reading PDF files (pdf.js, loaded only when a PDF is opened, so a reader who only plays scores never
// downloads it). A PDF is shown through the same pages, zoom, page-turn views and notes as a score;
// this file only knows how to open one and draw a piece of a page.
//
// Everything pdf.js needs is the app's own: its worker, and the fonts, character maps and decoders it
// fetches while reading (public/pdfjs, copied by scripts/copy-pdfjs.mjs), so a PDF opens offline too.

import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

let library: Promise<typeof import("pdfjs-dist/legacy/build/pdf.mjs")> | null = null;
function pdfjs() {
    // the "legacy" build runs on the older Safari that some iPads still have
    return (library ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
        m.GlobalWorkerOptions.workerSrc = workerUrl;
        return m;
    }));
}

const dataUrl = (dir: string) => new URL(`./pdfjs/${dir}/`, document.baseURI).href;

/** A PDF that can't be shown, in words for the reader. */
export class PdfError extends Error {}

export interface PdfDrawing {
    done: Promise<boolean>; // false when it was cancelled
    cancel(): void;
}

export class PdfFile {
    /** Each page's size in points (1/72 inch), as it is shown (rotation applied). */
    pages: { w: number; h: number }[] = [];
    title = "";
    private proxies = new Map<number, Promise<PDFPageProxy>>();

    private constructor(private doc: PDFDocumentProxy, private loading: { destroy(): Promise<void> }) {}

    /** `data` is copied: pdf.js takes the bytes it is given. */
    static async open(data: ArrayBuffer): Promise<PdfFile> {
        const lib = await pdfjs();
        const task = lib.getDocument({
            data: new Uint8Array(data.slice(0)),
            cMapUrl: dataUrl("cmaps"),
            cMapPacked: true,
            standardFontDataUrl: dataUrl("standard_fonts"),
            wasmUrl: dataUrl("wasm"),
        });
        let doc: PDFDocumentProxy;
        try {
            doc = await task.promise;
        } catch (err) {
            void task.destroy();
            const name = (err as Error)?.name;
            if (name === "PasswordException") {
                throw new PdfError("This PDF needs a password, and PocketScore can't open those yet.");
            }
            if (name === "InvalidPDFException" || name === "FormatError") {
                throw new PdfError("This file is not a PDF that PocketScore can read.");
            }
            throw new PdfError((err as Error)?.message || "Could not open this PDF.");
        }
        const file = new PdfFile(doc, task);
        try {
            const sizes = await Promise.all(Array.from({ length: doc.numPages }, async (_, i) => {
                const v = (await file.page(i)).getViewport({ scale: 1 });
                return { w: v.width, h: v.height };
            }));
            file.pages = sizes;
            const meta = await doc.getMetadata().catch(() => null);
            file.title = String((meta?.info as { Title?: string } | undefined)?.Title ?? "").trim();
        } catch (err) {
            file.destroy();
            throw new PdfError((err as Error)?.message || "Could not read the pages of this PDF.");
        }
        if (!file.pages.length) {
            file.destroy();
            throw new PdfError("This PDF has no pages.");
        }
        return file;
    }

    private page(i: number): Promise<PDFPageProxy> {
        let p = this.proxies.get(i);
        if (!p) {
            p = this.doc.getPage(i + 1);
            this.proxies.set(i, p);
            p.catch(() => this.proxies.delete(i));
        }
        return p;
    }

    /**
     * Draws page `i` (0-based) into `canvas`: `scale` canvas pixels per point, the canvas showing the
     * part of the page whose top left corner is at (`x`, `y`) canvas pixels from the page's.
     */
    draw(i: number, canvas: HTMLCanvasElement, scale: number, x: number, y: number): PdfDrawing {
        let task: RenderTask | null = null;
        let cancelled = false;
        const done = (async () => {
            const page = await this.page(i);
            if (cancelled) {
                return false;
            }
            const ctx = canvas.getContext("2d");
            if (!ctx) {
                throw new PdfError("No room to draw the page.");
            }
            task = page.render({
                canvas,
                canvasContext: ctx,
                viewport: page.getViewport({ scale }),
                transform: [1, 0, 0, 1, -x, -y],
                background: "#ffffff",
            });
            try {
                await task.promise;
            } catch (err) {
                if ((err as Error)?.name === "RenderingCancelledException" || cancelled) {
                    return false;
                }
                throw err;
            }
            return !cancelled;
        })();
        return {
            done,
            cancel() {
                cancelled = true;
                task?.cancel();
            },
        };
    }

    destroy() {
        this.proxies.clear();
        void this.loading.destroy();
    }
}
