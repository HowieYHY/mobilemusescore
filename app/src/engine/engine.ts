// Page-side controller: starts the score engine worker and the audio engine
// worklet, connects them with a MessageChannel (MuseScore's audio RPC), and
// exposes a small promise-based API to the UI.

import type { CursorInfo, EditResult, EditSelection, PracticeInfo, ScoreInfo, SoundList, TrackInfo, ViewMode, WorkerReply, WorkerRequest } from "./protocol";
import { ChunkPlayer } from "./chunkplayer";

type Listener = (data: any) => void;

// Requests without the id field; distributes over the union.
type Cmd = WorkerRequest extends infer R ? (R extends any ? Omit<R, "id"> : never) : never;

export const SOUND_FONT_PATH = "/sound/MS Basic.sf3";

/** Make-up gain the browser adds after the limiter's compressor; taken off again (measured: scripts/limiter-test.mjs). */
const LOUD_REPORTS = 8;
const LIMITER_MAKEUP = 0.912; // -0.8 dB

export class Engine {
    private worker: Worker;
    private nextId = 1;
    private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
    private listeners = new Map<string, Set<Listener>>();
    private ctx: AudioContext | null = null;
    private node: AudioWorkletNode | null = null;
    private player: ChunkPlayer | null = null; // the buffer-source player, when `?player=chunk` (see chunkplayer.ts)
    private out: GainNode | null = null; // between the worklet and the speaker: fades for leaving the app
    private rpcForAudio: MessagePort;
    private audioStarting: Promise<void> | null = null;
    private audioWorker: Worker | null = null;
    private lastLatency = -1;
    private clock = { t: 0, perf: 0, raw: 0, set: false };
    /** Gaps in the sound while playing (the device fell behind). */
    underruns = 0;
    /**
     * The loudest sample played in the last ~100 ms (0 = silence), for tests and diagnosis, and when
     * it came (performance.now()): with the audio thread stopped no report comes and the level is old.
     */
    level = 0;
    levelAt = 0;
    private playing = false;
    private silentSince = 0;
    private silenceNoted = false;
    /**
     * Playback self-check: recent problems (gaps in the sound, frames where the
     * page froze), newest last, for diagnosing a device (`app.engine.health`
     * in the console, e.g. over USB debugging). Not shown on screen.
     */
    health: { at: string; kind: string; detail: string }[] = [];

    note(kind: string, detail: string) {
        this.health.push({ at: new Date().toISOString().slice(11, 23), kind, detail });
        if (this.health.length > 100) {
            this.health.shift();
        }
        this.emit("health", { kind, detail }); // the playback log keeps it on the device
    }
    /** For the playback check: how the audio engine is keeping up. */
    // load: share of the time the audio engine spends rendering while music
    // plays (null until measured); loadUnder: an upper bound instead, on
    // devices whose timer is too coarse to measure it (iPad)
    stats = { load: null as number | null, loadUnder: null as number | null, slowestMs: 0, queuedSecs: 0, targetSecs: 0, idleSecs: 4 * 1024 / 48000 };
    /** Times the sound ran dry while stopped (a tapped note's queue), for the playback report. */
    idleGaps = 0;
    readonly base: string;

    private lastStatus = "";

    /** The playing queue this device needed before, in frames (0 = the usual one). Set before the audio starts. */
    startQueue = 0;

    constructor(base = import.meta.env.BASE_URL) {
        this.base = new URL(base, location.href).href;
        this.worker = new Worker(new URL("./core.worker.ts", import.meta.url), { type: "module" });
        this.worker.onmessage = (e: MessageEvent<WorkerReply>) => this.onWorkerMessage(e.data);
        this.worker.onerror = (e) => {
            // whatever was waiting for the worker will not get its answer: settle it, or a score would
            // stay "opening" and a page blank for good
            const waiting = [...this.pending.values()];
            this.pending.clear();
            for (const p of waiting) {
                p.reject(new Error("The score engine stopped (" + (e.message || "unknown error") + "). Reload PocketScore."));
            }
            this.emit("error", { message: e.message });
        };

        const channel = new MessageChannel();
        this.rpcForAudio = channel.port2;
        this.request({ cmd: "init", base: this.base, rpcPort: channel.port1 }, [channel.port1])
            .then(() => this.emit("engineReady", {}))
            .catch((err) => this.emit("error", { message: "Score engine failed to start: " + err.message }));
        this.on("status", (s) => {
            this.lastStatus = s.status;
            this.setPlaying(s.status === "playing");
        });
    }

    on(event: string, fn: Listener): () => void {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event)!.add(fn);
        return () => this.listeners.get(event)!.delete(fn);
    }

    private emit(event: string, data: any) {
        this.listeners.get(event)?.forEach((fn) => fn(data));
    }

    private onWorkerMessage(msg: WorkerReply) {
        if (msg.type === "reply") {
            const p = this.pending.get(msg.id);
            if (p) {
                this.pending.delete(msg.id);
                msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result);
            }
        } else if (msg.type === "event") {
            this.emit(msg.event, msg.data);
        } else if (msg.type === "log") {
            if (/ERROR|WARN/.test(msg.text)) {
                console.warn("[score engine]", msg.text);
            }
        }
    }

    private request<T = unknown>(cmd: Cmd, transfer: Transferable[] = []): Promise<T> {
        const id = this.nextId++;
        return new Promise<T>((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.worker.postMessage({ ...cmd, id }, transfer);
        });
    }

    // Can be called when a score opens, so the sounds load early: the audio
    // context then starts suspended (browsers only let sound out after a tap),
    // and calling this again from a tap resumes it.
    startAudio(): Promise<void> {
        if (this.audioStarting) {
            if (this.ctx && this.ctx.state !== "running") {
                void this.ctx.resume();
            }
            return this.audioStarting;
        }

        // iOS: play through the ringer/silent switch, like a music app
        const nav = navigator as any;
        if (nav.audioSession) {
            try {
                nav.audioSession.type = "playback";
            } catch (err) {
                // older Safari
            }
        }

        const ctx = new AudioContext({ latencyHint: "playback" });
        this.ctx = ctx;
        void ctx.resume();
        // "suspended" or (Safari) "interrupted" while playing means the device stopped the sound
        ctx.onstatechange = () => {
            this.note("audio", `${ctx.state}, page ${document.visibilityState}`);
            this.emit("audioState", ctx.state);
        };

        // Scheduled buffer sources, not the AudioWorklet (chunkplayer.ts), unless `?player=worklet`
        const chunkPlayer = new URLSearchParams(location.search).get("player") !== "worklet"; // the buffer player is the default on this branch (an installed app launches without a query)
        this.note("player", chunkPlayer ? "buffer sources (?player=chunk)" : "audio worklet");
        this.audioStarting = (async () => {
            this.emit("audioStatus", { text: "Loading MS Basic sound font…" });
            let sf: ArrayBuffer;
            try {
                [sf] = await Promise.all([
                    this.fetchSoundFont(),
                    chunkPlayer ? Promise.resolve() : ctx.audioWorklet.addModule(this.base + "worklet/msaudio-worklet.js"),
                ]);
            } catch (err: any) {
                // The download dropped (49 MB on mobile data) or the worklet didn't load. Nothing has
                // been handed to the workers yet, so start clean: the next Play, or the next score
                // opened, tries again. Kept before, the failed start made Play dead for the whole visit
                // (bug hunt, finding 3).
                console.warn("sounds could not be loaded:", err);
                if (this.ctx === ctx) {
                    this.ctx = null;
                }
                this.audioStarting = null;
                ctx.onstatechange = null;
                void ctx.close().catch(() => {});
                this.emit("audioStatus", { text: "" });
                throw Object.assign(new Error("Couldn't load the sounds. Check the connection and tap Play again."), { retry: true });
            }

            // MuseScore's audio engine renders ahead in its own worker; the
            // AudioWorklet only plays from the queue it is sent.
            this.out = ctx.createGain();
            this.routeOutput();
            let node: AudioWorkletNode | null = null;
            if (!chunkPlayer) {
                node = new AudioWorkletNode(ctx, "msaudio", { numberOfInputs: 0, outputChannelCount: [2] });
                this.node = node;
                node.connect(this.out);
                node.port.onmessage = (e) => {
                    if (e.data.type === "queued") {
                        this.onQueued(e.data.frames, e.data.peak);
                    }
                };
            }

            const worker = new Worker(this.base + "worklet/msaudio-worker.js", { type: "module" });
            this.audioWorker = worker;
            const ready = new Promise<void>((resolve, reject) => {
                worker.onmessage = (e) => {
                    const m = e.data;
                    if (m.type === "ready") {
                        resolve();
                    } else if (m.type === "stats") {
                        this.stats.load = m.load;
                        this.stats.loadUnder = m.loadUnder;
                        this.stats.slowestMs = m.slowestMs;
                        this.stats.targetSecs = m.target / ctx.sampleRate;
                    } else if (m.type === "underrun") {
                        this.underruns = m.count;
                        this.stats.targetSecs = m.target / ctx.sampleRate; // as it is now, not as last reported
                        this.note("gap", `sound gap ${m.count}; queue now ${(this.stats.targetSecs * 1000).toFixed(0)} ms, engine load ${this.stats.load === null ? "?" : (this.stats.load * 100).toFixed(0) + "%"}`);
                        this.emit("stutter", { count: m.count, target: m.target });
                    } else if (m.type === "idleGap") {
                        this.idleGaps += m.count;
                        this.stats.idleSecs = m.target / ctx.sampleRate;
                        this.note("stopped gap", `sound ran dry ${m.count}x while stopped; the stopped queue is now ${Math.round(this.stats.idleSecs * 1000)} ms`);
                    } else if (m.type === "error") {
                        reject(new Error(m.text));
                    } else if (m.type === "log" && /ERROR|WARN|underrun/.test(m.text)) {
                        console.warn("[audio engine]", m.text);
                    }
                };
                worker.onerror = (e) => reject(new Error(e.message || "audio worker failed"));
            });

            const audioPath = new MessageChannel(); // engine worker -> worklet
            if (node) {
                node.port.postMessage({ type: "init", inPort: audioPath.port2 }, [audioPath.port2]);
            } else {
                this.player = new ChunkPlayer(ctx, this.out, audioPath.port2, { queued: (frames, peak) => this.onQueued(frames, peak) });
            }

            // The score engine must be listening before the audio engine announces itself
            await this.request({ cmd: "startAudio", sampleRate: ctx.sampleRate, blockSize: 1024, soundFontUri: "file://" + SOUND_FONT_PATH });
            worker.postMessage({ type: "init", rpcPort: this.rpcForAudio, outPort: audioPath.port1, soundFont: sf, soundFontPath: SOUND_FONT_PATH, sampleRate: ctx.sampleRate, playTarget: this.startQueue },
                [this.rpcForAudio, audioPath.port1, sf]);
            await ready;
            this.emit("audioStatus", { text: "" });
        })();

        this.audioStarting.catch((err) => this.emit("error", { message: err.retry ? err.message : "Audio failed to start: " + err.message }));
        return this.audioStarting;
    }

    private async fetchSoundFont(): Promise<ArrayBuffer> {
        const res = await fetch(this.base + "sound/MS%20Basic.sf3");
        if (!res.ok) {
            throw new Error("MS Basic sound font not found (" + res.status + ")");
        }
        if (!res.body) {
            return res.arrayBuffer();
        }
        // Content-Length is the size on the wire, which is smaller than the data
        // when the server compresses it (GitHub Pages does), so it only drives
        // the progress estimate; the chunks are collected as they come.
        const SF_SIZE = 51278610; // MS Basic.sf3, for progress when compressed
        const wire = Number(res.headers.get("content-length")) || 0;
        const expected = res.headers.get("content-encoding") ? SF_SIZE : (wire || SF_SIZE);
        const chunks: Uint8Array[] = [];
        let received = 0;
        const reader = res.body.getReader();
        for (;;) {
            const { done, value } = await reader.read();
            if (done) {
                break;
            }
            chunks.push(value);
            received += value.length;
            const pct = Math.min(99, Math.round(received / expected * 100));
            this.emit("audioStatus", { text: `Loading MS Basic sound font… ${pct}%` });
        }
        const buf = new Uint8Array(received);
        let off = 0;
        for (const c of chunks) {
            buf.set(c, off);
            off += c.length;
        }
        return buf.buffer;
    }

    // How far the engine is ahead of the speaker: the queued audio plus the
    // device's own output latency. The score engine shifts the cursor and the
    // pause point by this much so they match what is heard.
    private onQueued(frames: number, peak: number) {
        if (!this.ctx) {
            return;
        }
        this.level = peak;
        this.levelAt = performance.now();
        // Silent for seconds while playing (issue #28: the clock ran on, no sound):
        // noted once per silent stretch, with whether the page was in view
        if (this.playing && peak === 0) {
            this.silentSince ||= performance.now();
            if (!this.silenceNoted && performance.now() - this.silentSince > 3000) {
                this.silenceNoted = true;
                this.note("silence", `playing but silent for 3 s; queued ${(frames / this.ctx.sampleRate * 1000).toFixed(0)} ms, page ${document.visibilityState}`);
            }
        } else {
            this.silentSince = 0;
            this.silenceNoted = false;
        }
        // Over full scale while playing (the reading is before the limiter): a score saved so loud that it clips.
        // Told every LOUD_REPORTS reports (about 1 s of it) until the app takes notice; a stray peak never gets there.
        if (this.playing && peak > 1) {
            this.loudReports++;
            this.loudPeak = Math.max(this.loudPeak, peak);
            if (this.loudReports % LOUD_REPORTS === 0) {
                this.emit("loud", { peak: this.loudPeak });
            }
        }
        this.stats.queuedSecs = frames / this.ctx.sampleRate;
        const out = (this.ctx as any).outputLatency || 0;
        const latency = Math.max(0, frames / this.ctx.sampleRate + (this.ctx.baseLatency || 0) + out + this.extra);
        if (Math.abs(latency - this.lastLatency) > 0.01) {
            this.lastLatency = latency;
            void this.request({ cmd: "latency", secs: latency });
        }
    }

    // Soft limiter (Settings, off by default): some scores are saved so loud that the sum goes far over full scale
    // (a +12 dB master with +11 dB parts: desktop MuseScore's own export clips the same way), and the speaker or
    // Bluetooth clips it harshly. On, the output goes through a compressor set as a limiter and then a gentle
    // clipper that can never pass full scale. Plain nodes, not a worklet (a worklet crackles over Bluetooth).
    loudReports = 0; // reports (about every 100 ms) that were over full scale, since the score opened
    loudPeak = 0;
    resetLoud() {
        this.loudReports = 0;
        this.loudPeak = 0;
    }
    private limiterOn = false;
    private limiterNodes: AudioNode[] = [];
    get limiter() { return this.limiterOn; }
    set limiter(on: boolean) {
        this.limiterOn = on;
        this.routeOutput();
    }
    private routeOutput() {
        const ctx = this.ctx, out = this.out;
        if (!ctx || !out) {
            return;
        }
        out.disconnect();
        this.limiterNodes.forEach((n) => n.disconnect());
        this.limiterNodes = [];
        if (!this.limiterOn) {
            out.connect(ctx.destination);
            return;
        }
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -2;
        comp.knee.value = 2;
        comp.ratio.value = 20;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;
        const makeup = ctx.createGain(); // the compressor adds its own make-up gain; take it off so quiet music is unchanged
        makeup.gain.value = LIMITER_MAKEUP;
        const clip = ctx.createWaveShaper();
        const curve = new Float32Array(2049);
        for (let i = 0; i < curve.length; i++) {
            const x = (i / (curve.length - 1)) * 2 - 1, a = Math.abs(x);
            curve[i] = Math.sign(x) * (a <= 0.8 ? a : 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
        }
        clip.curve = curve;
        out.connect(comp);
        comp.connect(makeup);
        makeup.connect(clip);
        clip.connect(ctx.destination);
        this.limiterNodes = [comp, makeup, clip];
    }

    // Silence the output at once, before anything else (issue #29): leaving the app while playing
    // pauses, and nothing more should be heard, neither the cut of the dropped queue nor the
    // notes' release tails. A 30 ms fade, so the silence itself makes no click.
    fadeOut() {
        const g = this.out?.gain;
        if (!g || !this.ctx) {
            return;
        }
        const now = this.ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + 0.03);
    }

    /** The output back to full volume (after fadeOut, once the music has stopped). */
    restoreVolume() {
        const g = this.out?.gain;
        if (!g || !this.ctx) {
            return;
        }
        g.cancelScheduledValues(this.ctx.currentTime);
        g.setValueAtTime(1, this.ctx.currentTime);
    }

    // Drop audio queued ahead of the speaker, so a seek, pause or stop is heard at once
    private flush() {
        if (this.player) {
            this.player.flush();
        } else {
            this.node?.port.postMessage({ type: "flush" });
        }
    }

    // The audio clock, in seconds (0 before audio starts). currentTime only
    // moves when the device takes a batch of audio, which on Android can be
    // ~10 times a second; the output timestamp says when that was, so the
    // clock can be read smoothly between batches.
    //
    // Both readings still move in steps on Android (some devices give no output
    // timestamp at all), so the clock used for the cursor runs on the system
    // clock and is pulled gently toward the audio clock whenever that gives a
    // new reading. It never steps backwards; a big difference (start, a stall,
    // resuming) is followed at once.
    get audioTime(): number {
        const ctx = this.ctx;
        if (!ctx) {
            return 0;
        }
        let raw = ctx.currentTime;
        const ts = ctx.state === "running" ? ctx.getOutputTimestamp?.() : null;
        if (ts && ts.performanceTime && ts.contextTime) {
            raw = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
        }
        const now = performance.now();
        const c = this.clock;
        if (!c.set || ctx.state !== "running") {
            Object.assign(c, { t: raw, perf: now, raw, set: true });
            return raw;
        }
        let t = c.t + (now - c.perf) / 1000;
        if (raw !== c.raw) { // a new reading of the audio clock
            const err = raw - t;
            if (Math.abs(err) > 0.25) {
                t = raw;
            } else {
                t += err * 0.1;
            }
        }
        t = Math.max(t, c.t);
        Object.assign(c, { t, perf: now, raw });
        return t;
    }

    /** Tests: freeze the audio engine for `ms`, as a busy phone might. */
    testStall(ms: number) {
        this.audioWorker?.postMessage({ type: "testStall", ms });
    }

    // Tell the audio engine whether music is playing: while stopped it keeps
    // only a little audio queued, so tapped notes sound without delay.
    private setPlaying(on: boolean) {
        this.playing = on;
        this.silentSince = 0;
        this.audioWorker?.postMessage({ type: "playing", on });
    }

    timeline(): Promise<[number, number, number, number, number][]> { return this.request({ cmd: "timeline" }); }
    /** Every bar ([id, ticks]) and staff (id) of the score, for notes to follow them through edits; null from an older engine. */
    anchors(): Promise<{ bars: [number, number][]; staves: number[] } | null> { return this.request({ cmd: "anchors" }); }
    staves(): Promise<[number, number, [number, number, number][]][]> { return this.request({ cmd: "staves" }); }

    /** How long after Play the music reaches the speaker: the audio queued ahead while playing plus the device's own delay. */
    get playLatency(): number {
        const ctx = this.ctx;
        if (!ctx) {
            return 0;
        }
        const queued = this.stats.targetSecs || (24 * 1024) / ctx.sampleRate; // the worker's playing queue
        return Math.max(0, queued + (ctx.baseLatency || 0) + ((ctx as any).outputLatency || 0) + this.extra);
    }

    /** The reader's own correction (Settings' Sound delay), in seconds, added to the delay the device reports,
     *  for outputs that report it wrongly (Bluetooth). Positive: the score is shown later. */
    private extra = 0;
    get extraLatency() { return this.extra; }
    set extraLatency(secs: number) {
        this.extra = secs;
        this.lastLatency = -1; // sent again with the next level report
    }

    get sampleRate(): number {
        return this.ctx ? this.ctx.sampleRate : 0;
    }

    /** The audio device's own figures, for the playback log (null before the audio has started). */
    get audioInfo() {
        const ctx = this.ctx;
        return ctx ? {
            time: ctx.currentTime, // the audio clock, as rendered (falls behind when the device's output does)
            state: ctx.state,
            sampleRate: ctx.sampleRate,
            baseLatency: ctx.baseLatency || 0,
            outputLatency: (ctx as any).outputLatency || 0,
        } : null;
    }

    get audioRunning() {
        return this.ctx?.state === "running";
    }

    /** Resolves once sound can be heard (after startAudio was called from a tap). */
    whenRunning(): Promise<void> {
        return this.ctx && this.ctx.state !== "running" ? this.ctx.resume() : Promise.resolve();
    }

    async load(name: string, data: ArrayBuffer): Promise<{ ok: boolean; error?: string; score?: ScoreInfo }> {
        return this.request({ cmd: "load", name, data }, [data]);
    }

    setViewMode(mode: ViewMode): Promise<ScoreInfo> { return this.request({ cmd: "viewMode", mode }); }
    page(index: number): Promise<string> { return this.request({ cmd: "page", index }); }
    cursor(secs: number): Promise<CursorInfo> { return this.request({ cmd: "cursor", secs }); }
    tracks(): Promise<TrackInfo[]> { return this.request({ cmd: "tracks" }); }
    play() { this.restoreVolume(); this.setPlaying(true); return this.request({ cmd: "play" }); }
    async pause() { await this.request({ cmd: "pause" }); this.setPlaying(false); this.flush(); }
    async stop() { await this.request({ cmd: "stop" }); this.setPlaying(false); this.flush(); }
    async seek(secs: number) { await this.request({ cmd: "seek", secs }); this.flush(); this.emit("seeked", { secs }); }
    // Move to the note or beat at a point on a page (page units); `radius` is
    // how far from the point a note may be. While stopped, that note sounds.
    async seekAt(page: number, x: number, y: number, radius = 0, playNote = false): Promise<CursorInfo | null> {
        const playing = this.lastStatus === "playing";
        // Move first, then sound the note. The engine used to sound it and move in one call, and the move
        // (a seek to a new place) cut the note off in the audio engine: silence, or a chopped fragment,
        // depending on timing (found 10 Dec 2026, from a recording). Seeking to the place it is already
        // at changes nothing, so the second call only sounds the note.
        let c = await this.request<CursorInfo | null>({ cmd: "seekAt", page, x, y, radius, playNote: false });
        if (c?.note && playNote && !playing) {
            c = (await this.request<CursorInfo | null>({ cmd: "seekAt", page, x, y, radius, playNote: true })) ?? c;
        }
        if (playing) {
            this.flush(); // only playing audio is queued far ahead
        }
        if (c) {
            this.emit("seeked", { secs: c.secs });
        }
        return c;
    }
    setVolume(key: number, db: number) { return this.request({ cmd: "volume", key, db }); }
    setBalance(key: number, value: number) { return this.request({ cmd: "balance", key, value }); }
    setMute(key: number, on: boolean) { return this.request({ cmd: "mute", key, on }); }
    setSolo(key: number, on: boolean) { return this.request({ cmd: "solo", key, on }); }
    setReverb(key: number, amount: number) { return this.request({ cmd: "reverb", key, amount }); }
    setSound(key: number, soundId: string) { return this.request({ cmd: "sound", key, soundId }); }
    sounds(): Promise<SoundList> { return this.request({ cmd: "sounds" }); }
    /** The master volume in dB (the score's saved setting until changed). */
    masterVolume(): Promise<number> { return this.request({ cmd: "getMasterVolume" }); }
    setMasterVolume(db: number) { return this.request({ cmd: "masterVolume", db }); }

    // Practice (desktop's Speed and Loop playback), at the play position the
    // reader sees (`at`, seconds). Changing the speed jumps the engine to the
    // same place in the music, so the queued audio is dropped.
    async setSpeed(multiplier: number, at: number): Promise<PracticeInfo> {
        const r: PracticeInfo = await this.request({ cmd: "speed", multiplier, at });
        this.flush();
        return r;
    }
    setLoopMarker(right: boolean, at: number): Promise<PracticeInfo> { return this.request({ cmd: "loopMarker", right, at }); }
    setLoop(on: boolean): Promise<PracticeInfo> { return this.request({ cmd: "loop", on }); }
    clearLoop(): Promise<PracticeInfo> { return this.request({ cmd: "clearLoop" }); }
    practice(): Promise<PracticeInfo> { return this.request({ cmd: "practice" }); }
    /** Where a tap on a page falls in the music, without moving playback or sounding a note. */
    locate(page: number, x: number, y: number, radius: number): Promise<CursorInfo | null> { return this.request({ cmd: "locate", page, x, y, radius }); }
    /** Tempo changes, repeats unrolled: [secs, quarter-note BPM before the speed]. */
    tempos(): Promise<[number, number][]> { return this.request({ cmd: "tempos" }); }
    // Editing. Every call that changes the score returns once the score is laid out again and the
    // sound follows it; the page then asks for the score info and redraws.
    editSelect(page: number, x: number, y: number, radius: number): Promise<EditSelection | null> { return this.request({ cmd: "editSelect", page, x, y, radius }); }
    /** The first note or rest of the first staff (a score that was just made). */
    editSelectStart(): Promise<EditSelection | null> { return this.request({ cmd: "editSelectStart" }); }
    editSelection(): Promise<EditSelection | null> { return this.request({ cmd: "editSelection" }); }
    /** Shift+click: a range from the selection to the note or rest nearest the point */
    editExtend(page: number, x: number, y: number, radius: number): Promise<EditSelection | null> { return this.request({ cmd: "editExtend", page, x, y, radius }); }
    /** Copy (or Cut) the selection into the engine's own clipboard, in desktop's format */
    editCopy(cut = false): Promise<EditResult> { return this.request({ cmd: "editCopy", cut }); }
    editPaste(): Promise<EditResult> { return this.request({ cmd: "editPaste" }); }
    editHasClip(): Promise<boolean> { return this.request({ cmd: "editHasClip" }); }
    /** Voice 1-4: input carries on entering in that voice here; otherwise the selection moves to it */
    editVoice(voice: number, input: boolean): Promise<EditResult> { return this.request({ cmd: "editVoice", voice, input }); }
    /** Bars before the selected one (all lines), and taking out the selected bars */
    editInsertBars(count: number): Promise<EditResult> { return this.request({ cmd: "editInsertBars", count }); }
    editDeleteBars(): Promise<EditResult> { return this.request({ cmd: "editDeleteBars" }); }
    /** 0 staccato, 1 accent, 2 tenuto, 3 marcato (each toggles), 4 fermata, 5 breath mark, 6 caesura */
    editMark(kind: number): Promise<EditResult> { return this.request({ cmd: "editMark", kind }); }
    editSlur(): Promise<EditResult> { return this.request({ cmd: "editSlur" }); }
    /** 0 crescendo, 1 diminuendo */
    editHairpin(kind: number): Promise<EditResult> { return this.request({ cmd: "editHairpin", kind }); }
    editClearSelection(): Promise<null> { return this.request({ cmd: "editClearSelection" }); }
    /** extend-…: Shift+arrow, the selection grows into a range as on desktop */
    editMove(to: "next-chord" | "prev-chord" | "next-measure" | "prev-measure" | "extend-next-chord" | "extend-prev-chord" | "extend-next-measure" | "extend-prev-measure"): Promise<EditSelection | null> { return this.request({ cmd: "editMove", to }); }
    /** mode: 0 semitone up, 1 semitone down, 2 octave up, 3 octave down */
    editPitch(mode: 0 | 1 | 2 | 3): Promise<EditResult> { return this.request({ cmd: "editPitch", mode }); }
    /** den: 1 whole, 2 half, 4 quarter, 8 eighth, 16, 32 */
    editDuration(den: number): Promise<EditResult> { return this.request({ cmd: "editDuration", den }); }
    /** A note on the selected rest: letter 0 C, 1 D ... 6 B, in the key and the octave nearest the note before. */
    editAddBars(n: number): Promise<EditResult> { return this.request({ cmd: "editAddBars", n }); }
    editSetKey(key: number): Promise<EditResult> { return this.request({ cmd: "editSetKey", key }); }
    editSetTime(num: number, den: number): Promise<EditResult> { return this.request({ cmd: "editSetTime", num, den }); }
    editTie(): Promise<EditResult> { return this.request({ cmd: "editTie" }); }
    editTriplet(): Promise<EditResult> { return this.request({ cmd: "editTriplet" }); }
    editAccidental(kind: number): Promise<EditResult> { return this.request({ cmd: "editAccidental", kind }); }
    editAddToChord(letter: number): Promise<EditResult> { return this.request({ cmd: "editAddToChord", letter }); }
    editDynamic(which: number): Promise<EditResult> { return this.request({ cmd: "editDynamic", which }); }
    editStaffText(text: string): Promise<EditResult> { return this.request({ cmd: "editStaffText", text }); }
    editLyric(text: string): Promise<EditResult> { return this.request({ cmd: "editLyric", text }); }
    editRenameLine(text: string): Promise<EditResult> { return this.request({ cmd: "editRenameLine", text }); }
    editAddLine(name: string, clef: number): Promise<EditResult> { return this.request({ cmd: "editAddLine", name, clef }); }
    /** Note input, one step: a note as long as den/dots at the selected place, then the next place is selected */
    editEnterNote(letter: number, den: number, dots: number): Promise<EditResult> { return this.request({ cmd: "editEnterNote", letter, den, dots }); }
    editEnterRest(den: number, dots: number): Promise<EditResult> { return this.request({ cmd: "editEnterRest", den, dots }); }
    /** A tune from the selection on: [midi, sixteenths] pairs, midi -1 for a rest. One undo step. */
    editInsertNotes(events: [number, number][]): Promise<EditResult & { done?: number; total?: number }> {
        return this.request({ cmd: "editInsertNotes", spec: events.map(([m, u]) => `${m}:${u}`).join(",") });
    }
    editDot(): Promise<EditResult> { return this.request({ cmd: "editDot" }); }
    editDelete(): Promise<EditResult> { return this.request({ cmd: "editDelete" }); }
    editUndo(): Promise<EditResult> { return this.request({ cmd: "editUndo" }); }
    editRedo(): Promise<EditResult> { return this.request({ cmd: "editRedo" }); }
    /** The score, edits included, as the bytes of a .mscz. */
    saveCopy(): Promise<{ ok: boolean; error?: string; data?: ArrayBuffer }> { return this.request({ cmd: "save" }); }
    /** Where each printed bar and each section (rehearsal mark) first plays, at the current speed. */
    bars(): Promise<{ bars: [number, number][]; sections: [number, string, number][] }> { return this.request({ cmd: "bars" }); }
}
