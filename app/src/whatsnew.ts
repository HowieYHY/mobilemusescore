// "What's new": what an update added, shown once after it, in plain words: what it is and how to use it.
// The same entries, with the handy things that were always there, are the "Good to know" list in Settings.
//
// VERSION NUMBERS (the owner, 12 Dec 2026): the second number is for major updates, new features such as the
// composer; every such update is listed here (kind "new"). The third number is for small and back-end
// updates: only those a reader can see or use (a polish of something they already use) are listed (kind
// "polish"); a back-end change, the usage counter, tests, docs and internal fixes get no entry at all.
//
// HOW TO ADD TO IT: every release that gives readers something to use or notice adds an entry to the top of
// FEATURES, with `since` set to that release's version (app/package.json), `kind` ("new" by default, or
// "polish"), and the release's date in RELEASED below. A reader who updates sees the entries newer than the
// version they last saw. (An entry with `since: "1.0.0"` is a tip about something that was always there: it
// is only in Settings.)
//
// Who sees the pop-up:
//  - someone new to PocketScore: nothing (the tour is for them), and they are marked as up to date;
//  - a reader from before this existed: what was added since 1.0.38, once;
//  - after that, only entries newer than the version they last saw, then "Earlier updates" at the bottom: the notes of
//    the updates before it (newest first, one fold-away block per version with its number and date, open to start with;
//    so each release needs its RELEASED date). Versions before 1.0.39 are in whatsnew-history.ts.
// "Last seen" is kept on this device. Never shown in the website's preview.

import * as firstTime from "./firsttime";
import { HISTORY, HISTORY_RELEASED } from "./whatsnew-history";

export interface Feature {
    /** The version that added it; "1.0.0" for what was there from the start. */
    since: string;
    title: string;
    /** What it is and how to use it, in a sentence or two, no jargon. */
    how: string;
    /** Only for the pop-up, not the Settings list (e.g. the pointer to that list). */
    popupOnly?: boolean;
    /** "new": a feature (a major update); "polish": a small improvement to something readers already use.
     *  The pop-up lists them under "New features" and "Quality of life". Default "new". */
    kind?: "new" | "polish";
}

/** When each version went out (ISO date), for the pop-up's "Version 1.1.0 · 12th December 2026". */
export const RELEASED: Record<string, string> = {
    ...HISTORY_RELEASED, // 1.0.3 to 1.0.38, written afterwards (whatsnew-history.ts)
    "1.0.39": "2026-12-07",
    "1.0.40": "2026-12-10",
    "1.1.0": "2026-12-12",
    "1.1.1": "2026-12-12",
    "1.1.2": "2026-12-12", // no notes of its own (nothing a reader sees), but the header of a pop-up for older readers shows it
    "1.1.3": "2026-12-12",
    "1.1.4": "2026-12-15", // no entry: a back-end update (checked downloads, a repair button), nothing new to announce
};

/** Newest first. */
export const FEATURES: Feature[] = [
    {
        since: "1.1.0",
        kind: "polish",
        title: "Soft limiter for very loud scores",
        how: "Some scores are saved so loud that the sound crackles or peaks on a speaker or earbuds. In Settings, turn on Soft limiter to hold back the loudest moments so they can't clip. Other music sounds the same, and it is off until you turn it on, and PocketScore suggests it when a score is that loud.",
    },
    {
        since: "1.1.3",
        kind: "polish",
        title: "Tapped notes after a pause sound cleanly",
        how: "Tapping a note on a score that has been stopped for a while no longer sometimes sounds chopped or delayed until you press Play.",
    },
    {
        since: "1.1.1",
        kind: "polish",
        title: "Earlier updates in What's new",
        how: "After an update, What's new now lists the notes of the updates before it at the bottom, so you can catch up on what changed.",
    },
    {
        since: "1.0.40",
        kind: "polish",
        title: "Tapped notes always sound",
        how: "A note you tap now always sounds when it moves the play position, and a page that stayed blank now redraws by itself.",
    },
    {
        since: "1.1.0",
        title: "Open a recent score again",
        how: "On Home, the Recent scores list shows the scores you opened before. Tap one to open it again without choosing the file. The menu at the top also lists your latest scores under Switch to, so you can change score without going Home. PocketScore keeps a copy of each one on this device, and the × takes it off the list. Settings can turn this off.",
    },
    {
        since: "1.1.0",
        title: "A menu to go between Home and your score",
        how: "Tap the menu button at the top. Home is the start page, where you open or start a score. Your score is kept just as you left it, so tap its name in the menu to go back to it. The music pauses when you go to Home.",
    },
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
    /** An earlier update's notes, shown under "Earlier updates" at the bottom (heading = that version's line). */
    earlier?: boolean;
}

/** Entries as groups, as the pop-up shows them: new features first, then quality of life; the newest
 *  version's entries first within each. */
export function grouped(features: Feature[]): Group[] {
    const order = (a: Feature, b: Feature) => compareVersions(b.since, a.since);
    const groups: Group[] = [
        { heading: "New features", items: features.filter((f) => (f.kind ?? "new") === "new").sort(order) },
        { heading: "Quality of life", items: features.filter((f) => f.kind === "polish").sort(order) },
    ];
    return groups.filter((g) => g.items.length);
}

/** "Version 1.1.0 · 12th December 2026" (just the version when its date isn't known). */
export function releaseLine(version: string): string {
    const iso = RELEASED[version];
    if (!iso) {
        return `Version ${version}`;
    }
    const [y, m, d] = iso.split("-").map(Number);
    const th = d % 100 >= 11 && d % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[d % 10] ?? "th";
    const month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1];
    return `Version ${version} · ${d}${th} ${month} ${y}`;
}

/** The notes of the updates before the ones just announced (the reader's last-seen version and older), newest
 *  first, one group per version. Only what a reader can use: there are no back-end entries, and the tips that were
 *  always there (1.0.0) are not an update. */
export function earlierUpdates(features: Feature[], upTo: string): Group[] {
    const byVersion = new Map<string, Feature[]>();
    for (const f of [...features, ...HISTORY]) {
        if (f.since !== "1.0.0" && !f.popupOnly && compareVersions(f.since, upTo) <= 0) {
            byVersion.set(f.since, [...(byVersion.get(f.since) ?? []), f]);
        }
    }
    return [...byVersion.keys()].sort((a, b) => compareVersions(b, a)).map((v) => ({ heading: releaseLine(v), items: byVersion.get(v)!, earlier: true }));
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
    return [...grouped(fresh), ...earlierUpdates(features, last)];
}

export function markSeen(current: string) {
    write(current);
}

/** Every tip, for Settings' Good to know: one list, no headings. */
export function goodToKnow(): Group[] {
    return [{ heading: "", items: FEATURES.filter((f) => !f.popupOnly) }];
}

const SPARKLE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';

function fill(list: HTMLElement, items: Feature[]) {
    for (const f of items) {
        const li = document.createElement("li");
        const icon = document.createElement("span");
        icon.className = "news-ico";
        icon.innerHTML = SPARKLE; // a fixed picture, no text from anywhere else
        const text = document.createElement("div");
        const t = document.createElement("strong");
        t.textContent = f.title;
        if (!/[.?!]$/.test(f.title)) {
            t.dataset.stop = ""; // a full stop after the title, drawn by the style
        }
        const p = document.createElement("span");
        p.textContent = f.how;
        text.append(t, " ", p);
        li.append(icon, text);
        list.append(li);
    }
}

/** Fills the dialog and opens it; resolves when it is closed. The layout follows the NTUModGod site's
 *  "What's New": a header (icon, title, version and date, close), a label for each kind, a rounded card for
 *  each entry (bold title, then what it is), and a full-width button. */
export function show(dialog: HTMLDialogElement, groups: Group[], title = "What's new", subtitle = ""): Promise<void> {
    dialog.querySelector("h2")!.textContent = title;
    const sub = dialog.querySelector<HTMLElement>(".news-sub")!;
    sub.textContent = subtitle;
    sub.hidden = !subtitle;
    const body = dialog.querySelector<HTMLElement>(".news-body")!;
    body.replaceChildren();
    let earlierTold = false;
    for (const g of groups) {
        if (g.earlier && !earlierTold) {
            earlierTold = true;
            const rule = document.createElement("h2");
            rule.className = "news-earlier";
            rule.textContent = "Earlier updates";
            body.append(rule);
        }
        const h = document.createElement("h3");
        h.textContent = g.heading;
        h.hidden = !g.heading;
        const list = document.createElement("ul");
        if (g.earlier) {
            // one line per version (its number and date) that folds its notes away; open to start with
            const box = document.createElement("details");
            box.className = "news-ver";
            box.open = true;
            const sum = document.createElement("summary");
            sum.textContent = g.heading;
            box.append(sum, list);
            fill(list, g.items);
            body.append(box);
            continue;
        }
        fill(list, g.items);
        body.append(h, list);
    }
    body.scrollTop = 0;
    return new Promise((resolve) => {
        dialog.onclose = () => resolve();
        dialog.showModal();
    });
}
