// "What's new": what an update added, shown once after it, in plain words: what it is and how to use it.
// The same entries, with the handy things that were always there, are the "Good to know" list in Settings.
//
// HOW TO ADD TO IT: every release that gives readers something new to use adds an entry to the top of
// FEATURES, with `since` set to that release's version (app/package.json). Nothing else is needed: a reader
// who updates sees the entries newer than the version they last saw. (An entry with `since: "1.0.0"` is a tip
// about something that was always there: it is only in Settings.)
//
// Who sees the pop-up:
//  - someone new to PocketScore: nothing (the tour is for them), and they are marked as up to date;
//  - a reader from before this existed: what was added since 1.0.38, once;
//  - after that, only entries newer than the version they last saw.
// "Last seen" is kept on this device. Never shown in the website's preview.

import * as firstTime from "./firsttime";

export interface Feature {
    /** The version that added it; "1.0.0" for what was there from the start. */
    since: string;
    title: string;
    /** What it is and how to use it, in a sentence or two, no jargon. */
    how: string;
    /** Only for the pop-up, not the Settings list (e.g. the pointer to that list). */
    popupOnly?: boolean;
}

/** Newest first. */
export const FEATURES: Feature[] = [
    {
        since: "1.0.39",
        title: "Read and write on PDFs",
        how: "Tap Open score and choose a PDF. It opens like a score but has no sound. Use the arrow buttons at the bottom to change page, and tap the pencil at the top to write on it. Your writing stays on this device and the PDF itself is never changed.",
    },
    {
        since: "1.0.39",
        title: "Tips, any time",
        how: "To read how to use PocketScore's features again, tap the gear at the top (Settings), then Good to know, under Help.",
        popupOnly: true,
    },
    {
        since: "1.0.0",
        title: "Practise slowly",
        how: "Tap the dial button next to Mixer to play slower or faster, or type an exact tempo.",
    },
    {
        since: "1.0.0",
        title: "Repeat a passage",
        how: "Tap the arrows button next to Mixer. Tap Set loop marker left, then tap the passage's first note. Tap Set loop marker right, then tap its last note. Loop playback repeats it.",
    },
    {
        since: "1.0.0",
        title: "Hear just your part",
        how: "Tap Mixer. M silences a part, S plays only that part, and the sliders change how loud each one is. Tap the sound under a part's name to change its instrument.",
    },
    {
        since: "1.0.0",
        title: "Write on the score",
        how: "Tap the pencil at the top for a pen, a highlighter or text (double-tap the score to add a text box). Tap Save to keep your writing. It stays on this device and is not added to the file, so people you share the score with won't see it.",
    },
    {
        since: "1.0.0",
        title: "Read one or two pages at a time",
        how: "Open the menu at the top right and choose Page by page, or Two pages with your device on its side. Swipe left or right to turn the page.",
    },
    {
        since: "1.0.0",
        title: "Read with nothing in the way",
        how: "Tap the corners icon at the top (Focus) to hide the buttons. Tap off the music to bring them back.",
    },
    {
        since: "1.0.0",
        title: "Go to any bar",
        how: "Tap the bar number under the position slider, type the bar you want and press Go. If the score has sections, pick one from the menu beside it.",
    },
    {
        since: "1.0.0",
        title: "Move through a long score fast",
        how: "Start scrolling, then drag the handle that appears at the edge of the screen. It shows which page you are at.",
    },
    {
        since: "1.0.0",
        title: "Start from any note",
        how: "Tap a note to start playing from it. While the music is stopped, tapping a note also lets you hear that note.",
    },
    {
        since: "1.0.0",
        title: "Keep listening on the go",
        how: "In Settings (the gear), turn on Keep playing when I leave PocketScore. The music then carries on when you switch apps or lock the screen.",
    },
    {
        since: "1.0.0",
        title: "Earbuds a little late?",
        how: "Over Bluetooth the sound can arrive after the picture. In Settings, change Sound delay until the line on the score matches what you hear.",
    },
    {
        since: "1.0.0",
        title: "Open a score from another app (Android)",
        how: "In your Files app, tap the three dots beside a score, then Share, then PocketScore.",
    },
    {
        since: "1.0.0",
        title: "Use it without internet",
        how: "Install PocketScore from your browser (Install on Android, or Add to Home Screen on iPhone and iPad). It then opens like an app, works offline and updates itself when you are online.",
    },
    {
        since: "1.0.0",
        title: "Make it your own",
        how: "The gear (Settings) lets you choose the view scores open in, start the metronome on, make the page follow the music or not, and more.",
    },
];

const KEY = "pocketscore.whatsnew";
/** The last version before the pop-up existed: a reader with no record is told what came after it. */
const BEFORE_POPUP = "1.0.38";
/** -1, 0 or 1, comparing dotted version numbers. */
export function compareVersions(a: string, b: string): number {
    const x = a.split(".").map((n) => parseInt(n, 10) || 0);
    const y = b.split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = (x[i] ?? 0) - (y[i] ?? 0);
        if (d) {
            return d < 0 ? -1 : 1;
        }
    }
    return 0;
}

function read(): string | null | undefined {
    try {
        return localStorage.getItem(KEY);
    } catch (err) {
        return undefined; // storage blocked
    }
}

function write(version: string): boolean {
    try {
        localStorage.setItem(KEY, version);
        return localStorage.getItem(KEY) === version;
    } catch (err) {
        return false;
    }
}

export interface Group {
    heading: string;
    items: Feature[];
}

/** Entries as groups: each version's new things, then what was there from the start. */
export function grouped(features: Feature[], current: string): Group[] {
    const groups: Group[] = [];
    const versions = [...new Set(features.map((f) => f.since))].sort((a, b) => compareVersions(b, a));
    for (const v of versions) {
        const items = features.filter((f) => f.since === v);
        groups.push({
            heading: v === current ? "New in this version" : `New in ${v}`,
            items,
        });
    }
    return groups;
}

/**
 * What to tell this reader now, or null for nothing. Does not mark anything as seen: call `markSeen` once
 * the reader has had the chance to read it.
 */
export function pending(current: string, embedded: boolean, features: Feature[] = FEATURES): Group[] | null {
    if (embedded) {
        return null;
    }
    let last = read();
    if (last === undefined) {
        return null; // nowhere to remember it: better silent than shown on every visit
    }
    if (last === null) {
        if (firstTime.isNewcomer()) {
            write(current); // the tour is for them; they start up to date
            return null;
        }
        last = BEFORE_POPUP; // from before the pop-up: what came after that version
    }
    if (compareVersions(last, current) >= 0) {
        return null;
    }
    const fresh = features.filter((f) => compareVersions(f.since, last) > 0 && f.since !== "1.0.0");
    if (!fresh.length) {
        write(current); // an update with nothing to announce
        return null;
    }
    return grouped(fresh, current);
}

export function markSeen(current: string) {
    write(current);
}

/** Every tip, for Settings' Good to know: one list, no headings. */
export function goodToKnow(): Group[] {
    return [{ heading: "", items: FEATURES.filter((f) => !f.popupOnly) }];
}

/** Fills the dialog and opens it; resolves when it is closed. */
export function show(dialog: HTMLDialogElement, groups: Group[], title = "What's new in PocketScore"): Promise<void> {
    dialog.querySelector("h2")!.textContent = title;
    const body = dialog.querySelector<HTMLElement>(".news-body")!;
    body.replaceChildren();
    for (const g of groups) {
        const h = document.createElement("h3");
        h.textContent = g.heading;
        h.hidden = !g.heading;
        const list = document.createElement("ul");
        for (const f of g.items) {
            const li = document.createElement("li");
            const t = document.createElement("strong");
            t.textContent = f.title;
            const p = document.createElement("span");
            p.textContent = f.how;
            li.append(t, p);
            list.append(li);
        }
        body.append(h, list);
    }
    body.scrollTop = 0;
    return new Promise((resolve) => {
        dialog.onclose = () => resolve();
        dialog.showModal();
    });
}
