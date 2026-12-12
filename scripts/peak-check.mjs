// How loud is a score through the engine, and does it go over full scale (clip)? Renders the whole score
// offline with its saved mixer settings (as desktop's audio export does), in float, and reports the peak,
// the samples over 0 dBFS, the loudest stretches, and each part's own peak.
//
// Usage: node scripts/peak-check.mjs <score.mscz> [--solo] [--wav out.wav] [--reverb]
//   --solo    also renders each part alone (slower) to see which parts reach the top
//   --wav     keep the render (32-bit float WAV, peaks above full scale kept)
// Compare with desktop MuseScore: "MuseScore4.exe -o out.wav score.mscz", then
//   node scripts/peak-check.mjs --wav-stats out.wav    (the same figures for any float/16-bit WAV)

import fs from "node:fs";
import path from "node:path";

import { createNodeEngine, writeWav } from "./lib/node-engine.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : "-inf");

function stats(pcm, sr, label) {
    let peak = 0, sumSq = 0, over = 0, near = 0, peakAt = 0;
    const secs = Math.ceil(pcm.length / 2 / sr);
    const perSec = new Float32Array(secs);
    const overSecs = new Set();
    for (let i = 0; i < pcm.length; i++) {
        const a = Math.abs(pcm[i]);
        sumSq += a * a;
        const s = Math.floor(i / 2 / sr);
        if (a > perSec[s]) perSec[s] = a;
        if (a > peak) { peak = a; peakAt = i / 2 / sr; }
        if (a > 1) { over++; overSecs.add(s); }
        else if (a > 0.98) near++;
    }
    const rms = Math.sqrt(sumSq / pcm.length);
    console.log(`${label}`);
    console.log(`  peak            ${peak.toFixed(3)}  (${f1(db(peak))} dBFS) at ${peakAt.toFixed(1)} s`);
    console.log(`  average (RMS)   ${f1(db(rms))} dBFS`);
    console.log(`  samples over 1.0: ${over}  (${(100 * over / pcm.length).toFixed(4)} %)   between 0.98 and 1.0: ${near}`);
    console.log(`  seconds with samples over 1.0: ${overSecs.size} of ${secs}`);
    const loud = [...perSec].map((v, s) => [s, v]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, v]) => `${s}s ${v.toFixed(2)}`);
    console.log(`  loudest seconds: ${loud.join(", ")}`);
    return { peak, rms, over, overSecs: overSecs.size };
}

// --wav-stats: just read a WAV (16-bit PCM or 32-bit float) and report
if (flag("--wav-stats")) {
    const file = val("--wav-stats");
    const buf = fs.readFileSync(file);
    const fmt = buf.readUInt16LE(20), ch = buf.readUInt16LE(22), sr = buf.readUInt32LE(24), bits = buf.readUInt16LE(34);
    let o = 12, dataAt = 0, dataLen = 0;
    while (o + 8 <= buf.length) {
        const id = buf.toString("ascii", o, o + 4), len = buf.readUInt32LE(o + 4);
        if (id === "data") { dataAt = o + 8; dataLen = Math.min(len, buf.length - dataAt); break; }
        o += 8 + len;
    }
    const n = dataLen / (bits / 8);
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = fmt === 3 ? buf.readFloatLE(dataAt + i * 4) : buf.readInt16LE(dataAt + i * 2) / 32768;
    const pcm = ch === 2 ? raw : Float32Array.from({ length: n * 2 }, (_, i) => raw[i >> 1]);
    stats(pcm, sr, `${path.basename(file)}  (${bits}-bit ${fmt === 3 ? "float" : "PCM"}, ${ch} ch, ${sr} Hz)`);
    process.exit(0);
}

const scoreFile = args.find((a) => /\.(mscz|mscx)$/i.test(a));
if (!scoreFile) {
    console.log("Usage: node scripts/peak-check.mjs <score.mscz> [--solo] [--wav out.wav]");
    process.exit(1);
}
const SR = Number(process.env.RATE || 44100);
const engine = await createNodeEngine({ sampleRate: SR });
let info = engine.load(path.resolve(scoreFile));
console.log(`${info.title || path.basename(scoreFile)}: ${info.duration.toFixed(1)} s, ${info.tracks.filter((t) => !t.metronome).length} parts`);
for (const t of info.tracks.filter((t) => !t.metronome)) {
    console.log(`  part "${t.title}"  volume ${t.volume ?? "?"}  pan ${t.pan ?? "?"}${t.mute ? "  (muted in the score)" : ""}${t.solo ? "  (solo in the score)" : ""}`);
}
const t0 = Date.now();
const pcm = engine.render(info.duration + 2);
console.log(`rendered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const all = stats(pcm, SR, "\nWhole score, as saved");
if (val("--wav")) {
    writeWav(val("--wav"), pcm, SR);
}

if (flag("--solo")) {
    console.log("\nEach part alone:");
    const parts = info.tracks.filter((t) => !t.metronome);
    for (const keep of parts) {
        for (const t of parts) {
            engine.call("mss_set_track_mute", t.key, t === keep ? 0 : 1);
            engine.call("mss_set_track_solo", t.key, 0);
        }
        const p = engine.render(info.duration + 2);
        let peak = 0;
        for (let i = 0; i < p.length; i++) peak = Math.max(peak, Math.abs(p[i]));
        console.log(`  ${keep.title.padEnd(28)} peak ${peak.toFixed(3)} (${f1(db(peak))} dBFS)`);
    }
}
