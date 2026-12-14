# PocketScore: developer notes

Internal documentation: architecture, MuseScore code used, build, tests and
fidelity results. The short reader's page is the [README](../README.md); the full user guide is [USER-GUIDE.md](USER-GUIDE.md).

A score **viewer and player** for `.mscz` files on Android phones, iPhones and
iPads. It is not a notation editor.

It plays scores **the way desktop MuseScore Studio 4.7.5 does**, because it
runs MuseScore 4.7.5's own C++ code compiled to WebAssembly:
- its file reader
- its layout engine
- its playback model (repeats, tempo, dynamics, articulations)
- its audio engine (FluidSynth with the **MS Basic** sound font, its mixer and reverb)

**Try it: https://howieyhy.github.io/mobilemusescore/** (on iPad: Safari →
Share → *Add to Home Screen*, then open it once online so it can work offline).

> PocketScore plays files made with MuseScore. "MuseScore" is a trademark of
> MuseScore Ltd; PocketScore is not affiliated with or endorsed by MuseScore Ltd.

> Composer (Edit mode, voice to notes, New score, More panel) is on branch `composer`, unreleased: see [COMPOSER.md](COMPOSER.md) and HANDOFF.md.

## Current status (version 1.0.38; the paragraphs below are dated where they were written)

### Reliability fixes from an outside review (5 Dec 2026, in the working tree, not yet released)

An outside code review was checked against the code; what held was fixed, in small changes:

- **Updates are offline first** (the user's choice, 6 Dec 2026). If the new version can't be stored whole (device
  out of storage), `sw.js` does not install it: the working version, its notes and drafts stay as they are, the
  half-filled new cache is deleted to give the room back, and the page says the update needs more storage with a
  tap-to-retry on the status line (`sw-update-failed` with `noRoom`). Activation deletes only `pocketscore-*`
  caches. Not tried on a device that is really full (the quota error was not forced).
- **A restart for an update only happens once the changes are kept**: `writeDraftsNow`, `saveEditDraft` and the
  restart checkpoint now report whether they were written (`editDraft.put` returns `false` without throwing); if
  not, the page stays and says so (`restartBlocked` stops the 2-second retry until the reader taps).
- **One score opens at a time** (`serialOpen`): a second open waits for the first, so the screen and the engine
  can't end on different scores; a failed open settles `mixLoading`. A worker error now rejects every request
  waiting on the worker (a score no longer stays "opening" for good).
- `pagerenderer.ts`: a restore (`R`) brings back the transform of its save (`S`), as Qt does.
- `chunkplayer.ts`: audio played before a late timer tick is reported as consumed before the queue's position is
  reset (the engine had believed up to half a second was still queued).
- `usage.ts`: nothing is counted while sharing is off.
- `scripts/tests.mjs`: a nonzero exit counts as "only known failures" only if the script wasn't killed or timed out
  and printed its closing line (`done` in `tests.json`); a failed run sets the exit code; an invalid pattern in
  `tests.json` no longer throws (`entering(` was one).

Tests run for these: typecheck, `chunk-inflight-test`, `chunk-player-test`, `usage-test`, `update-restart-test`,
`continuous-test` (one score). Not run: a real full-storage update, phones, iPhone/iPad, `notes-test` and `mobile-test`
(the notes draft now reports failure; the notes code is otherwise unchanged).

### Earlier status (19 Oct 2026, version 1.0.28)

**Version 1.0: the first release for everyone.** It runs in browsers (Chromium
and WebKit) and, as the installable web app, on an iPad (A16, iPadOS 26.6.2)
and an Android phone (Pixel 9a, Android 17, installed from Chrome); the Pixel
was measured over USB (see *Tests*). Open issues: #3 (design, open to contributors)
and #18 (possibly shipping to the App Store and Google Play). The light strip under Android's gesture bar was the
installed WebAPK's stored background colour (#e9ecef, from the 7 Oct install): Chrome never rebuilt
it for 1.0.17's navy manifest (`chrome://webapks` on 18 Oct: version code 1, last check 17 Oct with
navy live, no update, no reason given). Reinstalling from Chrome fixed it (the user, 18 Oct 2026). #26 (go to a bar or section, 1.0.20) and #27
(security review and hardening, 1.0.19) were checked on an iPhone and an iPad by the user and closed
on 16 Oct 2026. The RESO website's preview (#2, #14) is live on
nusresonance.com since 10 Oct 2026; focus mode (#17) is live since 1.0.5, passes on the Pixel 9a
(`android-focus-test.mjs`) and was closed by the user on 10 Oct 2026. The hand checks on an iPad and an
iPhone (focus by the button and by itself, taps in focus, leaving it, panel motion, updating with a
score open) passed (the user, 16 Oct 2026). Settings (the gear) arrived in 1.0.15 and passed on
Android (measured over USB) and on iPhone and iPad (the user, 16 Oct 2026); Dark page was removed in
1.0.18 at the user's request.
#28 (Keep playing on Android: a silent `<audio>` beside the music keeps Chrome from being frozen,
1.0.23; passed in the installed app too, `android-installed-test.mjs`), #29 (leaving while playing is
silent, 1.0.25) and #30 (typing leaves nothing for iPadOS's Shake to Undo, 1.0.26) were confirmed by
the user and closed on 18 Oct 2026.

**Still open:**
1. Android sound stutters in Page view (#31: it keeps coming back, mostly while the user travels):
   not reproduced in a 45 s run (see below). Since 1.0.27 the phone keeps a playback log and the user
   sends it (Settings, *Playback report*); read it as described below.
2. #28's loose end: the notification's play and pause work (the user pressed the real notification on
   19 Oct 2026, 1.0.28; the one failure in the phone test was the test's `cmd media_session dispatch`
   reaching another app's session, not reproduced in 2 more runs). What remains: `updateKeepAlive` is
   still Android-only, against the user's one-code-path rule (17 Oct).

### Open: crackle over Bluetooth, and the buffer player (17-18 Nov 2026, branch `buffer-player`)

**What the user heard.** Pixel 9a (Android 17, Chrome), AirPods over A2DP (AAC, 48 kHz, hardware offload).
"Feeling Good" (7 parts) crackled about every other beat and sometimes "tripped on itself" (sped up to catch
up), in the installed 1.0.31. **Other apps over the same AirPods were clean, and PocketScore on the phone's
speaker was clean**, also with Play pressed before the sounds had finished loading.

**What the app's own counters said: nothing.** Over 4 minutes of the crackle the app counted 0 new sound gaps,
engine load was 8% (slowest block 6 ms), the phone was cool, no camera in use. AudioFlinger's counters for the
Bluetooth output thread (`dumpsys media.audio_flinger`) and the Bluetooth quality report both read 0
underruns. The controller did log one `A2DP choppy` event (951 retransmissions, 948 packets not received of
22 051 sent) and its RF report said the signal was below -80 dBm for 38-69% of the time, but that did not
explain why other apps were clean. Peak level reached 1.14 (full scale 1.0) in only 5 of 1471 reports.

**Blind listening tests settled it** (`scripts/bt-blind-test/`: steady tone, 30 s segments, random order,
labels hidden, the listener rates each; no PocketScore code in them):

| Sound path in Chrome over the AirPods | Ratings |
| --- | --- |
| Web Audio buffer loop, "playback" / "interactive" / 44.1 kHz | clean in every segment (2 each) |
| Plain `<audio>` element | clean x2 |
| Chunked buffers scheduled ahead on the audio clock | clean x3 |
| **AudioWorklet computing the tone**, "playback" / "interactive" | slight, slight, slight (+ bad, slight in the first test) |
| **AudioWorklet that only copies from memory**, "playback" / "interactive" | slight x5, clean x1 |
| Web Audio into a `MediaStreamDestination` into an `<audio>` | bad, bad |

So on this phone and these earbuds, **Chrome's AudioWorklet output crackles over Bluetooth even when the worklet
does nothing but copy memory**; buffer sources do not. PocketScore plays through an AudioWorklet
(`app/public/worklet/msaudio-worklet.js`). Why it does is not known: Chrome logged `PushPullFIFO ... underflow`
only in one segment, none in the ones rated bad. Not tried: other earbuds, other phones, other Chrome versions.

**What was built: `?player=chunk`** (`app/src/engine/chunkplayer.ts`, wired in `engine.ts`). The audio worker is
unchanged and speaks the same messages (`audio`, `consumed`, `underrun`, `flush`); the player receives the
worker's blocks on the main thread and schedules each as a buffer source back to back on the audio clock
(integer frame positions, so chunks meet exactly). It keeps the worklet's priming (six blocks, or half the
queue, at Play and after a flush), counts a gap when everything scheduled has played, and stops every scheduled
source on a flush. **(When first written the worklet was the default; since the 23 Nov decision below the buffer
player is, and `?player=worklet` switches back.)** The playback log notes which in a `player` line. Cost: chunks are scheduled from the page's main thread, so a main thread frozen for longer
than the queue (512 ms or more) leaves a gap; the worklet only copied from its own queue.

**Tested:** `chunk-player-test.mjs` (desktop Chromium, both players alternating): sound plays, clock and
position agree, no gaps in steady play, nothing audible left scheduled 40 ms after Pause (shown to fail on a
player whose flush forgets `stop()`: 3-5 loud buffers left, against none), a jump while playing lands and plays,
no page errors; all pass for both. **Not yet run:** the blind A/B of PocketScore itself over the AirPods
(`android-bt-player-ab.mjs`: 3 rounds of both players, random order, the listener taps Clean / Slight / Bad
after each; needs `npm run build`, `npx vite preview --host --port 4173`, `adb reverse tcp:4173 tcp:4173`, the
AirPods connected to the phone). Nothing on iPhone, iPad or Safari (scheduling buffer sources there is
untested), and nothing with the screen off or while moving.

**A/B result (23 Nov 2026, Pixel 9a, AirPods, "I am move it", 15 s segments, order hidden and random, 3 rounds):**
worklet bad, bad, bad (the app counted 1 sound gap in each); buffer player clean, clean, clean (0 gaps). The user then
used the buffer player freely, in a Chrome tab and as an installed copy (a second home-screen app made from
`http://127.0.0.1:4173/`, running as a WebAPK activity), over the AirPods and heard no stutter. **Decision:** the buffer
player is the default on this branch (`?player=worklet` brings the worklet back); it is not published, and the user
checks iPad and iPhone by hand first. The one gap per worklet segment may be the start of play and not the crackle
itself (the log keeps no time per gap), so it is not yet a crackle detector. **Sound delay** (Settings, `soundDelayMs`, default 0; `engine.extraLatency` is added to the queue, `baseLatency` and
`outputLatency` that the cursor is held back by; clamped at 0). Measured on the Pixel 9a and AirPods (23 Nov 2026):
Android's own figure for the A2DP output is 230 ms; Chrome's `outputLatency` is ~24 ms with `latencyHint: "interactive"`
(misses the Bluetooth delay) and 344-648 ms with `"playback"` (what the app uses; it moves from run to run). By eye and
ear the user settled on -200 ms, but could not tell it from 0 reliably (200 ms is under half a beat at 120 bpm), and
published figures for AirPods run 140-280 ms by model, so no fixed value is shipped: the default stays 0. **Ruled
out:** measuring the delay with the phone's microphone (`getUserMedia` on Android Chrome switches the earbuds to the call
profile, `bt_sco`, when the microphone opens, and the phone's own mic can't be chosen without moving the sound to the speaker); the
run measured the call profile, not music. Untried: a camera-and-ear check, or a second device as the microphone.

Still untested: screen off, walking,
Safari, other earbuds or phones, a main thread frozen longer than the queue.

**Things I got wrong on the way (so they are not repeated), each from a before/after pair on a phone whose own
load was changing:** early Play seemed to cause a gap in 4 of 4 rounds and not when waiting; an hour later 0 of
8, and 0 of 12 alternating. The phone then had the front camera held open by another Chrome tab (the camera
service at 100% of a core, thermal status severe, swap full). The gaps at a 512 ms queue under heavy CPU load
(1 in 153 s with 8 busy loops) grow the queue to 683-853 ms and stop: that is the self-correcting queue
working, and unrelated to the crackle. The Bluetooth radio's weak signal readings were real but not the cause.

**Tools** (all read-only on the phone, no taps): `android-bt-earlyplay-test.mjs` (fresh page, tap Play at once,
`ALTERNATE=1` vs waiting, `THROTTLE=4`), `android-bt-soak.mjs` (long play, optional `LOAD=2,4,8` busy loops with
a heat guard and a dead-man `timeout`), `android-bt-watch.mjs` (attach to what the reader is playing; gaps,
level histogram, the controller's quality reports, Chrome's underflow lines), `android-bt-player-ab.mjs`.

### Open: Android sound stutters in Page view (seen 15 Oct 2026, untested guesses)

> **Temporary.** These are guesses made without the phone connected. Once the tests below are done,
> delete this whole section and keep only what the tests taught (as a lesson in CLAUDE.md, or a
> fact under *How it works*).

The user's Android phone shows the "sound stuttered" notice (the yellow box) in **Page view at normal
zoom**, on scores that used to play smoothly. The sound engine itself (`app/public/worklet/`) hasn't
changed since 1.0.9, so the cause is probably something that runs on the page while playing. Guesses,
most likely first:

1. **Automatic focus 4 s into playback (since 1.0.7).** The bars slide away (240 ms animation moving
   the whole score layer), then the layout changes (bars gone, taller viewer) and more of the next
   page comes into view to be drawn, all in one burst while the queue is still the starting ~340 ms
   (it only grows after a gap). One gap is enough for the notice. The Android focus check
   (`android-focus-test.mjs`) looked at the screen, not at sound gaps.
2. **An update installing in the background.** On install, `sw.js` reads back and SHA-1-hashes every
   cached file (~60 MB with the sound font) to keep unchanged ones. If the phone picked up 1.0.14 on
   15 Oct while playing, that load ran alongside the music. Once per update only, so it fits
   "it just happened" but not "it keeps happening".
3. **Page changes.** The next page is drawn when the music nears it. Present long before the
   versions that played well, so least likely.
4. (Ruled out for this case) The sharper tiled drawing of 1.0.10 (6fe343e): it mainly changed the
   continuous views, and this was Page view at normal zoom.

**Measured on the Pixel 9a, 15 Oct 2026 (1.0.17, local build in a Chrome tab,
`android-settings-test.mjs`):** 45 s of Page view from the start of "I am move it", **0 sound gaps**
both with focus starting by itself (it did; one 285 ms frame as the bars went) and with it off;
engine load 17%, slowest block 8 ms. So guess 1 did not reproduce in a short run on a cool phone.
Next time it happens the user sends a playback report (1.0.27, #31), pasted into the issue. Since 1.0.28 the
report also holds a `keep playing` line for each press of the Android notification's play or pause, with
whether the app was playing and the audio running: a play press with no line after it means the press never
reached the app (the loose end below; not reproduced on the Pixel, 19 Oct 2026, with 20 s and 120 s away).

**Reading a playback report** (each line: local time, kind, detail; newest last):
- `gap`: PocketScore's queue ran dry (the page or the engine was too slow). Look at the lines just
  before it: `focus on (by itself)` within a second or two is guess 1; `update` is guess 2; a
  `sample` with large *page drawing* or `slow frame`s is guess 3.
- `sample` (every 10 s while playing): *engine load* and *slowest block* climbing on a trip but not
  at home means the phone slowed its CPU (battery saver, heat): the report's last header line asks
  the user. *queued X of Y*: how full the queue is against its target.
- `audio clock slipped`: the audio clock fell behind real time over 2 s, so the **device's** sound
  output stalled; PocketScore's queue never ran dry and no `gap` is logged. Points at the system
  (Bluetooth, another app taking the audio, Chrome throttled), not at our work.
- `sound output`: the output latency changed by more than 100 ms (smaller wobble is normal: one phone swung 40 ms every second) (headphones or a Bluetooth speaker
  connected or removed); `play` lines show the latency in use (Bluetooth: 100+ ms).
- `left`/`back`, `silence`, `jump`, `focus`, `update`, `play`/`stop` (with the gaps in that play),
  `report` (when the user sent it, i.e. roughly when they noticed).
The header gives the version, installed app or tab, battery and network at sending time.

**Tests to run** (phone on USB, `ATTACH=1 node scripts/android-test.mjs` or a local build on its own
address):
- Read `app.engine.health` right after the notice appears: when each gap came, the engine load, and
  whether a "slow frame" came just before it.
- Ask when it stutters: ~4 s after Play (bars sliding away), at page changes, or throughout.
- Focus before Play (tap ⛶ first, then Play, hands off): if the gaps go, it is guess 1.
- Same score in 1.0.9 and 1.0.14 as separate local builds: if 1.0.9 is smooth, bisect the commits
  between them.
- Note battery saver, heat and charging, which slow the CPU on their own.

**Likely fix if guess 1 holds:** don't start focus by itself in the first seconds of playback (or
until the queue has grown), and fill a bigger queue on Play, as seeks already refill before playing
(`PRIME_FRAMES`). Measure gaps on the phone before and after.

### Still to check on devices: Settings (1.0.15)

Tested in Chromium on Windows (`settings-test.mjs`), and on the Pixel 9a over USB on 15 Oct 2026
(`android-settings-test.mjs`, `android-background-test.mjs`): the rows marked *Android: passed* need no
more checking there. The user checked the device-specific rows on iPhone and iPad on 16 Oct 2026;
the rows marked *Any* were tested in Chromium and need only a look on a device. First make sure the
start screen shows 1.0.15 or later.

| What | Devices | How | Expected |
| --- | --- | --- | --- |
| Keep playing when I leave PocketScore | **Android: passed with the #28 fix** (17 Oct, `android-background-test.mjs`: home screen and screen off 2 min each, home screen 3.5 min to the score's end; no Chrome process frozen, Chrome's media notification up, full clock, sound heard throughout, 0 gaps; the notification's pause and play work). Before the fix Android froze Chrome ~2 min after leaving. **In the installed app it still stops** (the user, 17 Oct, 1.0.24; tests ran in a Chrome tab only). iPhone, iPad: passed (the user, 16 Oct 2026) | Turn it on, play, then switch to another app, go to the home screen, and lock the screen; wait a minute each | The music goes on and stays smooth (no stutter notice when you come back). On iPhone/iPad the system may stop it: if so, coming back should say the device stopped the sound, and the cursor should not run on in silence |
| Keep playing off (default) | **Android: passed** (home screen pauses; the message on return; the screen off makes the page hidden within 3 s). iPhone, iPad: passed (the user, 16 Oct 2026) | Play, leave the app, come back | Paused, with the message, as before |
| Keep the screen on while playing | **Android: passed** (Chrome grants the screen lock while playing; let go on pause). iPhone, iPad: passed (the user, 16 Oct 2026) | Set the screen to dim after 30 s, turn the setting on, play a long score without touching | The screen stays on while playing, and dims as usual once paused. Where the browser can't, the setting shows "Not available in this browser." |
| Full screen with the Focus button | **Android: passed** (on: full screen; off: not). iPad, iPhone: passed (the user, 16 Oct 2026) | Turn it off, tap ⛶; turn it on, tap ⛶ | Off: only PocketScore's bars go. On: the browser's or phone's bars go too. On iPhone it shows off with "Not available on this device." |
| Start focus by itself and its waits | Any | Turn it off: no focus after waiting. On with 2 s while playing: focus about 2 s after the last touch | As set |
| Open scores in | Any | Choose Page by page, then open a score; then Continuous | The score opens straight in that view |
| Follow the music off | Any | Play past the bottom of the screen | The score stays where it is |
| Metronome on when a score opens | Any | Turn it on, open a score, play | Clicks from the start; Save stays dark |
| Tap a note to hear it off | Any | While stopped, tap a note | The line moves there, no sound |
| Settings panel | **Android: passed** (gaps 0.0 / 0.2 px). iPad, iPhone: passed (the user, 16 Oct 2026) | Open the gear, scroll to the end, close with Done, the gear and Back | Fits between the bars, every setting reachable, Back closes it without leaving the app (the gaps above and below it were fixed in 1.0.16; confirmed on Android) |
| Strip under the bottom bar (Android) | Android, installed app | With 1.0.17 on the start screen, look at the strip behind the gesture line | Dark navy like the bar, not light grey. Cause measured on the Pixel (15 Oct 2026): the strip is painted by Android with the installed WebAPK's stored `backgroundColor` (#e9ecef, from the manifest at install on 7 Oct); 1.0.17's manifest says navy. Still grey until Chrome updates the installed app (by itself, or `chrome://webapks`, *Request update*); then it should be navy without reinstalling |

### What works

| Feature | Notes |
| --- | --- |
| Open a local `.mscz` / `.mscx` | Through the file picker. MuseScore 2.x to 4.7 files tested. |
| Open from another app (Android) | The manifest's `share_target` puts the installed app in Android's Share list. `sw.js` (`receiveShared`) takes the POSTed file, keeps it in the `shared-score` cache and opens `./?shared=1`; `main.ts` (`openShared`) opens it like *Open score* (asking about unsaved changes). Android knows no type for `.mscz` (MediaStore says `application/octet-stream`), so that type is accepted and PocketScore shows for other unknown files too; Chrome drops the `.mscz` extension from the intent filter. Checked on the Pixel 9a on 11 Oct 2026: Files, then Share, then PocketScore opened the score. Telegram's own Share sends `.mscz` with no usable type (no app listed, not even Drive), so the README says to save to Downloads first. *Open with* (ACTION_VIEW) isn't possible: Chrome ignores `file_handlers` on Android (the WebAPK registers only https links); it would need a Play Store app (TWA), see issue #18. |
| Score display | MuseScore's layout. Page counts of all five test scores match desktop 4.7.5, and page 1 of "I am move it" matches its saved thumbnail. Pictures (PNG, JPEG, GIF, BMP) are drawn. |
| Zoom and scroll | Opens fitted to the screen width. Zoom with − / + (around the middle of the view) or pinch (around the point between the fingers, which stays under them while pinching and after the redraw: `zoomAround`, anchored to a page and the fraction across it). Two fingers are handled in one place, in and out of notes mode: a plain scroll that follows the fingers until their distance changes by 8% (`PINCH_START`), then a pinch scaled with CSS and redrawn at the new size when the **last** finger lifts (finishing at the first rebuilt the pages under the other finger, whose lifting never reached the app: page drawing then waited for it for good and the pages stayed blank, issue #9). Page drawing waits while fingers are down, but a finger count with no touch activity for 3 s is not trusted; page canvases have `pointer-events: none`, so touches land on the page element. The viewer has `overflow-anchor: none` (the app keeps the reader's place). |
| View modes | Page (default); Page by page; Two pages; Continuous vertical and horizontal. |
| Page by page | The page layout (the engine's `page` mode; notes shared with Page view) one page per screen: each page in a `.slot` at least one viewer wide and high (as big as the largest page when zoomed in), opening fitted whole (`fitPageZoom`, allowed below the usual 30% limit since a phone on its side leaves ~110 px). Zoom (buttons, pinch) goes from that fit (`clampZoom`'s lower limit in this view, so no other page can show) to the usual 400%; zoomed in, one finger moves around the page, and past its edge the swipe turns (`settleTurn`: a fifth of the screen past the edge, or a flick). The fit is computed after the status message goes: when it went within the same frame, nothing reported the screen growing back and the page stayed ~5% small (landscape test). The finger turns pages in JS (`touch-action: none` on the viewer): the page follows it, and on lifting it turns one page if it went a fifth of the way past the page's edge or was a flick under 300 ms, else springs back, never past the next page. CSS scroll snapping was dropped: Chrome chose the nearest page when a slow finger lifted (a half swipe went back) and Safari differs. Wheel or trackpad: settles on the nearest page when the scrolling stops. Two-finger swipe in notes mode, ← → PageUp PageDown, the drag handle (along the bottom, label = the page it will settle on). Turns with the music (`followCursor`). A new screen size (rotation, focus mode, a status message) fits the page again on the same page (zoomed in: keeps the zoom within the new limits). Switching with Page view keeps the page and Page view's zoom. `pageturn-test.mjs`, real touch. |
| Two pages (issue #34) | Page by page with two slots per screen (`span`, set when the pages are built; `perScreen` is 1 for a one-page score, so its page sits alone in the middle): a camera over the pages in one row (the user's brief, 11 Nov 2026): a slot is the widest page plus `PAIR_GAP` (4 px, whole px so positions add up), so the pages are that close at every zoom; the row's ends are padded by half the spare width so the first and last two can sit in the middle; the fit is two whole pages, and a turn moves one slot, so the right page becomes the left (1-2, 2-3, 3-4) and the last screen is the last two pages (`lastTurn`). Where the screen is wider than the two (a phone on its side, where the height sets the size) the pages before and after show at the sides. **Focus starts with the view** (`changeView` calls `enterFocus` at once, while the menu choice still allows full screen, and fits the pages after the bars have gone); the arrow keys turn in Focus too (Focus is a layer, and the keys used to stop under any layer). The same code runs both views (`turnView`, `pageTurn()` true for both); what differs is `span` in `fitPageZoom`, `turnedTo` (the page the screen starts on), `slotRange`, `settleTurn` and the swipe's limit. Settings' *Two pages: a swipe turns both* (`pairSwipeTwo`, off by default; the user asked for both ways, 11 Nov 2026) makes a swipe or key go two (`turnStep`, `turnFrom`): 1-2, 3-4, and going back from an odd end (4-5 of 5) or from between pairs goes to the pair before, not two back. With the music: nothing moves while it is on either page shown; when it reaches a page not shown, that page becomes the left one (`followCursor`), and the sideways nudge for a cursor near the screen's edge keeps to the screen it was on (it used to settle one page on, at iPad size, where a page fills its half). A turn asked for while one still glides counts from the page being turned to (`turning`; quick key presses lost steps in Page by page too), and following waits for the glide to land. The drag handle says *Pages 3-4 of 22*. **On its side:** `keepSideways` asks `screen.orientation.lock("landscape")` when the view's pages are built and unlocks when another view or score is built; browsers allow it only in an installed app or in full screen (it is asked again on `fullscreenchange`, so the Focus button gives it in a Chrome tab), and iPhone and iPad have no such call. Where it is refused and the screen is upright, a line says *Turn your device on its side to read two pages* (the two pages still show, small); in Focus the status line is hidden, so it is Focus's own line, with how to get the controls back (`showFocusHint`). |
| Top bar | Wide screens: one row. Phones and tablets up to 1100 px (iPad portrait): the score's name has the top row with the four icons (Focus, Settings, ?, tip), the buttons the row below, and a name that doesn't fit wraps to two lines; one row left a 46-character name 49-337 px of the 351 it needs on iPads (16 Oct 2026). |
| Scrollbars on touch screens | Hidden (`pointer: coarse`): Chrome on Android drew its own over the score beside the drag handle (seen on the Pixel). Kept with a mouse. |
| Drag handle (issue #20) | A handle at the viewer's right edge (the bottom in Continuous (horizontal)) that shows only while the reader scrolls (touch, wheel, keys or a desktop scrollbar within the last second; not when the page follows the music), for scores at least two screens long, and fades 1.5 s after. Dragging it scrolls to the same fraction; its label says *Page n of m*, or in the continuous views the time in the music at the middle of the screen (the nearest timeline point, first playing where there are repeats). The track stops short of the zoom box and of Focus mode's play button. Pages are drawn while it is held (`fingersBusy` ignores that finger). `scroller-test.mjs`, real touch input. |
| Play, pause, back to start | MuseScore's audio engine in a Web Worker, rendering ahead into an AudioWorklet. |
| Seek | Position slider, or **tap a note or rest** to play from there. Repeats are respected. |
| Go to a bar or section (issue #26) | The bar under the slider is a field (`#bar`): it shows the printed bar the music is in (`cursorJson`'s `measure` is now `Measure::no() + 1`, as the loop panel's bars, so a pickup isn't counted), and a typed number plus Enter jumps to that bar's first play (`mss_bars`: each printed bar's start and the score's rehearsal marks, repeats unrolled, at the current speed, fetched again when the speed changes). Beside it a menu of the rehearsal marks (only when there are some) follows the music and jumps too. A jump brings the bar into view, also while stopped (Page by page: turns to its page). Desktop's playback toolbar has the same typed bar (`PlaybackToolBarModel::setMeasureNumber`), though it counts every bar. `goto-test.mjs`. |
| Hear a note | While stopped, a tapped note sounds for 500 ms, as when selecting a note on desktop (`PlaybackModel::triggerEventsForItems`, MuseScore's off-stream). The nearest note within a fingertip's reach is chosen. |
| What's new / Good to know | `app/src/whatsnew.ts`: a list of features (`FEATURES`, newest first, each with the version that added it, a title and a plain sentence on how to use it). **The pop-up** (`#news`) shows once after an update (new entries, then *Earlier updates*: `earlierUpdates`, one open-by-default `<details>` per earlier version with its number and date, tested by `whatsnew-test`; versions 1.0.3 to 1.0.38 were written afterwards from the history in `whatsnew-history.ts`, which is not in Good to know) only the entries newer than the version last seen (kept in `localStorage` `pocketscore.whatsnew`: never rename or clear it); a reader with no record is told what came after 1.0.38 (no look back at older tips); new readers (`firsttime.isNewcomer`) see nothing and start up to date; an update with no entries just records the version; storage blocked: never shown (it would come back every visit); never in the Reso preview. It waits until nothing else is open or playing (`idle` in `main.ts`) and is marked seen when shown. **Settings > Help > Good to know** shows every entry (except `popupOnly`) as one list of tips, so a feature announced once can be looked up later; `since: "1.0.0"` entries are tips about what was always there and only appear there. **Every update that gives readers something new to use adds an entry** (CLAUDE.md). `whatsnew-test.mjs` (dev server): new, pre-pop-up, updated, current, Settings, preview (inside an iframe). From 1.0.41 each entry has a `kind` ("new" = *New features*, "polish" = *Quality of life*) and `RELEASED` gives each version's date for the header ("Version 1.0.41 · 12th December 2026"); the dialog follows NTUModGod's "What's New" layout (`.news-*` in `style.css`). Version numbers: second = major (always listed), third = small or back-end (listed only if a reader can see it); see CLAUDE.md. |
| Stopped stream sleeps | `msaudio-worker.js`: stopped and silent for `SILENT_BLOCKS` (64 blocks, ~1.4 s) it stops rendering (`idleAsleep`); an rpc message or the `playing` message wakes it for `WAKE_BLOCKS`. Test: `idle-sleep-test` (needs :5180) |
| Soft limiter | Setting `softLimiter` (off). `Engine.limiter` / `routeOutput` in `engine.ts`: `out` gain → DynamicsCompressor (-2 dB, ratio 20, make-up taken off: `LIMITER_MAKEUP` measured 0.8 dB) → tanh clipper → destination; plain nodes, never a worklet. Detection: `Engine.onQueued` counts level reports over full scale (`loudReports`, before the limiter); every 8 (about 1 s) it emits `loud`, and `main.ts` offers the limiter once per score in the status line (`pocketscore.limiterAsked`, last 40 scores; not in the Reso preview). Tests: `limiter-test` (offline graph), `loud-suggest-test` (plays the clipping score; both need :5180) |
| Recent scores | `app/src/recents.ts`: IndexedDB `pocketscore.recents` (`meta` + `files` stores), newest 12 or 50 MB, thumbnail read from the .mscz's `Thumbnails/thumbnail.png`. Wired in `main.ts` (`rememberRecent` after `openChosenNow`, `showRecent` on Home, `openRecent`); Settings `keepRecents`. Off in the Reso preview. The menu's *Switch to* list (`fillMenuRecents`, 4 latest others) uses `openRecent`. Tests: `recents-test`, `menu-switch-test` (need :5180) |
| Menu: Home and the open score | The button at the top (`#menu-open`, `#menu`) lists **Home** and the open score (`menu` block in `main.ts`). `setHome(true)` shows `#empty` (the start page) over the score: fixed to the viewer's rectangle (`placeHome`), the score underneath untouched, so its scroll, zoom, notes and mixer stay; it pauses playback, closes the panels (`layers`), sets `inert` on the score's buttons and the bottom bar and adds `body.home`. `setHome(false)` runs from the menu's score item and from every open path (`openScoreNow`, `openPdfNow`, `backToStart`). The start page's `hidden` property is toggled (style.css forces `[hidden]` off with `!important`). Test: `menu-home-test.mjs`. Focus never starts on Home (`enterFocus`, `scheduleAutoFocus` and `autoFocus` check `homeShown`; the overlay is placed from layout offsets). `menu-home-cycle-test.mjs` cycles Home and the score in every view and several screen sizes and compares the score's pixels before and after (`quick` for phone portrait only). |
| Loudness check (`scripts/peak-check.mjs`) | Renders a score through the engine offline with its saved mixer and reports the peak, the share of samples over full scale, the loudest seconds and (`--solo`) each part's own peak; `--wav-stats file.wav` gives the same for a desktop export (`MuseScore4.exe -o out.wav score.mscz`, 4.7.4 is installed), so engine and score can be told apart. The player has no limiter: a score whose saved mix goes over full scale clips on the device, as it does on desktop. |
| PDFs | `Open score` also takes `.pdf` (`app/src/pdfview.ts`, pdf.js 6 "legacy" build, loaded by dynamic import so score-only readers never fetch it; its worker is a Vite asset, and the fonts, character maps and decoders it fetches are copied to `app/public/pdfjs/` by `scripts/copy-pdfjs.mjs`, run by `npm run dev` / `build` / `prepare-assets`, gitignored; all precached, +3.7 MB: **the Reso website's frozen copy was 81 MB of its 95 MB limit**, check before replacing it). A PDF opens as a *score with no music* (`openPdfNow` in `main.ts`): `state.score` holds the pages' sizes in engine units (points × `UNITS_PER_INCH`/72) so `buildPages`, tiles, zoom, the page-turn views, notes (`notes.open(key, "pdf")`, no timeline so no pins) and Save work unchanged; `state.pdf` makes `renderTile` draw through pdf.js (`renderPdfTile`, with a transform per tile) instead of the engine, `changeView` skip the engine, a tap do nothing, and `body.pdf` swap the transport bar for the page buttons. Opening a score or a failed load calls `leavePdf`/`backToStart`. A PDF that fails to read leaves the open score untouched (read before anything is changed). Password PDFs: refused with a message. `pdf-test.mjs` (dev server or the built copy): reads and draws 3 pages (measured pixels: text and a red block, on a landscape page too), controls, page buttons in Page view and Page by page, a stroke saved and back on a renamed copy, a non-PDF refused with the PDF kept, a score afterwards brings its controls back. **Not built:** converting a PDF into a score (the owner's plan: first for PDFs exported from notation software, whose notes are vector shapes, with a review step; scans would need ML). |
| Notes on the score | Pen, highlighter, text boxes, eraser, undo (`app/src/annotations.ts`). Stored in `localStorage` per score (SHA-256 of the file) and layout, in page units. Each note is also pinned to the music (`musicmap.ts`): for every point, the moment under it (interpolated between the timeline's notes on its system's first playing, at 100% speed so the speed control doesn't move it), how far beyond its line's first or last note, and its height: from the top line of the staff nearest the stroke's middle (by its staff number in the score, from the engine's `mss_staves`: each system's visible staves), and as a fraction of the system for a layout that hides that staff; marks over 6 staff spaces from any system (margins, the title) get no pin. A fraction of the system alone put a line under one staff's lyrics up to 597 units (7 staff spaces) off in another view, since each layout spreads staves differently and page view hides empty ones ("I am move it": 7 staves in a page-view system, 11 in Continuous horizontal); per point, a circle between two staves came apart. Pins from before the staff list are redone when their layout is shown. Notes are drawn in the other layouts from their pins (`setLayout` after each timeline load; runs on one page per part), so they show in every view on the same music; erasing one there removes it where it lives (undoable), text boxes from another layout are erased but not edited there, Clear clears every layout. Older notes get their pins when their layout is shown; pins are left out of the comparison that lights Save (`normalised` vs `serialised`). `notes-views-test.mjs`: on all five scores the same note within 1-9 units (a staff space is ~83), both directions; a line under staff 3's lyrics exactly as far under that staff in every view; a circle keeps its height. `notes-align-test.mjs`: a line is where it was drawn (0 px) on the first, third and last page of every view, after zooming and after switching views, with the mouse and a finger. Not written to the `.mscz`. Black by default; six toolbar colours, a 25-colour palette and the system colour picker; four sizes for pen, highlighter and eraser (`SIZES`, in screen px); text is sized by dragging its box's corner (the text scales with the box). Text boxes keep their place when finished (the move and delete buttons sit outside the text); the box being edited is outlined, not filled. *Draw with finger* switch (on until a stylus is seen; sets `touch-action: none` so Chrome can't take the stroke over). Text boxes: double-tap adds one, one tap outside finishes it. **Following edits (12 Nov 2026):** a pin also holds the bar (its number in the score) and how far through it, and that is what places it when the engine says which bar each timeline point is in (`mss_timeline`'s 7th and 8th values); the seconds stay in the pin for older versions. When the music is edited (`afterEdit` → `Annotations.musicChanged`), every pin follows its bar and staff as desktop's staff texts do: the engine gives each bar and staff an id that lasts while the score is open, through undo and redo (`Session::anchorsJson`, `mss_anchors`), and `notepins.ts` works out where each bar went (still there: its new number; gone with nothing in its place: deleted, and the note goes into `gone` until an undo brings the bar back; gone with new bars in its place, as after a new time signature: the same tick in the rewritten stretch). All layouts are then marked `stale` in the stored notes and each is placed again from its pins when next shown (`placeFromPins`: a stroke on two lines becomes two, points without a pin keep their distance from the nearest pinned one, a note moved by a unit or less is left alone so Save doesn't light for nothing). Unlike desktop's texts, clearing a range keeps the reader's notes (the owner's decision). Known limit: notes are kept for the score as it is; saving the notes and then throwing the edits away (or the reverse) leaves them a bar off. An engine without `mss_anchors` leaves notes where they are, as before. `notepins-test.mjs` (Node), `notes-follow-test.mjs` (insert, delete, undo, a new time signature, another view; fails 4 checks with `musicChanged` off), `notes-oldpins-test.mjs` (notes stored by an earlier version open unmoved, Save unlit). |
| Playback self-check | Gaps in the sound (the worklet's queue ran dry while playing) and frames over 120 ms are logged in `app.engine.health` (last 100, for diagnosing a device over USB debugging), with leaving and coming back while playing and any 3 s of silence while playing (`app.engine.level`: the loudest sample the worklet played in the last ~100 ms); `app.engine.stats` and `app.engine.underruns` give the engine load, busiest block, queued audio and gaps. After a gap the audio worker keeps ~170 ms more sound ready (up to ~1 s) and the reader is told once per score. After a jump while playing (slider, tapping a note), the worklet waits for ~128 ms of fresh audio before playing on (`PRIME_FRAMES`): playing the first fresh block at once ran dry a moment later, a hiccup the self-check took for a slow device (3 gaps in 8 jumps on the Pixel 9a, 0 in 24 after). Android starts with ~510 ms ready (others ~340 ms). No permanent on-screen figures. **Playback log** (`playlog.ts`, #31): the same notes plus play/stop, jumps, focus, updates, page drawing, a 10 s sample (engine load, slowest block, queue, level, frames, battery), the audio clock against real time (`audio clock slipped`: the device's output fell behind) and output latency changes, kept in `localStorage` (`pocketscore.playlog`, last 600 entries, written within 2 s and on leaving the app; none in the Reso preview). Since 1.0.40 it also records two reports of 10 Dec 2026 that could not be reproduced: **`tap`** (a line a second after a burst of note taps while stopped: audio state, the audio clock against real time, the stopped queue against its target, how often it ran dry), **`stopped gap`** (the audio worker's stopped queue ran dry, at most once a second; the target only ever grows, to ~255 ms) and **`pages`** (a tile blank for 6 s and drawn again by the sweep, saying which step it waited in: the engine, fonts and pictures, canvas memory or the drawing; canvases the device refused; drawings that threw), and the report header ends with the page-drawing snapshot and the stopped queue. Settings' *Playback report* > *Send* copies it and opens the share sheet: a plain-text report under 15 000 characters (a paste was cut at 20 000 on the user's phone), to paste into a GitHub comment. |
| Page drawing | In **tiles** of at most 2048 canvas px a side and 4 MP (`tileRects`), so the continuous views, where the whole score is one long page, are as sharp as Page view: squeezed into one 16 MP canvas they came out at 1.3 canvas px per CSS px instead of 2.6 on a phone after zooming (issue #21). Each tile draws only what reaches it (`pageDrawer`'s `part`: off-tile paths, text and pictures are skipped; `continuous-test.mjs` checks every tile against the same part drawn with nothing skipped). In pieces (`drawJobs`): about 6 ms per frame while playing, 12 ms when stopped, the tile nearest the view first, from 1500 px ahead along the reading direction and 400 px across it (at high zoom the page's sides took memory for nothing); one tile failing does not stop the others. On zoom the old drawings stay, stretched, until the tiles over them are redrawn (`standIns`), so no page goes blank. Tiles out of that range give their canvas back (iPad Safari refuses new canvases past a memory limit); a refused canvas first frees stand-ins, then is tried at half and a quarter of the resolution. `zoom-test.mjs` (CPU 4x, also `CANVAS_MB` to imitate Safari's limit, and `PHONE=` on a USB phone): 0.3.4 left the pages blank for good after a pinch on the Pixel; now never blank while zooming, sharp within 0.06 s on the Pixel and 0.7 s at CPU 4x. Drawing a whole page at once took 35-108 ms with the CPU slowed 4x and froze the playback line at every page turn; the worst frame went from 183 to 67 ms. |
| Playback cursor | Moves smoothly with the sound you hear (driven by the audio clock, corrected for the audio queued ahead). Follows playback across pages and pauses following while you scroll. After a jump while playing it waits on the target until the reports show the new sound has reached it (`holdAt`), instead of re-syncing to the first report, which still described the old place. Timeline lookups count times within 0.5 ms as reached (times arrive rounded differently; a line's first note used to fall back to the previous line's closing barline). |
| Mixer | Master volume, plus per-part volume, mute, solo and reverb send. Same solo/mute rules as desktop. Each part's saved sound, volume and mute/solo are read from the score. Volume is shown as loudness against the score's own setting (100% = as saved, twice as loud per +10 dB, 0-200%; the engine works in dB, -60 to +12, desktop's range). A slider still at its starting mark keeps the exact setting, so touching one changes nothing (it used to round, and cut parts saved at +12 dB to +10, lighting Save). Reverb sliders are behind a *Reverb* switch. |
| Swing | The score's *Swing* texts are read into each staff at load (`Score::updateSwing`, as `MasterNotation::setMasterScore`); without it only the style's swing played (issue #10). "Dream a little dream" against the desktop export: loudness over time 0.951 -> 0.990, the 10 s where swing starts 0.81 -> 0.98. |
| Speed and loop | As desktop's playback toolbar: *Speed* 10-300% in 5% steps (`mss_set_speed`: `TempoMap::setTempoMultiplier`, `updateRepeatListTempo`, playback model reload, back to the same place in the music, as `PlaybackController::setTempoMultiplier`), *Loop playback* and *Set loop marker left / right* at the play position the reader sees (the start or the end of the note or rest there, in played ticks so repeats and speed changes keep the bars; `IPlayer::setLoop`). With no markers the whole score loops; Play outside the loop starts at its beginning. Per score, for the session (a new score: 100%, no loop). Two round buttons by Mixer, Speed and Loop, each open their own panel (opening one takes over the other's Back entry; closing through history first closed the new panel). Speed shows its value when not 100%, Loop is filled while looping. The markers are drawn on the score as desktop's `LoopMarker` (a line through the system with a flag, #2456AA, placed from the playback line's timeline), and a band under the position slider marks the loop; *Clear loop markers* (`mss_clear_loop`) removes both. The Speed panel shows the tempo as desktop's toolbar does (quarter-note BPM at the play position with the speed applied, `PlaybackToolBarModel::tempo`), from `mss_tempos` (every tempo change, repeats unrolled); typing one sets the speed to match (exact, while − / + / the slider snap to 5%). A marker button waits for a tap on the score and places its marker on the tapped note (`mss_locate`: `seekAt`'s search without seeking or sounding); tapping it again or closing the panel cancels. On phones (up to 520 px) the position slider has its own row above the buttons; panels and the zoom buttons follow the bar's measured height (`--transport-h`). On the Pixel: loop wraps with no sound gaps, also at 80%. |
| Tips | A *Tip PocketScore* link on the start screen, a small heart in the top bar (phones: at the end of the score-name row; wider screens: before Save) and the README opens a Stripe Payment Link (`buy.stripe.com/3cI00jg1L7X3f1c8Zgd7q00`) in the browser. No payment code, keys or server in the app. Stripe: individual account, category software, public name and statement descriptor PocketScore / POCKETSCORE, product *Tip for PocketScore* with a customer-chosen amount (no minimum, by the owner's choice). Payment methods: PayNow (1.3%) and cards (3.4% + S$0.50; Apple/Google Pay ride on cards); Link and the rest are off. A S$0.50 card test netted -S$0.02, so the README steers people to PayNow. Worded as a tip for the app, not a donation (Stripe only allows donations for a charitable purpose). |
| Usage counter (owner only) | The owner's private count of how many people use the app, how often and for how long (the user's request, 25 Nov 2026). **Not in the app's own code as a server:** `tracker/` is a separate Cloudflare Worker with a D1 database (`worker.js`, `schema.sql`, `wrangler.toml`, `tracker/README.md` for the one-time setup). `app/src/usage.ts` sends `POST /ping` (text/plain, so no preflight; `keepalive`) with a random install id (`pocketscore.usage.id`), a random visit id, version, `app`/`tab`, and running totals of seconds in front and seconds playing, at the start (after 3 s), every 30 s in front, and as the page goes to the background; the Worker keeps the biggest totals per visit (a lost ping costs nothing) and never stores an IP, score name or file. A visit ends after 30 min away. It is **off** unless `VITE_USAGE_URL` is set when building (the dev server and the tests have none), inside the Reso preview, and when Settings' *Share anonymous usage counts* (`shareUsage`, on by default) is off; with no counter built in that switch shows off with "Not available in this copy", and the CSP's `connect-src` gains the counter's origin only when one is set (`vite.config.ts`). **Owner screen** (`usageview.ts`): seven taps within 4 s on the version line of the start screen open a full-screen dialog asking for the key; `GET /stats?range=all|24h|7d|30d|1y` needs `Authorization: Bearer <STATS_KEY>` (a Worker secret, never in the app), the key is kept in `pocketscore.owner` on that device only (*Forget key*), the chosen range and views in `pocketscore.owner.view`. **Every time is Singapore time** (`Asia/Singapore` in the screen, a fixed UTC+8 in the Worker, whatever the device's zone): columns are hourly (24 hours), daily (7 days, 1 month) or weekly from Monday (1 year), and for **All time** (the first view, issue #39, 3 Dec 2026) daily up to about four months of history and weekly after that, from the bucket of the first visit (`allTimeRange`), counted in SQL (`GROUP BY` bucket index, so no row limit), and columns before the first visit are left out. Look: dark, from the app's navy chrome and `--accent-bright`; every chart is a line over a soft area (`lineChart`: monotone curve, crosshair and marker that follow the pointer or keyboard focus, a draw-in that is skipped for reduced motion and when only the width changed), one accent colour for the one series. Layout (issue #39): a **summary** first (People, Hours used, Average per person in hours, Median session, for the range chosen: `.ou-summary`), then the *Over time* chart, then a *Details* heading and the other cards, with short captions naming the unit ("People per day") and two-line tooltips instead of paragraphs. Views: the *Over time* card's six tabs (People, New people, Visits, Time in app, Time playing, Average visit) each show their total for the range and pick what the line draws (time in seconds, minutes in quarter steps, or hours), with a table behind it; *When people use it* (hour of day or day of week); *How long visits last*; *How often people came back*; installed-vs-browser; version; *Heaviest users* (a short piece of each random id). A "person" is one install on one device. `usage-demo.mjs` shows the screen with made-up data (the same Worker code on SQLite, key `demo-key`, http://127.0.0.1:5193/) to look at in a browser without touching the real counter. `usage-test.mjs` runs the Worker's own code on SQLite and the page against it. **Owner vs others (the owner's request, 25 Nov 2026):** once the key has been accepted on a device it is kept there, and that device's heartbeats also carry it (`k`); the Worker checks it against `STATS_KEY`, sets the visit's `own = 1` and never stores the key. An install is the owner's once any of its visits carried the key, so its earlier visits count too. `/stats?who=all|others|mine` filters every figure; the screen has a tick, *Leave out my own visits*, beside the range (the Worker still also answers `who=mine`). A device is marked by opening the owner screen on it once. Database made before this: run `tracker/migrations/001-own.sql` before deploying the Worker. **All time needs the Worker deployed first** (an older Worker answers an unknown range with 7 days, and the app would then show 7 days under the All time button); it adds no table or column, so no migration. **Owner devices' playback log (the owner's request, 10 Dec 2026):** a device holding the owner's key (`pocketscore.owner`) also sends its playback log (`app/src/ownerlog.ts`, `POST /log`, a `device` line then the entries, batches of 100 every 20 s and as the app goes to the background; `PlayLog.subscribe` feeds it) to the `logs` table (`tracker/migrations/002-logs.sql`, a new table only; `UNIQUE (id, t, kind)` so a resend adds nothing; the Worker refuses any body without the right `k` with 401, stores nothing, and stops taking rows at 300 000: rows are never deleted). The log has score names (owner devices only; README says so); off in the Reso preview, with no counter built in, and with *Share anonymous usage counts* off. Read it: `npx wrangler d1 execute pocketscore-usage --remote --command "SELECT datetime(t/1000,'unixepoch','+8 hours') AS sgt, kind, detail FROM logs WHERE t > <ms> ORDER BY t"` (run in `tracker/`). Migration 002 goes on the live database before the Worker that writes to it. Test: `ownerlog-test.mjs`. A view saved before All time existed is not carried over (`VIEW_VERSION` in `pocketscore.owner.view`), so the screen opens on All time. |
| Updates | The service worker installs a new build by itself (only changed files) and takes over (`skipWaiting`, `clients.claim`). An update that could not download every file (the connection dropped, the server refused one) does not take over: `install` fails, the version in use keeps its complete copy, what was downloaded is kept for the next try, and the page says the update will be tried again (`sw-update-failed`); a first install, with nothing to lose, goes on and fills its gaps later, and so does a device with no room left (`update-fail-test.mjs`: a real service worker, two builds from a local server, the line cut mid-file). The page looks for an update on opening, on coming back (`visibilitychange`) and every 30 minutes (`reg.update()`); On `controllerchange` with no score open it reloads at once. With a score open it waits for a quiet moment (`maybeRestartForUpdate`, every 2 s): not playing, no layer but focus, no notes, tour or question; then at once if the page is hidden, else after 20 s without input. `restartForUpdate` keeps the score (a copy made in `openScore`, since the engine takes the data), view, zoom, scroll, position, speed, loop and focus in IndexedDB (`pocketscore-restart`), writes the mixer draft at once, and reloads; `reopenAfterUpdate` reopens it (seeking only once the sounds are ready: an earlier seek is lost) and deletes the copy. The yellow bar stays as a fallback. A page drawing queued for a layout with more pages is skipped (`renderPage`), which the restore's quick view change exposed. `update-restart-test.mjs` (the timing rules, and every test score back as it was) and `update-test.mjs` step 4 (a real update with a score open, from the published build). |
| Motion | Panels (mixer, speed, loop, the sound list, the notes bar, the colour palette, the question box) slide and fade in and out over 0.22 s, transforms and opacity only, in CSS: `@starting-style` animates the showing, and `transition: display … allow-discrete` keeps a panel on screen while it fades out after `hidden` is set. Browsers without these show and hide at once, as before; nothing with `prefers-reduced-motion`. |
| Focus mode | Issue #17. The ⛶ button in the top bar's icon group (hidden on the start screen) adds the `focus` class to `<html>`: the bars, zoom and panels are hidden (not closed, so they come back as they were) and the bottom bar's own Play floats bottom right. It requests full screen (`requestFullscreen`, or `webkitRequestFullscreen` on iPad Safari) except inside the Reso website; an iPhone's Safari has neither, so there only PocketScore's bars go. Focus is a layer (`openLayer`), so the phone's Back leaves it, and leaving full screen the browser's way leaves it too. A tap is on the music when it falls in a system's band (from the timeline: page, top, height, first and last note, widened by 3 spatia up and down, 10 left for clef and key, 6 right for the barline) **and** there is printed ink within a fingertip's reach on the drawn page (`nearMusic`: 1.5 spatia, 8-24 px); otherwise it leaves focus, and so does a tap on the screen around the pages (the viewer itself: far zoomed out, a continuous view is shorter than the screen and those taps never reached the pages). The bands alone kept focus on blank paper between staves and in empty bars. `focus-paper-test.mjs`: taps on blank paper and around it, judged from a screenshot, all leave; taps on printed music stay; Page view and both continuous views at 30%. Notes mode is finished first, waiting for its layer's `popstate` (otherwise that late `popstate` closed focus instead). It also starts by itself after 4 s without input (`pointerdown`, `pointermove`, `keydown`, `wheel`; not scrolling, which the page does itself) while playing, 10 s while stopped, never over a layer (panel, notes, tour) or the ask dialog, and without full screen (browsers need the reader's tap). It is off when `navigator.webdriver` is set, so automated tests aren't surprised by it; `focus-test.mjs` sets `app.testAutoFocus`. Motion uses only transforms and opacity: going in, the bars slide off their edges while the viewer rises with the top bar (no gap above the music), then the layout changes under it; coming back, the viewer is drawn where it was and glides down (FLIP) as the bars slide in. 60 fps with the CPU slowed 4x (longest frame 17 ms); none with `prefers-reduced-motion`. `scripts/focus-test.mjs`: touch on a phone and an iPad, the mouse on a desktop, and a note and the title area on every test score. |
| Preview in the Reso website | `?embed=reso` inside the NUS Resonance library (`../reso-website`, `ScorePreview.js`): the page posts `pocketscore-ready` to its parent, which answers with `{ type: "pocketscore-open", name, data }` (the `.mscz` as an ArrayBuffer, fetched there with the member's sign-in). Accepted only from the parent window at `EMBED_ORIGINS` (`VITE_EMBED_ORIGINS`, default www.nusresonance.com, nusresonance.com and localhost:3000, so a local copy of the website can use it), and opened once `engineReady`. **The website runs its own frozen copy of PocketScore** (1.0.4 until 23 Nov 2026; then 1.0.33, reso-website PR #68, merged and live) from its `public/pocketscore/` (served as `/pocketscore/index.html`, since Next.js redirects `/pocketscore/`), so releases here don't change it and it works when GitHub Pages is down; replacing it means copying a new `app/dist` there byte for byte, never through a git checkout that changes line endings, and checking every file against `precache.json` (81 MB of Vercel Hobby's 100 MB upload; the website's deploy stops above 95 MB). The website's bar around it adds Files (the `.mscz` download and the PDFs and recordings beside it in Drive); PocketScore itself is unchanged. The `embedded` class hides Open, Save, Notes, the title and the tip heart (the website's bar names the score and closes it); `MixStore(key, false)` keeps nothing. `scripts/preview-shots.mjs` screenshots and checks it with the website running locally (`npm run db:dev` and `npm run dev` there): it plays, Solo leaves one part, a part's sound changes, it is the website's frozen copy, nothing is kept, Files lists and downloads the score, and the bar fits a phone. `QUERY=` and `FILE=` pick the score (e.g. `QUERY=2002 FILE="2002 v3"`). |
| Sound per part | Any MS Basic preset, grouped as desktop's mixer menu (`MS_BASIC_PRESET_CATEGORIES`, "Choose automatically" first, "Expr." presets hidden, names as `audioSourceName`). Engine: `mss_sounds`, `mss_set_track_sound` -> `IPlayback::setInputParams`. The choice is kept in `localStorage` per score and reapplied when playback is ready. *Several parts* (a small button by the sound list's title, so the list stays uncluttered) shows chips for every part and All parts; a sound picked goes to all chosen parts, and *Each part's sound in the score* restores them. |
| Notes mode taps | With *Draw with finger* off, a finger's tap on a note plays it and moves the playback (`Annotations.fingerTapIsFree`), except with the Text tool, whose taps make text boxes. |
| Back button | Every panel and mode (Mixer, sound list, Speed, Loop, Settings, colour palette, Notes, Edit, Focus, the tour) adds a history entry, so Android's Back closes the top one instead of leaving the app. The bookkeeping is `app/src/layers.ts`, apart from `main.ts` so it runs under Node: one entry per open panel, always. A panel that closes gives an entry back whether it was the top one or not, one that opens takes one, and what is asked of the browser is worked out at the end of the app's own turn, so one panel taking another's place keeps its entry and several closing at once are one step back (one popstate). `layers-test.mjs` (Node: the app's cases and 3000 random runs against a stand-in history that goes back late), `back-entries-test.mjs` (the Mixer with a sound list, in a browser by touch), `notes-edit-switch-test.mjs`. |
| Security (issue #27) | Reviewed 16 Oct 2026. No database or server, so nothing like SQL injection; what comes from outside is the score files, the Reso website's message and files shared from other apps. Text from a score (title, part and sound names) and the reader's text boxes only ever go in as text (`textContent`), never as HTML; the preview takes a score only from the page around it on the listed origins and sends nothing back; the service worker caches only this origin's files. Hardening: a Content Security Policy in built pages (`vite.config.ts`: own scripts and WebAssembly only, pictures and fonts from the app or inside the scores, no plugins or frames), score pictures only from inside the score (`ensureImages`: data URLs; an address elsewhere would tell that server the score was opened), and text boxes in `plaintext-only` (pasted formatting or pictures never enter). `npm audit`: 0. No secrets in the code or its history. Note: every GitHub Pages site of the account shares the origin `howieyhy.github.io` (and so the stored notes); only the user's own `ip` site is there. `csp-test.mjs`. |
| Settings | The gear in the top bar's icon group opens, on phones (up to 600 px), a page of its own over the whole screen with Back at the top left (the user's request: the playback controls showing round the panel looked wrong); on wider screens a panel filling the space between the two bars, measured when it opens and on resize (`placeSettings`: a size kept from the top bar went stale on Android when only the status bar's padding changed, 1.0.15) (`.settings`, one panel at a time with the bottom sheets via `openSheet`, Back closes it). `settings.ts` keeps one set for the whole app in `localStorage` (`pocketscore.settings`; the Reso preview keeps nothing and uses the defaults, which are the behaviour before Settings existed). Keep playing (skips the pause on `visibilitychange`); metronome on at open; tap a note to hear it (`seekAt`'s `playNote`); focus by itself on/off and its two waits; full screen with the Focus button (shown off and "not available" without the Fullscreen API: iPhone); the view scores open in (`openScore` lays out straight in it via `changeView`, after `clearPages`); follow the music; keep the screen on while playing (Screen Wake Lock, asked for again on coming back; shown off where the browser has none). `settings-test.mjs`. |
| Save | One **Save** in the top bar for everything changed on a score: notes (`annotations.ts`) and mixer (`mixerstore.ts`), in `localStorage` per score (SHA-256 of the file). Nothing is saved until then; a draft is kept on every change, so closing the app loses nothing and the changes come back next time, still unsaved, with a message (iOS home-screen apps get no `beforeunload`). The only question: opening another score with unsaved changes (Save / Don't save / Cancel). Ctrl/Cmd+S. Notes saved by 0.2.x are read as saved; 0.2.1 saved mixers and 0.2.0 sound choices are carried over. A part's sound is stored only when it isn't the score's own. The score's saved master volume is read (`mss_master_volume`). |
| Mixer before Play | The audio engine starts when a score opens (the `AudioContext` starts suspended until a tap; Play or tapping a note resumes it), so the sounds load straight away. The mixer works from the moment the score is open: the engine sets each part's volume, reverb and mute/solo from the score at load (no longer when the sounds are added), so changes made before the sounds arrive are kept. Sound choices made or restored before then are applied once the sounds are loaded. |
| Metronome | Its mixer strip is muted whenever a score opens (`Session::load` resets it; desktop's metronome is off by default), and its on/off is not kept in saved settings; unmuting it turns the clicks on in the playback model (`setMetronome`), muting turns them off. Settings' *Metronome on when a score opens* unmutes it after the mixer is restored; since its on/off isn't kept, Save stays dark. |
| Typing | The *Bar* field, Speed's tempo field and note text boxes type in code, so the page holds no typing for iPadOS's Shake to Undo to offer ("Undo Typing", #30). `typing.ts`: `numberField` (a `type="text"` input; `beforeinput` default prevented, digits put in with the caret; Enter or leaving calls the field's handler once, as `change` did; focus selects all, kept through the focusing click, which in WebKit put the caret before the number; arrows step the tempo) and `textField` (the `contenteditable` text box: the browser's target range, else the selection, else the selection extended by a character, word or line, since Chrome gives no range for deletes; a hidden second line break keeps the caret on a new last line). Measured in WebKit (17 Oct 2026, `queryCommandEnabled("undo")`): nothing clears typing the browser made itself, not removing the element, a copy of it, or blurring first. Keyboard composition (e.g. Chinese) can't be prevented and is still recorded. Ctrl+Z inside a field no longer undoes typing there. `undo-typing-test.mjs`. |
| Leaving the app | `visibilitychange` to hidden pauses playback (the audio would otherwise go on in the background); coming back shows a message. The pause is silent (#29): `engine.fadeOut()` first ramps a `GainNode` between the worklet and the speaker to 0 in 30 ms, before anything else, since the pause itself drops the queued audio mid-wave (a pop, sometimes louder than the music) and lets the notes' release tails ring for about a second; the gain goes back to 1 once that pause is done and the page is shown again, and on every Play. `leave-silence-test.mjs` (the speaker through an analyser, on the audio clock): nothing from 60 ms after leaving on every test score, Play heard after coming back, the music heard while away with Keep playing on; `NOFIX=1` shows the failure without the fade. With Settings' *Keep playing* on, it doesn't pause (iOS may stop the sound anyway, which the *Interruptions* handler then reports). On Android, while playing with *Keep playing* on, a silent looping `<audio>` element (a 10 s 8-bit WAV made in the page, `media-src blob:`) plays alongside, with Media Session title and play/pause (`updateKeepAlive`): without it Android froze Chrome ~2 min after the app was left and the sound stopped (#28). Not on iOS, where Keep playing already passed. |
| Saved sounds on reopening | The `playbackReady` handler waits for the opened score's saved settings to be restored (`mixLoading`). Before, when the audio was already running, the sounds could become ready while saved settings were being put back part by part, and the sound choices queued after that were never applied (parts back on the score's sound, e.g. 6 of 9 voices of GODS on MS Basic). `reopen-test.mjs` (SLOW=1 makes the restore slow, as on a phone) lost them in 4 of 6 reopenings before, 0 after. |
| Screen fit | The app is pinned to the screen's edges (`body { position: fixed; inset: 0 }`) instead of `100dvh`, which was stale after an installed app restarted for an update (Android: bottom bar buried) and short of the screen (iPad: gap at the bottom). The bottom bar keeps the larger of its padding and the home-indicator space, not both. In the iPhone/iPad home-screen app the status bar is `black` (not `black-translucent`): with translucent, iOS 26 started the page under the status bar but kept it one status bar short (window 812 of 874 px on an iPhone) and left a light strip under the bottom bar that no CSS reaches. |
| Cursor at barlines | A bar's end point (on the barline, at the same moment as the next bar's first note) is left out of the timeline when the next bar is on the same line, so the cursor glides from the last note of a bar to the first of the next instead of stopping at the barline and jumping. |
| Interruptions | When the device stops the sound (a call, Siri, a system dialog; the `AudioContext` leaves "running"), playback pauses so the cursor stops too. The app never uses `confirm()`/`alert()` (on iPad they stop the sound); questions use its own dialog. Opening a score stops playback first. |
| Fonts | Chrome rejects MuseScore's `BravuraText.otf` (its format 4 `cmap` lacks the 0xFFFF terminator), and a page using it (Paper Hearts' page 1) was not drawn. `scripts/fix-fonts.py` (fontTools, run by `build-resources.mjs`) rewrites just that table; the mapping and every other table are unchanged, and page counts are the same. A font that still fails no longer stops a page from being drawn. |
| Offline | After the first visit, the web app opens and plays scores with no network. |
| First-time help | `firsttime.ts` decides once per device whether someone is new (issue #16): anyone with notes, mixer settings or preferences already saved counts as returning, and blocked storage too, so nobody is asked every visit. Newcomers see *Take the tour* on the start screen until they take it or open a score. The tour (`tour.ts`, issue #15) rings one control at a time with a card beside it (below, above, or inside a big area such as the score), steps for the start screen or for an open score, leaving out controls not shown in the layout; the **?** in the top bar starts it any time, Back/Escape/Skip close it, and it never starts by itself. Not in the website preview. `firsttime-test.mjs`, `tour-test.mjs` (5 sizes, each ring checked against its control, screenshots in `build/tour-shots`). |
| Install | Chrome/Edge's `beforeinstallprompt` shows an *Install PocketScore* button on the start screen. iPhone and iPad (iPadOS also passes for a Mac, so: a Mac with touch) have no prompt, so the start screen says how (*Share*, then *Add to Home Screen*) until PocketScore runs as the installed app (issue #13); the start-screen tour includes it. `install-hint-test.mjs` (iPhone, iPad, home-screen app, Mac, Android, preview). |

### Sound compared with desktop

Each of your five scores was rendered by **your installed MuseScore 4.7.5**
(command line, lossless WAV) and by this player. The two were then aligned and
compared, at 48 kHz with the metronome on, as on your desktop:

| Score | Level difference | Loudness over time (1 = same) | Spectrum (1 = same) | Timing |
| --- | --- | --- | --- | --- |
| Cheap Thrills | −0.1 dB | 0.998 | 0.986 | same length, no drift |
| I am move it | +0.3 dB | 0.993 | 0.993 | same length, no drift |
| Let It Snow | 0.0 dB | 0.921 | 0.970 | same length, no drift |
| Make me wanna smoke | 0.0 dB | 0.998 | 0.999 | same length, no drift |
| Valerie | −0.1 dB | 0.950 | 0.981 | same length, no drift |

- **The same notes, sounds, dynamics and tempo.** The level stays within ±1 dB in every half second. The remaining differences are millisecond-scale note timing: desktop's export processes audio in blocks of about 21 ms; these figures were measured with the player using blocks of under 3 ms (the app now renders in 1024-frame blocks, the same size as desktop).
- **Your command-line references match your GUI MP3 exports** (0.4 dB difference, spectrum 0.99), so they are a sound yardstick.
- **The engine version matters.** MuseScore 5.0's development engine played everything 2.1 dB louder and shaped dynamics differently, which is why the app now builds from 4.7.5.

Your desktop has the **metronome switched on**, so all your exports include the
click. "Make me wanna smoke" is saved with every part muted, so it plays only
the click, here as on desktop.

`scripts/compare-audio.mjs` repeats this comparison for any score with an
exported audio file.

### Tests

| Check | Where | Result |
| --- | --- | --- |
| Usage counter (`usage-test.mjs`): Worker refuses bad keys and ids; a visit, its seconds, a reload and a second profile counted; owner screen (7 taps, wrong and right key, forget); Settings switch off sends nothing; no counter built in does nothing | Chromium, dev server + Worker on SQLite | pass (25 Nov 2026) |
| Engine test on your 5 scores (load, draw, play, mute all = silence, solo, master volume, seek) | Node.js | 5/5 pass |
| Sound vs desktop 4.7.5 (table above) | Node.js + Chromium decoder | matches |
| Page counts vs desktop 4.7.5 | desktop `--score-meta` | 5/5 identical |
| Browser test on "I am move it": open, all 22 pages drawn, play, audio clock vs position (8.00 s vs 8.01 s), solo, seek, tap-to-seek | Chromium | pass |
| Same test | WebKit (Safari engine) on Windows | display passes; **audio not testable** in this build |
| Offline: cache, cut network, reload, open, play | Chromium, local build **and the live GitHub Pages site** | pass |
| Slow-phone simulation: play 20 s with the CPU slowed 1×, 4×, 6× (`stress-test.mjs`) | Chromium | 0 audio gaps at every rate; cursor 60 fps at 4x and 6x (0.2.0). DevTools throttling may not slow the audio worker, and this test did not catch the Pixel 9a problem |
| Android (APK 0.1.x, retired): open, play, audio clock vs position (7.99 s vs 7.91 s), audio gaps (0), mute, seek | Android 16 emulator (software graphics) | pass |
| Phone (412x915, touch, Chromium): mixer before Play, sounds loading on open, finger drawing on/off, double-tap text, palette, Back closes panels, mixer % volume (50% = -10.0 dB), Muted label, Reverb switch, sound picker, install button; Save: lights up, unsaved changes back after reopening with a message, kept after Save, question when opening another score (Cancel keeps, Don't save drops) (`mobile-test.mjs`) | Chromium | pass |
| Sounds loaded at open with the audio suspended (as iOS before a tap): tapping a note sounds it, Play plays | Chromium | pass |
| Cursor smoothness over 12 s: steady clock; Android-like clock (output timestamps in ~100 ms steps, up to 15 ms late, position reports +-60 ms); no output timestamps with `currentTime` in 100 ms steps; position reports held up to 400 ms and delivered in bursts (iPad-like) (`cursor-test.mjs`) | Chromium | 0.2.0: 0 / 57 / 119 / -; 0.2.1: 0 / 0 / 0 / 3 jumps and 7 steps back; 0.3.2: 0 / 0 / 0 / 0; score position +8.02 s per +8.00 s of audio clock (browser test), +20.02 s per +20.01 s with the CPU slowed 6x |
| Toolbars and mixer at phone, iPad mini, Air (both ways) and Pro 13 sizes (`layout-shots.mjs`, screenshots checked by eye) | Chromium | notes bar on full rows at every size; score name on its own row on phones |
| Sound change on all 4 test scores: another preset changes the sound (similarity 0.00-0.19 to the original); switching back matches the original as closely as a second take does (`headless-test.mjs`) | Node.js | pass |
| Engine with `mss_staves`, built on the second PC (Emscripten 6.0.11) vs the published 1.0.13 build: all five scores, every page's drawing, the three layouts' timelines, 20 s of audio at 48 kHz | Node.js | audio and timelines identical; pages identical, except that after other scores were opened in the same engine a few lyric hyphens on one page are drawn in another order (the same drawings) |
| Engine rebuilt with Emscripten 6.0.11, vs desktop MP3 exports in `real test musescores/audio equivalents` | Node.js + Chromium decoder | level within 0.4-1.1 dB, loudness 0.95-0.99, spectrum 0.97-0.99, no drift |
| Your tests: open, draw, play, mixer, seek | iPad (A16, iPadOS 26.6.2), web app | pass |
| Note preview: tapped note sounds (−47 dB vs silence), stops, empty space is silent (`note-preview-test.mjs`) | Node.js | pass |
| Notes: black default, draw, highlight, double-tap text, tap outside finishes it without the text moving (under 1 px), see-through while editing, palette colour, thickest pen, erase, undo, zoom; Save lights up, unsaved notes back after reopening, kept after Save, Clear, question when opening another score (`notes-test.mjs`) | Chromium | pass |
| Web app update: live 0.1.3 -> 0.2.0 downloads 11.3 MB (the rebuilt engine; unchanged files kept by content hash), shows the new version on reopening; the open app reloads itself when an update is ready; works offline after (`update-test.mjs`) | Chromium | pass |
| Android phone (Pixel 9a, Android 17, Chrome 154) over USB (`android-test.mjs`): 0.3.4 in the installed app and a tab, all six scores, 30-60 s each, also with a finger scrolling | Claude | no sound gaps while playing, 60 fps, no frame over 50 ms, the playback line never stood still over one frame. The only gaps came from **jumps while playing** (fixed after 0.3.4, see Playback self-check). Issue #4 not reproduced otherwise; next time it happens, read `app.engine.health` over USB before closing the app |
| Open picker filter on Android (`android-picker-test.mjs`, all six filters of `picker-test.html`) | Claude | Android's file picker shows every file whatever the filter (Word, zip and PDF files included, none greyed out): it knows no type for `.mscz`. The app's check after picking is what helps there (issue #7) |
| Tapping notes (`tap-precision-test.mjs`): every notehead on the first 2 pages (found in the page drawing) tapped with a phone fingertip's reach picks that note, the playback line is drawn at it, and a left loop marker at each line's first note is drawn there | Chromium, 6 scores | pass (0.3.7: markers at 2-8 of 12 line starts drawn at the end of the line before) |
| Tapping notes on the Pixel with real touch: the line lands 5 px left of the notehead, stopped and (since 0.3.8) 0.15 s after a tap while playing | Pixel 9a | pass (0.3.7 while playing: 20-34 px before the note for half a second) |
| Zoom never blanks the pages (`zoom-test.mjs`): + / − / pinch / scroll at CPU 4x, with a 256 and 128 MB canvas limit, and on the Pixel with real touch (`PHONE=`) | Chromium, Pixel 9a | pass (0.3.4 on the Pixel: blank for good after the first pinch); with tiles, 75-112 MB of canvases at the end (88 MB before) |
| Continuous views as sharp as Page view (`continuous-test.mjs`): canvas px per CSS px in every view, at the start, zoomed and scrolled; every tile matches the same part drawn with nothing skipped | Chromium (phone size), 5 scores | pass (1.0.10: 1.3-2.1 px per CSS px in the continuous views, 2.6 wanted) |
| Drag handle (`scroller-test.mjs`, real touch): shown by a finger's scroll, not by the app's; fades; dragging to 10/50/90% puts the score there (within 3%), label right, pages drawn while held, clear of the zoom box and Focus mode's play button, takes no taps while hidden; all three views | Chromium (phone size), 5 scores | pass; screenshots at phone, iPad mini, Air landscape, Pro 13 and desktop checked by eye |
| Two pages (`pagepair-test.mjs`, real touch; issue #34): choosing it starts Focus (bars gone, a line says how to get them back) and the arrow keys still turn there; two whole pages in the middle of the screen, 4-5 px apart at the fit and zoomed in; a swipe moves on one page and the view by exactly a page and the gap (1-2, 2-3, 3-4), a long fast one too, a short slow one none; the last screen is the last two pages; arrow keys, also pressed quickly; − stops at the two pages; the drag handle's label (*Pages 11-12 of 22*); playing into the right page moves nothing and into the next shows it on the left (failed at iPad size until the follow nudge kept to its screen); Settings' *a swipe turns both* (1-2, 3-4; back from an odd end or from between pairs goes to the pair before); `screen.orientation.lock("landscape")` asked on entering and let go on leaving (recorded by a stand-in: Chromium on a PC has no screen to turn); upright with the lock refused, the *Turn your device* line and still two whole pages; Page by page and Page view open on the left page | Chromium, 5 scores, phone and iPad on their sides | pass. **Not tested on a device:** whether Android really turns the screen (installed app; Chrome tab in full screen) and how it looks on an iPhone or iPad, which can't be asked to turn |
| Page by page (`pageturn-test.mjs`, real touch): one whole page and nothing of another; a swipe turns one, a long fast one too, a short slow one none; tap plays a note; − stops at the whole page; pinch zooms in with only that page showing, a finger moves around it, swiping past its edge turns and back, − returns to the whole page; arrow keys; rotation keeps the page; two-finger turn in notes mode; drag handle settles on whole pages with the right label; turns with the music; back to Page view on the same page; browser scrollbars hidden on touch | Chromium, 5 scores, phone and iPad both ways | pass |
| Pinch zoom and two-finger scroll (`pinch-test.mjs`, real touch input): the point between the fingers stays within 0.5 px during and after a pinch (9 failures on 0.3.3), the − / + buttons keep the middle, two-finger scroll in reading and notes mode follows the fingers exactly | Chromium | pass |
| Save stays dark when nothing changed (`no-change-test.mjs`): waits for sounds, mixer, sound list, touching every slider, notes mode, play/pause, tapping a note, zoom, views, reopening | Chromium, 5 scores | pass (27 failures on 0.3.3) |
| Several parts' sound at once and back (`sounds-multi-test.mjs`) | Chromium | pass |
| Self-check (`selfcheck-test.mjs`): a gap caused on purpose is detected, logged, told once, the queue grows, no further gaps | Chromium | pass |
| Buffer player vs worklet player (`chunk-player-test.mjs`, `?player=chunk`): sound, clock vs position, no gaps, Pause leaves no audible buffer scheduled (fails on a flush that forgets `stop()`), a jump while playing | Chromium (phone size), 1 score | pass for both players (17 Nov 2026; the bare URL now gets the buffer player, 23 Nov). Over Bluetooth (`android-bt-player-ab.mjs`, 23 Nov 2026): worklet bad x3, buffer player clean x3 |
| Playback log (`playlog-test.mjs`, #31): play, 10 s samples, a gap and a held-back audio clock are logged, none in steady playback; Settings' Send copies the report and the stutter notice has no report link; the log survives a reload; a full log (600 entries) stays under 15 000 characters | Chromium, 5 scores | pass |
| Typing leaves nothing to undo (`undo-typing-test.mjs`): Bar (caret, Backspace, Enter, leaving the field), tempo (Enter, letters ignored, arrow up), a text box typed, finished, edited again (Backspace, a new line, mid-line); `queryCommandEnabled("undo")` false after each; a plain input shows the check can fail | WebKit and Chromium, 1 score (the fields don't depend on the score) | pass |
| Leaving while playing is silent (`leave-silence-test.mjs`): the speaker from 60 ms after leaving, 3 times per score; Play heard and the output at full volume after coming back; Keep playing on heard while away | Chromium, 5 scores | pass (without the fade: sound after leaving on all 4 scores with sound, up to 0.54 against 0.16 playing) |
| Notes-mode taps (`notes-tap-test.mjs`): finger draws a dot with Draw with finger on; plays the note with it off (pen, highlighter, eraser), not with Text | Chromium | pass |
| Security policy (`csp-test.mjs`, built copy): all 7 scores open and every page draws, it plays (Chromium), mixer, sound list, Settings and notes work with nothing refused; a script put into the page and a picture from another address are refused; text boxes are `plaintext-only` | Chromium, WebKit 26.6 | pass |
| Go to a bar or section (`goto-test.mjs`): every score, phone and desktop: typed bar lands on its start and in view, past the end goes to the last bar, section menu only with rehearsal marks and jumps to them, the field follows the music, Page by page turns to the bar's page, still right at 50% speed | Chromium, 7 scores | pass |
| Settings (`settings-test.mjs`): the panel at phone, iPad and desktop sizes (right under the top bar and down to the bottom bar with no gap, also after the status bar's room changes while closed and while open, which fails on 1.0.15; every setting reachable), defaults as before, kept after a reload, Done / gear / Back close it, one panel at a time, tour step; then each setting's effect (leaving the app with Keep playing off and on, screen lock held and let go, tap to hear on and off, focus by itself off and after the chosen wait, follow off and on); every score opened in each of the four views with the metronome on and Save dark | Chromium, 7 scores | pass |
| Known failures, not yet looked into (15 Oct 2026, the same with and without Settings): `mobile-test` (Back closes the palette / leaves notes mode / closes the mixer), `notes-test` (choosing a colour closes the palette; Done hides the toolbar), `focus-test` (the mixer still shows in focus). All are checks that a panel has gone, perhaps made at once while it still fades out (0.22 s, since 1.0.7). `pageturn-test`, `notes-views-test` and `scroller-test` default to `I am move it edited.mscz`, which isn't on every PC: pass a score (`notes-views-test` needs that score's layout) | Chromium | open |

### Not supported or not yet checked

- **Muse Sounds and VST instruments can't play on mobile.** MuseSampler is closed-source desktop software. Such parts play with MS Basic instead, and the mixer says so for each part. None of your scores use them.
- **Text measurement isn't identical to desktop.**
  - Desktop 4.7.5 measures text with Qt (DirectWrite on Windows), which a browser doesn't have. This player uses MuseScore 5.0's FreeType font engine, written to reproduce those numbers.
  - Page counts match, but fine spacing may differ by fractions of a millimetre.
  - MuseScore 4.7's own FreeType engine (which desktop never uses) produced broken layouts, so it isn't used.
- **Not applied:** automation lanes (none of your scores have any), and the "migrate MuseScore 3 score" step desktop offers.
- **SVG pictures** in scores are not drawn.
- **No count-in, metronome button (it is in the mixer) or parts view** yet. **The score library isn't remembered** between visits.
- **The iPhone/iPad native app** needs a Mac to build. iOS is covered by the installable web app.

## How to test

**iPad / iPhone** (Safari)
1. Open **https://howieyhy.github.io/mobilemusescore/** and tap Share → **Add to Home Screen**.
2. Open PocketScore from the home screen. Wait for "Ready", then tap **Open score** and pick an `.mscz` from Files. AirDrop or save your scores to Files first.
3. Tap **Play**. The first time, it downloads the MS Basic sound font (49 MB), so use Wi-Fi.
4. Check:
   - the sound plays even with the ring/silent switch on silent;
   - the blue cursor follows the music;
   - tapping a note jumps playback there;
   - the slider seeks;
   - pinch and − / + zoom;
   - the view menu switches views;
   - in the **Mixer**: volume, M, S and reverb for each part, plus master volume.
5. Offline check: after one successful play, switch on Airplane mode, close the app fully, reopen it, open a score and play.

**Android** (Chrome)
1. Open the link above in Chrome and tap **Install PocketScore** (or the menu, *Add to Home screen*, *Install*).
2. Run the same checks, plus: drawing with a finger with *Draw with finger* on and off, double-tap
   for a text box, the phone's Back button closing the mixer and notes, changing a part's sound,
   Save, and the question when opening another score with unsaved changes.
3. With the phone on USB debugging (adb from Google's platform-tools; on one Windows PC it is in
   `D:/tools/platform-tools`, on the other in `~/tools/android-sdk/platform-tools`), `scripts/android-test.mjs` drives the phone's own Chrome over its debugging
   socket: a new tab at a local build (`npx vite preview --host --port 4173` in `app/`, then
   `adb reverse tcp:4173 tcp:4173`), or `ATTACH=1` for the installed app as the reader runs it. It measures
   gaps, frames and the playback line, also with `SCROLL=1` (a finger scrolling) and jumps while playing.
   It installs and writes nothing on the phone; a local build is its own site, so the reader's notes and
   mixers are never touched. Playwright's `launchBrowser` does not work with release Chrome (it ignores
   the command-line file) and leaves that file behind. Keep the page under test in front: a hidden tab
   is throttled (it never even said Ready).

**What to report:** the device and OS version, the score, what you did, and what happened, with a screenshot or screen recording if possible. Mention especially:
- crackles, stutters, or sound that runs slow;
- anything that looks different from desktop MuseScore.

## How it works

```
 page / app WebView                                    audio Worker
┌───────────────────────┐ Worker ┌────────────────┐ MessagePort ┌─────────────────────────────┐
│ UI: pages on canvas,  │◄──────►│ mscore.wasm    │◄───────────►│ msaudio.wasm                │
│ transport, mixer      │        │ MuseScore      │  MuseScore's │ MuseScore 4.7.5 audio:      │
│ (app/src/main.ts)     │        │ engraving +    │  audio RPC   │ FluidSynth + MS Basic.sf3,  │
│                       │        │ playback model │              │ mixer, reverb               │
└───────────────────────┘        └────────────────┘              └──────────────┬──────────────┘
                                                              1024-frame blocks │ MessagePort
                                                                 ┌──────────────▼──────────────┐
                                                                 │ AudioWorklet (audio thread) │
                                                                 │ plays from its queue        │
                                                                 └─────────────────────────────┘
```

**Why the audio engine is not in the AudioWorklet.** At first, `msaudio` ran
inside the worklet and was called for every 128-frame slice. A slow phone could
not always finish that within the slice's ~2.7 ms deadline, so the sound
stuttered. Now `msaudio-worker.js` renders 1024-frame blocks about 170 ms ahead.
While playing it keeps about 510 ms queued (24 blocks, the same on every device:
the browser's name is not asked, since an Android tablet set to desktop sites
says "Linux"), growing by eight blocks on each underrun up to about 1 s. What a
device grew to is kept (`pocketscore.queue` in localStorage, handed to the worker
as `playTarget`), so it starts there on the next visit. After Play and after a
jump the worklet waits for half the queue before sounding, and a queue that runs
dry in silence (before the first note, in a rest) is not counted as a stutter.
`scripts/worklet-burst-test.mjs` runs the worklet on a clock of its own with a
device that takes its audio in big batches. While stopped it keeps only ~85 ms
queued, so a tapped note sounds quickly. Blocks carry a flush generation, so audio rendered
before a seek is never played after it. The worklet
(`msaudio-worklet.js`) only copies from its queue.
- **Keeping the cursor in time.** The worklet reports how much audio is
  queued, and the page passes that latency to the score engine
  (`mss_set_output_latency`), which reports the position you *hear*.
- **Seek, pause and stop** flush the queue, and pause rewinds to the heard
  position.
- **Moving the cursor.** It is animated each frame from the audio clock and a
  timeline of note positions (`mss_timeline`), not from position messages. The
  clock comes from `getOutputTimestamp()`: on Android `currentTime` only moves
  when the device takes a batch of audio (about 10 times a second), and some
  devices give no output timestamp at all. So the cursor's clock runs on the
  system clock and is pulled 10% of the way toward each new audio-clock
  reading (snapping only for differences over 0.25 s). Music and clock move at
  the same rate, so position messages only set the offset between them: it
  follows the upper edge (90th percentile) of the last 0.6 s of messages,
  because late messages always look behind; it changes by at most 30% faster
  or slower per unit of time, so the cursor never goes back; seeks
  resynchronise it at once, and only an unexplained jump over 1 s snaps.
  On Play the cursor waits at the start for the audio queued ahead to reach
  the speaker (`engine.playLatency`), and the first 0.5 s of messages (made
  with the stopped queue's latency) are ignored. A stopped audio clock is
  never extrapolated.
- **Speed.** `muse_audio_engine` and FluidSynth are built with WebAssembly SIMD.
  This takes rendering of 1024-frame blocks from about 16× to about 20× real time
  on a desktop CPU.

This is the same split as upstream MuseScore's experimental web build
(`src/web`), with a light HTML UI instead of Qt.

- `engine/`: CMake build of both modules. `MSS_MUSESCORE=4.7` is the default; `5.0` is also supported.
- `engine/core/`: the `mscore` module.
  - `session.cpp` opens a score and sets up playback as MuseScore's PlaybackController does.
  - `painter.cpp` records drawing for the canvas.
  - `audiobackend47/50.cpp` hold the per-version audio API.
  - `fonts50.cpp` holds the font engine.
  - The remaining files are small Qt-free stand-ins for desktop services.
- `engine/audio/`: the `msaudio` module (upstream's `src/web/audioengine`).
- `app/`: web app (Vite + TypeScript) and service worker. (Up to 0.1.3 there was also a Capacitor Android project; Android now installs the web app from Chrome.)
- `scripts/`: build helpers, resource bundler, and the test drivers (`headless-test`, `browser-test`, `offline-test`, `android-test`, `compare-audio`).

### MuseScore code used

| Submodule | Source | Pinned at |
| --- | --- | --- |
| `third_party/musescore-4.7` | github.com/musescore/MuseScore, tag **v4.7.5** (your desktop's version) | `3654226` |
| `third_party/musescore` | your fork github.com/HowieYHY/MuseScore-Plus (5.0 dev) | `1bc6458` |
| `third_party/muse` | github.com/musescore/muse_framework (5.0 framework; its font engine is used) | `a908ba7` |
| `third_party/muse_deps` | github.com/musescore/muse_deps (5.0 build only) | `31ad619` |

Your own `../MuseScore-Plus` folder is not modified. **Changes to MuseScore's
code** are in `patches/` and are applied with `scripts/apply-patches.sh`:

- `musescore-4.7.patch`: the same Qt-leftover fixes as the 5.0 patches, plus one start-up fix.
  - The Qt leftovers are `QString` in two headers, settings storage on the web, a web-only compile error, and a stray `toQString()`.
  - The start-up fix: `audioengineconfiguration.cpp` builds its default sound-font description on first use, because initialising it at start-up depends on file order and crashed.
- `muse_framework.patch` / `musescore.patch`: the same Qt-leftover fixes for the 5.0 sources.

## Building

Requirements: Git, Python 3 with fontTools (`python -m pip install --user fonttools`), Node.js 20+, and Git Bash on Windows.

```bash
git clone --recurse-submodules <this repo> && cd <repo>
bash scripts/apply-patches.sh

# toolchain (once): CMake + Ninja from PyPI, Emscripten from github.com/emscripten-core/emsdk
# (the submodules can be fetched shallow: git submodule update --init --depth 1)
python -m pip install --user cmake ninja
git clone https://github.com/emscripten-core/emsdk.git ~/tools/emsdk
~/tools/emsdk/emsdk install latest && ~/tools/emsdk/emsdk activate latest   # Windows: emsdk.bat

# 1. MuseScore 4.7.5 engine -> WebAssembly (first build 8-20 min)
#    env.sh points emsdk at the real Python (on Windows `python3` is often the Store stub)
source scripts/env.sh
emcmake cmake -S engine -B build/wasm47 -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_VERSION_MINIMUM=3.5
cmake --build build/wasm47

# 2. web app
cd app && npm install
npm run prepare-assets      # fonts/styles from MuseScore's .qrc lists, engine, MS Basic
npm run dev                 # http://localhost:5173
npm run build               # production build + offline file list in app/dist
```

**Tests:**

```bash
node scripts/headless-test.mjs "real test musescores/I am move it(howie version).mscz"
METRONOME=1 RATE=48000 node scripts/compare-audio.mjs "real test musescores" build/reference
(cd app && npx vite --port 5180) & node scripts/browser-test.mjs <score> chromium|webkit
(cd app && npm run build && npx vite preview --port 5181) & node scripts/offline-test.mjs <score>
APP_URL=http://localhost:4173/ [SCROLL=1] [PLAY_SECONDS=30] node scripts/android-test.mjs <score>   # Chrome on a USB phone; ATTACH=1: the installed app
node scripts/android-picker-test.mjs     # Android's file picker for each Open filter (screenshots)
node scripts/mobile-test.mjs [score]     # dev server; phone-sized touch screen in Chromium
node scripts/cursor-test.mjs [score]     # dev server; cursor smoothness with Android-like audio clocks
node scripts/layout-shots.mjs [score]    # dev server; screenshots at phone and iPad sizes in build/layout
SLOW=1 node scripts/reopen-test.mjs [score] [times]   # dev server; saved sounds survive reopening (slow-device race)
node scripts/stress-test.mjs <score> 4   # dev server; CPU slowed 4x, reports audio gaps and fps
node scripts/note-preview-test.mjs <score>
node scripts/pinch-test.mjs <score>          # pinch zoom and two-finger scroll (touch)
node scripts/continuous-test.mjs <score>     # continuous views as sharp as Page view; tiles drawn right
node scripts/scroller-test.mjs <score>       # the drag handle at the score's edge (touch)
node scripts/notes-views-test.mjs <score>    # notes follow the music into every view (staff, shape)
node scripts/pdf-test.mjs [score]            # dev server or built copy; a PDF opens, draws, takes notes, page buttons
[TOUCH=1 WIDTH= HEIGHT=] node scripts/notes-align-test.mjs <score>   # notes land where drawn, every view and page
node scripts/focus-paper-test.mjs <score>    # focus: blank paper and around it leave, music stays
[WIDTH= HEIGHT=] node scripts/pageturn-test.mjs <score>   # Page by page view (touch)
[WIDTH= HEIGHT=] node scripts/pagepair-test.mjs <score>   # Two pages view (touch; a screen on its side, 915x412 by default)
node scripts/no-change-test.mjs <folder>     # Save stays dark when nothing changed
node scripts/sounds-multi-test.mjs <score>   # several parts' sound at once
node scripts/selfcheck-test.mjs <score>      # playback self-check after a gap
node scripts/playlog-test.mjs <score>        # the playback log and its report (issue #31)
node scripts/undo-typing-test.mjs [score|-] [webkit|chromium]  # typing leaves nothing to undo (issue #30)
node scripts/leave-silence-test.mjs <folder>  # leaving while playing is silent (issue #29); NOFIX=1 without the fade
node scripts/notes-tap-test.mjs <score>      # finger taps in notes mode
node scripts/settings-test.mjs [folder]      # Settings: the panel at three sizes and what each setting does
node scripts/compare-engines.mjs <old> <new>  # two engine builds: page drawings, timelines, staves, audio on every score
node scripts/goto-test.mjs [folder]          # go to a bar or section (issue #26)
node scripts/csp-test.mjs [folder]           # built copy (vite preview :4173): nothing refused by the policy; scripts and outside pictures are (Chromium, WebKit; ENGINES=)
node scripts/android-settings-test.mjs [score]    # USB phone, local build: Settings panel, full screen, sound gaps with focus on/off
node scripts/android-background-test.mjs [score]  # USB phone: Keep playing (home, screen off: turns the screen off, the phone locks; SCREEN_OFF=0 skips it, AWAY=secs), Keep the screen on; plain CDP
[CANVAS_MB=256] [PHONE=<url>] node scripts/zoom-test.mjs [score]   # pages never blank while zooming
node scripts/tap-precision-test.mjs [folder] [pages]   # tapping noteheads picks them; line and markers drawn there
# app/public/picker-test.html: try six Open filters on a device (issue #7)
node scripts/update-test.mjs build/ghpages   # installed web app updates to app/dist
node scripts/notes-test.mjs <score> chromium   # dev server
```

To make the desktop references, run your desktop MuseScore 4.7.5 with
`MuseScore4.exe -o build/reference/<name>.wav <score>.mscz`.

Browser tests store the whole app (80 MB) in a fresh browser profile. If the
system drive is nearly full, Chromium silently fails to cache the 49 MB sound
font and the update test reports a large download; set `TMP`/`TEMP` to a folder
on a drive with space.

### Trying the working copy from a phone, from anywhere (12 Dec 2026)

`node scripts/remote-test.mjs` on the PC builds the working tree (`--mode remote`, into `build/remote-dist`, so the usage counter in `.env.production` is never read and `app/dist` is untouched), serves it on 127.0.0.1:4181 and publishes it with `tailscale serve --https=8443` (the :443 route belongs to another service; leave it). The phone opens the printed `https://<pc>.<tailnet>.ts.net:8443` with the Tailscale app on and signed in to the same account; it is its own origin, so the real site's notes and settings on the phone are not touched, and https gives the audio engine and service worker. `--skip-build` reuses the last build, `--dev` serves Vite's dev server, `--cloudflare` gives a public link instead (anyone with it can open it). Ctrl+C stops the server and removes the route. The PC must stay on and awake.

## Getting it onto devices

- **iPad / iPhone: installable web app.** Safari → Share → *Add to Home Screen*.
  - It works offline after the first visit.
  - Safari only allows the audio engine on HTTPS pages. The app is published with GitHub Pages from the `gh-pages` branch; `bash scripts/deploy-pages.sh` (after `npm run build` in `app/`) publishes a new build. The script refuses a second deploy within 10 minutes of the last (`FORCE_DEPLOY=1` overrides), then waits for the live site and runs `scripts/verify-live.mjs`, which downloads every file in `precache.json` from the live site (with a throwaway query, so it reaches the origin and not a cache) and compares hash and size, and checks `index.html`'s script and style sheet exist. It exits 1 on any difference: the deploy is not done until it prints *live site OK*. Why (14 Dec 2026): GitHub Pages serves every file with `Cache-Control: max-age=600`, each on its own clock, so a phone could be handed a new `sw.js` and file list with an older `index.html`. `sw.js` now checks every download against its hash (`download()`: a wrong copy is asked for again as `file?v=<hash>`, which that cache has not seen; still wrong, the file counts as not downloaded and the update waits), and the page's log names the files that failed. `repair.js` (a file of its own: the page's policy allows no inline script) offers a **Repair** button when `main.ts`'s last line, `window.__pocketscoreStarted`, has not run 12 s after the load; Repair unregisters the service worker and deletes the `pocketscore-` caches, nothing else (`repair-test`). `gen-precache.mjs` normalises `\r+\n`: `index.html` had two `\r\r\n`, which `\r\n` alone left behind, so its hash never matched the served file.
  - This route also avoids the App Store's conflict with the GPL, and needs no Mac.
- **Android:** the same web app, installed from Chrome (*Install PocketScore*). It updates like the iPad version.
- **First download:** about 80 MB, of which MS Basic is 49 MB. Updates replace the cached copy.

## Licences

This project is **GPL-3.0-only**, because it is built from MuseScore Studio. See
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
