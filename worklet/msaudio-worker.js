// Web Worker hosting MuseScore's audio engine (msaudio.wasm).
//
// It renders ahead in blocks of BLOCK frames (as desktop MuseScore does) and
// sends them to the AudioWorklet, which only plays from its queue. Rendering
// off the audio thread with a little headroom keeps playback smooth on devices
// where the engine cannot always finish a 128-frame slice in time.
// Follows the "audio worker" mode of upstream MuseScore's web build
// (src/web/appjs/distr/audioworker.js, GPL-3.0-only).
//
// Messages from the page:
//   {type:"init", soundFont, soundFontPath, rpcPort, outPort, sampleRate, playTarget}
//                            playTarget: the queue this device needed last time (frames)
//   {type:"playing", on}     while stopped only a little audio is queued, so
//                            a tapped note sounds at once
// To the page: {type:"underrun", count} for each gap while playing, and
// {type:"stats", load, loadUnder, slowestMs, target} every few seconds while
// music plays: load = share of the time spent rendering (0.05 = 5%), or null
// with loadUnder set when this device's timer is too coarse to measure it.
// On outPort (from/to the worklet):
//   -> {type:"audio", data: Float32Array (interleaved stereo), gen}
//   <- {type:"consumed", frames} | {type:"underrun", heard} | {type:"flush", gen}

import createMsAudio from "../engine/msaudio.mjs";

const BLOCK = 1024;
const MAX_TARGET = 48 * BLOCK; // ~1 s

let mod = null;
let out = null;
let bufPtr = 0;
let inFlight = 0; // frames sent to the worklet and not yet played
// Audio queued ahead while playing (~510 ms). Deep enough to ride out a busy
// moment on a phone; seek, pause and stop flush it, so it adds no delay there.
// The same on every device: it was shorter (16 blocks) unless the browser said
// "Android", and an Android tablet asking for desktop sites doesn't say so.
// A device that needed more keeps what it learned (the page hands it back in
// "init"), so the gaps that taught it are not heard again on every visit.
const START_TARGET = 24 * BLOCK;
let playTarget = START_TARGET;
// While stopped (~85 ms); grows if the device takes audio in bigger bursts
let idleTarget = 4 * BLOCK;
const MAX_IDLE_TARGET = 12 * BLOCK;
let underruns = 0;
let idleGaps = 0; // dry spells while stopped, not yet told to the page
let lastIdleReport = 0;
let playing = false;
let gen = 0; // flush generation: audio rendered before a flush is dropped
let pumping = false;
// Stopped and silent: stop streaming silence. A phone (Pixel, speaker, 12 Dec 2026) ran dry 13 times a second on the
// stopped stream, and a tapped note that landed on it was chopped until Play. After SILENT_BLOCKS blocks of nothing (about
// 1.4 s) the worker stops rendering while stopped; anything the score engine sends (a tapped note) wakes it for a
// fresh run, which the player starts cleanly from an empty queue, as it does at Play.
const SILENT_BLOCKS = 64;
const WAKE_BLOCKS = 12; // a wake renders this many blocks (about 250 ms) unless there is sound
let silentBlocks = 0;
let idleAsleep = false;

// render speed, reported to the page for the playback check
// Measured only while music plays (rendering silence while stopped is nearly
// free and would read as thousands of times faster), over a few seconds.
let renderMs = 0;
let renderedFrames = 0;
let slowestMs = 0;
let lastStats = 0;
const STATS_MS = 3000;
// Browsers coarsen performance.now() (Safari in workers: whole milliseconds),
// so a block that renders in well under 1 ms can read as 0 ms
const timerStep = (() => {
    let step = Infinity;
    for (let i = 0; i < 5; i++) {
        const a = performance.now();
        let b = a;
        while (b === a) {
            b = performance.now();
        }
        step = Math.min(step, b - a);
    }
    return step;
})();

function connectRpc(rpc) {
    // 5.0 builds: _mss_rpc_receive / rpcSend; 4.7 builds: upstream's embind pair
    // main_worker_rpcListen / main_worker_rpcSend (a view into wasm memory, so copy it)
    if (mod._mss_rpc_receive) {
        mod.rpcSend = (bytes) => rpc.postMessage(bytes, [bytes.buffer]);
        rpc.onmessage = (e) => {
            const bytes = e.data;
            const ptr = mod._malloc(bytes.length);
            mod.HEAPU8.set(bytes, ptr);
            mod._mss_rpc_receive(ptr, bytes.length);
            mod._free(ptr);
            pump(true);
        };
    } else {
        mod.main_worker_rpcSend = (view) => {
            const bytes = new Uint8Array(view);
            rpc.postMessage(bytes, [bytes.buffer]);
        };
        rpc.onmessage = (e) => {
            mod.main_worker_rpcListen(e.data);
            pump(true);
        };
    }
}

function renderBlock() {
    const t0 = performance.now();
    mod._msaudio_process(bufPtr, BLOCK);
    const ms = performance.now() - t0;
    if (playing) {
        renderMs += ms;
        renderedFrames += BLOCK;
        slowestMs = Math.max(slowestMs, ms);
    }
    // copy out of wasm memory; the copy is transferred to the worklet
    const data = new Float32Array(mod.HEAPF32.buffer, bufPtr, BLOCK * 2).slice();
    if (playing) {
        silentBlocks = 0;
        idleAsleep = false;
    } else {
        let loud = false;
        for (let i = 0; i < data.length; i++) {
            if (data[i] > 1e-6 || data[i] < -1e-6) {
                loud = true;
                break;
            }
        }
        silentBlocks = loud ? 0 : silentBlocks + 1;
        if (silentBlocks >= SILENT_BLOCKS) {
            idleAsleep = true;
        }
    }
    out.postMessage({ type: "audio", data, gen, playing, target: playTarget }, [data.buffer]);
    inFlight += BLOCK;
}

function reportStats() {
    const now = performance.now();
    if (now - lastStats < STATS_MS || !renderedFrames) {
        return;
    }
    lastStats = now;
    const audioMs = renderedFrames / sampleRate * 1000;
    // Too few timer steps to trust: give an upper bound instead (each block's
    // reading can be short by up to one timer step)
    const measurable = renderMs >= 20 * timerStep;
    const blocks = renderedFrames / BLOCK;
    self.postMessage({
        type: "stats",
        load: measurable ? renderMs / audioMs : null,
        loadUnder: measurable ? null : (renderMs + blocks * timerStep) / audioMs,
        slowestMs,
        timerStep,
        target: playTarget,
    });
    renderMs = 0;
    renderedFrames = 0;
    slowestMs = 0;
}

// Keep the target amount of audio queued ahead of the speaker.
function pump(wake = false) {
    if (!mod || pumping) {
        return;
    }
    if (wake && !playing && idleAsleep) {
        idleAsleep = false;
        silentBlocks = SILENT_BLOCKS - WAKE_BLOCKS;
    }
    if (!playing && idleAsleep) {
        return; // stopped and silent: nothing to render until the score engine sends something
    }
    pumping = true;
    try {
        const target = playing ? playTarget : idleTarget;
        while (inFlight < target) {
            renderBlock();
        }
    } finally {
        pumping = false;
    }
    reportStats();
}

let sampleRate = 48000;

self.onmessage = async (e) => {
    const msg = e.data;
    if (msg.type === "testStall") { // tests: freeze the engine, as a busy phone might
        const until = performance.now() + msg.ms;
        while (performance.now() < until) {
            // busy
        }
        return;
    }
    if (msg.type === "playing") {
        playing = msg.on;
        pump(true);
        return;
    }
    if (msg.type !== "init") {
        return;
    }
    sampleRate = msg.sampleRate || sampleRate;
    if (msg.playTarget > 0) {
        playTarget = Math.min(MAX_TARGET, Math.max(START_TARGET, Math.round(msg.playTarget / BLOCK) * BLOCK));
    }
    try {
        mod = await createMsAudio({
            print: (s) => self.postMessage({ type: "log", text: s }),
            printErr: (s) => self.postMessage({ type: "log", text: s }),
        });

        const dir = msg.soundFontPath.slice(0, msg.soundFontPath.lastIndexOf("/"));
        try {
            mod.FS.mkdir(dir);
        } catch (err) {
            // exists
        }
        mod.FS.writeFile(msg.soundFontPath, new Uint8Array(msg.soundFont));

        connectRpc(msg.rpcPort);

        out = msg.outPort;
        out.onmessage = (ev) => {
            const m = ev.data;
            if (m.type === "consumed") {
                inFlight = Math.max(0, inFlight - m.frames);
            } else if (m.type === "underrun") {
                // the device fell behind: keep more audio queued from now on
                if (playing && m.heard === false) {
                    // silence ran out (before the first note, in a rest): not a stutter
                } else if (playing) {
                    underruns++;
                    // self-correcting: each gap keeps ~170 ms more ready, up to ~1 s
                    playTarget = Math.min(MAX_TARGET, playTarget + 8 * BLOCK);
                    self.postMessage({ type: "underrun", count: underruns, target: playTarget });
                    self.postMessage({ type: "log", text: `audio underrun; queue now ${playTarget} frames` });
                } else if (!idleAsleep) {
                    idleTarget = Math.min(MAX_IDLE_TARGET, idleTarget + BLOCK);
                    // for the playback report (a tapped note that stutters): told at most once a second
                    idleGaps++;
                    const nowMs = performance.now();
                    if (nowMs - lastIdleReport > 1000) {
                        lastIdleReport = nowMs;
                        self.postMessage({ type: "idleGap", count: idleGaps, target: idleTarget });
                        idleGaps = 0;
                    }
                }
            } else if (m.type === "flush") {
                inFlight = 0; // the worklet dropped its queue
                gen = m.gen;
            }
            pump();
        };

        bufPtr = mod._malloc(BLOCK * 2 * 4);
        mod._msaudio_init(); // announces EngineRunning to the score engine
        pump();
        self.postMessage({ type: "ready", block: BLOCK });
    } catch (err) {
        self.postMessage({ type: "error", text: String(err && err.stack || err) });
    }
};
