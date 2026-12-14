# PocketScore: notes for Claude

Read [README.md](README.md) (the short page for ordinary readers: keep it digestible, issue #43, 14 Dec 2026), [docs/USER-GUIDE.md](docs/USER-GUIDE.md) (every button and setting) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (architecture,
build, tests, status) before working here.

## Standing requirements

- The user works from several machines. Commit and push when they say the session is ending, after
  updating the README and DEVELOPMENT.md so each is one current picture, not a log.
- Their test scores are in `real test musescores/` (gitignored, copied by hand between machines),
  with desktop MP3 exports in `real test musescores/audio equivalents/`.
- **Bare minimum testing, especially for small changes** (the user's rule, 11 Nov 2026; it replaces
  "run the tests on every score" of 17 Oct). The user checks the result themselves. For a change:
  typecheck, then the one test that covers it, on one score, at one screen size. Add a second
  score or size only where the change's own logic differs there (e.g. a short score, landscape
  pages, a screen where the width and not the height sets the size), and say which and why. No
  rounds over every score or every size, and no reruns of neighbouring tests "to be safe". A wider
  run only for a foundational change (engine, file format, storage, shared layout code many views
  use), or when the user asks. Within a score, only the passages the change touches. Say in one
  line what was run, and what was left for the user to check.
- Android gets the **installable web app from Chrome** (the Capacitor project was removed in 0.2.0).
  iPad/iPhone use Safari's Add to Home Screen. One web app, one update path. Don't mention APKs in the
  README: the user was the only one who used one.
- Match desktop MuseScore 4.7.5 where there is a desktop equivalent (sound menu, sound names, mixer
  rules); read its source in `third_party/musescore-4.7` rather than guessing.
- Mixer volume is shown as loudness in % against the score's own setting (100% = as saved); the user
  asked for this over dB.
- Notes: black is the default colour; double-tap adds a text box, one tap outside finishes it and
  the text stays exactly where it was; the box being edited is outlined, never filled (no yellow);
  *Draw with finger* is a visible switch for people without a stylus; each tool has a size choice.
- **One Save for the whole score** (notes + mixer), in the top bar, kept in PocketScore on the device
  (the user chose this over writing a copy of the .mscz). Ask only when opening another score with
  unsaved changes (Save / Don't save / Cancel); no bars or prompts after each change. Keep a silent
  draft so closing the app loses nothing.
- The README must say plainly that notes stay on the device and are not in the file, so people the
  score is shared with won't see them.
- The mixer works as soon as a score is open (sounds load on open, not on Play). The metronome
  starts muted (unless Settings' *Metronome on when a score opens*) and unmuting it turns the clicks
  on. Opening a score stops playback.
- Text is sized by dragging the text box corner (no text size buttons).
- The music pauses when the app is left (another app, home screen, screen locked), and the README
  says so; nothing plays on unseen. The one exception is Settings' *Keep playing when I leave
  PocketScore*, off by default (the user asked for it, 15 Oct 2026: people listen on the go).
- **Settings** (the gear in the top bar) hold behaviour some readers want different: one set for the
  whole app, kept on the device, each default being how PocketScore behaved before (the user's
  plan, 15 Oct 2026). A setting the device can't do is shown off with "Not available…", never
  hidden or left as a switch that does nothing.
- No on-screen playback diagnostics (removed once Android was smooth); use `app.engine.stats`.
- On phones, and on tablets up to 1100 px wide (iPad portrait), the score's name sits on its own row
  above the top buttons, with only the small icons beside it, and wraps to a second line rather than
  being cut: longish names must show in full (the user, 16 Oct 2026).
- **One block of code for every platform and feature** (the user, 17 Oct 2026). Don't write code
  for one platform or one feature only (e.g. an `ANDROID` check around a fix); make the same code
  serve phones, tablets and browsers alike, with small changes only where one really needs them.
- **Don't clutter the UI, especially on mobile.** New controls that most people won't need every time
  go behind a small button or link (e.g. the sound list's *Several parts*), not as permanent rows.
- **Commits are made as `HowieYHY <177769334+HowieYHY@users.noreply.github.com>`** on every machine
  (no real name or personal email). The history was rewritten to this on 9 Oct 2026; a clone made
  before then must be reset to `origin/main` (and `build/ghpages` to `origin/gh-pages`) before
  any push, or it brings the old identities back.
- **Tips go through Stripe** (a Payment Link, opened from the start screen and the README). Call them
  tips, never donations (Stripe's rules), and keep payment code, keys and servers out of the app.
  The owner chose PayNow and cards only, and no minimum amount.
- **Issues live on GitHub** (`gh issue list`). One commit per issue, `Fixes #N` when it is verified,
  `Refs #N` when it still needs checking on the user's device (e.g. Android playback, picker filters).
- **Preview inside the Reso website** (NUS Resonance, repo `../reso-website`): members see a Preview
  button on the library's MuseScore files, which opens PocketScore embedded (`?embed=reso`) over the
  library. Playing only: play, speed, loop, mixer and views; no Open, notes, Save, title or tips, and
  nothing kept on the device. PocketScore takes a score only from the website's own page. The
  connection does not go the other way (no searching the library from PocketScore): the user's
  decision after a first version was built.
  The website serves its **own frozen copy of PocketScore** (`public/pocketscore/` there), so it
  works when this site is down; releases here don't reach it. It was 1.0.4 until 23 Nov 2026, when the user
  asked for it to be updated to 1.0.33 (PR prepared on branch `update-pocketscore-1.0.33`). Replace it with
  the build's `app/dist` copied byte for byte (never from a git checkout with line-ending conversion:
  the service worker's hashes then fail), and check every file against `precache.json`. Features for the preview's bar (e.g. Files: the `.mscz` download and
  the score's PDFs and recordings) go in the website's `ScorePreview.js`, not in PocketScore.
- **Usage counter (the owner's, 25 Nov 2026):** the owner wants to see how many people use PocketScore, how
  often and for how long, privately. It is `tracker/` (a Cloudflare Worker + D1, outside the app) plus
  `app/src/usage.ts` and the hidden screen `usageview.ts` (seven taps on the version line, then the owner's
  key). It stays off until `VITE_USAGE_URL` is built in. Keep it anonymous (random id, no IP, score names,
  files or notes), keep the owner's key out of the app and the repo, keep the reader's off switch and the
  README's plain description of it in step with what is sent, and never turn it on in the Reso preview.
  **Owner devices also send their playback log** (the owner, 10 Dec 2026, to chase bugs that can't be
  reproduced): `ownerlog.ts` -> `POST /log` -> `logs` table, only with the owner's key, never in the Reso preview,
  off with the reader's switch; the README says so plainly. Read it with `wrangler d1 execute` (`tracker/README.md`).
  **Updates must never reset the counter's data or the owner's registered devices** (the owner, 26 Nov 2026).
  The data lives in D1, outside the app: change its shape only with an additive migration in
  `tracker/migrations/` (`ALTER TABLE ... ADD COLUMN` with a default), run on the live database *before* the
  Worker that uses it; never `DROP`, `DELETE`, recreate the table, or run `schema.sql` over data. A device is
  registered by the server's `own` flag (permanent, once per install) and by two localStorage keys,
  `pocketscore.usage.id` and `pocketscore.owner`: never rename them, clear them, or add code that removes them
  (only the screen's *Forget key* and a refused key do, on purpose), and keep `usage-test`'s check that a reload
  keeps the install id and the owner mark. Before a risky database change take a copy:
  `npx wrangler d1 export pocketscore-usage --remote --output <file outside the repo>`.
- **Version numbers** (the user, 12 Dec 2026): the **second** number is for major updates, new features such as
  the composer, and every one is listed for readers. The **third** number is for small updates and back-end
  updates; only those a reader can see or use (a polish of something they already use) are listed, and a back-end
  change gets no entry. The pop-up groups entries as *New features* (`kind: "new"`, the default) and *Quality of
  life* (`kind: "polish"`), under "What's new" with "Version x.y.z · date" (`RELEASED` in `whatsnew.ts`).
  Every update that gives readers something new to use adds an entry to `FEATURES` in
  `app/src/whatsnew.ts` (the user, 7 Dec 2026), so the pop-up after the update tells them: `since` = the
  new version, a short title, and one or two plain sentences on what it is and how to use it (no jargon, no
  pictures), and the release's date in `RELEASED`. Bump `app/package.json`'s version in the same change, or it
  never shows. The pop-up leads with what is new; **at the bottom it also shows the patch notes of earlier updates** (the user, 12 Dec 2026, replacing "no look back"): the entries of earlier versions, newest first, frontend ones only (never back-end, tests or docs). Built in 1.1.1 and extended in 1.1.2 to every version back to 1.0.3 (`earlierUpdates` in `whatsnew.ts`, the old ones in `whatsnew-history.ts`): each version is a line with its number and date over a fold-away block, open by default (the user, 12 Dec 2026). Entries are grouped by `since`, so each release needs its `RELEASED` date. Keep every entry worded to be read later. Settings > Help > *Good to know*
  lists every entry as a tip list, so keep entries worded to be read later too. **Exception:** skip it when the
  update involves nothing a reader uses directly (the owner's usage counter and tracker, tests, internal fixes,
  docs); say in the commit or the reply that it was skipped and why. The pop-up and Good to know are laid out as
  NTUModGod's "What's New" (header with icon, version and date; small-caps labels; a rounded card per entry;
  a full-width button), in PocketScore's own colours (the user, 12 Dec 2026).
- **The menu** (the user's experiment, 12 Dec 2026, after NTUModGod's site): the button at the top lists **Home**
  and the open score. Home is the start page shown *over* the open score (never closing it), so the score keeps
  its place, zoom, notes and mixer; going Home pauses the music and the score's own buttons wait (`inert`). Settings
  stays on the gear. Later the Home page may hold more (the user's idea); add things to the menu and Home, not
  as extra rows on the top bar.
- **Recent scores** (the user, 12 Dec 2026): Home lists scores opened before (copies in IndexedDB, newest 12 or 50 MB, 3 shown then *Show all*, × removes), so readers needn't press Open score each time. Settings has *Remember recent scores* and *Clear*. Never in the Reso preview. The README must say plainly the copies stay on the device, nothing is sent, and the original file is never changed.
- **The README's job is to show the useful but easily missed features** (the user, 14 Dec 2026), not to be a
  manual. Every update that adds or changes something a reader can use adds it to the README's *Handy things
  you might not notice* (one short line, plain words), and to `docs/USER-GUIDE.md` in full; and the tour
  (`tourSteps` in `main.ts`) stays in step with the same features. Before finishing a feature, check all three.
  **A change to the tour's own wording is never announced in the app** (the user, 14 Dec 2026): no What's new
  entry and no version bump for it alone; the tour just shows the current text.
- **Every new or changed feature updates the tour and the README**, without being asked: a tour step
  (`tour` steps in `main.ts`) for any new control, and `docs/USER-GUIDE.md` (add to the README only if an ordinary reader needs it at a glance). The user's standing
  request (10 Oct 2026).
- **Settled tests aren't rerun** (the user's rule, 16 Oct 2026). A test that has passed 3 times in
  a row is settled and runs again only when a change touches its area, or the user reports a
  problem there. `node scripts/tests.mjs which` lists what to run and why (areas in
  `scripts/tests.json`: files, and words matched against the changed lines); after each run,
  `node scripts/tests.mjs record <test> pass|fail` (pass = only its known failures, kept in the
  ledger's note). Unsettled tests run only when the change touches their area too (the bare-minimum rule above comes first). Keep `tests.json` up to date when a test or the
  code it covers moves.
- **Never run a screen-off test myself; the user does those** (the user, 19 Oct 2026). Run phone tests
  with `SCREEN_OFF=0`. After a test round, say plainly what couldn't be tested for certain (screen off,
  iPhone/iPad, anything needing the user's own device or trip, e.g. #31 and #32) so they can test it.
- Publish with `npm run build` in `app/` then `bash scripts/deploy-pages.sh`; bump `app/package.json`'s
  version for each release (shown on the start screen and in the mixer's playback check).

- **Updates are offline first** (the user, 6 Dec 2026). If an update can't be stored completely (device out
  of storage), keep the current working version, say the update needs more storage, offer a retry, and
  leave notes and drafts untouched. Never activate a half-stored version. A reload for an update happens only
  after the drafts and the restart checkpoint were actually written (check the results, not just "no error").
- **Score opens are serialized** (`serialOpen` in `main.ts`): any new way of opening a score goes through it.
- **Demos are filmed as MP4**, not GIF (the user, 3 Nov 2026): record a Playwright run with `recordVideo`
  (a ring where each tap lands) and convert with ffmpeg; `scripts/voice-edit-test.mjs` with `VIDEO=dir` does it.
  The Claude-in-Chrome tool can only make GIFs.

## Lessons learnt

- **A new screen must be checked against every automatic behaviour** (12 Dec 2026): Home over an open score was
  tested only by tapping. Left alone, the auto-focus timer (which only asked "is a score open?") switched Focus
  on over Home, hid the top bar and left Home the wrong size, with the score showing through (the user's phone
  screenshot). Rule: a new view or state is added to the guards of every timer, key handler and automatic mode
  (`scheduleAutoFocus`, `enterFocus`, page keys), and its test leaves the screen alone long enough for them to
  fire (`menu-home-cycle-test.mjs`). Two pages starts Focus by itself by design: a test of the menu leaves
  Focus first. Place an overlay by layout offsets, not `getBoundingClientRect` (the Focus glide skews it).
- **"The sound peaks" can be the score, not the engine** (12 Dec 2026, a choir score with a saved master of +12 dB and
  a drum part at +11.3 dB): the float render peaked at +22.9 dBFS, 22 % of samples over full scale, and desktop
  MuseScore 4.7.4's own export of the same file did the same (+22.7 dBFS, 22.6 %). Rule: before suspecting the
  engine, render the score both ways and compare peak and clipped share (`scripts/peak-check.mjs`; desktop:
  `MuseScore4.exe -o out.wav score.mscz`, `peak-check.mjs --wav-stats out.wav`), then read the score's own
  `audiosettings.json` (master and part volumes).

- **`[hidden] { display: none !important }` can't be undone from the style sheet** (12 Dec 2026): showing the start
  page over an open score with `body.home #empty { display: block }` did nothing, because style.css line 474 forces
  hidden elements off. Rule: show or hide such an element with its `hidden` property, and check what a new view
  does with `getComputedStyle` before looking at screenshots. Also: the page's HTML exists before the app's code
  runs, so a test that sets a file input at once is ignored; wait for the status to say "Ready" first.

- **A test run with no server up is not a failing test, and the runner recorded it as one** (5 Dec 2026): four
  tests that need the dev server (:5180) or the built copy (:4173) were run without them, `tests.mjs run`
  recorded four "fail"s, and their settled streaks were reset until corrected by hand. Rule: before
  `tests.mjs run`, start the servers the tests name (`npx vite --port 5180 --host 127.0.0.1`; build, then
  `npx vite preview --host 127.0.0.1 --port 4173`) and check both answer; after a mis-recorded run, put the
  streaks back. A known-failure pass also needs the script's closing line (`done` in `tests.json`).
- **A write that "didn't throw" may still have failed.** `editDraft.put` returns `false`, `restartStore`
  resolves with nothing, and a full device fails a cache write quietly; the restart reloaded anyway, and the
  service worker treated a full disk as "fine". Rule: check what a storage call returns, and decide from it.

- **A test that waits for "done" doesn't prove the control did anything.** Previous/Next in Edit mode never
  moved the selection (the engine wanted `select-next-chord`, the app sent `next-chord`), and `edit-test`
  passed for two phases because it only waited for the busy flag. Rule: every control gets a check of its
  effect (the selection moved, the pitch changed), and a new test is shown to fail on the broken behaviour.

- **A close that waits for history can close the wrong thing.** Panels closed through `history.back()` and
  closed only when its popstate came; in that gap a second close (the palette's tap-away, then Notes giving way
  to Edit) went back twice, or a new mode's entry was pushed, and the late popstate closed the mode just opened:
  tapping Edit in Notes left Notes on (4 Nov 2026). Rule: `closeLayer` closes at once and ignores its own
  popstates (`ownBacks`); one mode replacing another takes its Back entry (`swapLayer`); test switches with a
  panel open on top (`notes-edit-switch-test`).

- **Touch is not mouse.** A double-tap text box worked with the mouse but vanished on a phone: after a
  finger lifts, the browser sends emulated mouse events that move focus away, and the empty box removed
  itself on blur. Cancel the pointerdown of the second tap. Rule: test touch features with real touch
  input (`Input.dispatchTouchEvent` via CDP, see `scripts/mobile-test.mjs`), not only mouse clicks.
- **Finger drawing on Android needs `touch-action: none` set before the touch starts.** With
  `pan-x pan-y`, Chrome takes the gesture for scrolling and cancels the stroke; `preventDefault` in
  `touchstart` alone is not reliable there.
- **Windows scripting:** Python's `open()` defaults to cp1252, so non-ASCII text (`·`, `…`) silently
  fails to match; always pass `encoding="utf-8"` and normalise CRLF. Long inline heredocs through the
  Bash tool can fail to parse; write the script to the scratchpad and run it.
- **emsdk on Windows** picked the Microsoft Store `python3` stub and emcc was "not found";
  `scripts/env.sh` now sets `EMSDK_PYTHON`.
- **Check layout at every device size, not one.** The notes bar looked fine on a phone and in
  landscape but wrapped Undo/Clear/Done onto their own row on iPad portrait (820 px), leaving big empty
  bands. Rule: lay toolbars out as a grid with an explicit arrangement per width range, and run
  `scripts/layout-shots.mjs` (phone, iPad mini, Air both ways, Pro 13) and look at every shot.
- **Diagnostics must be right on every device.** The playback check said "1002666.7x faster" on
  iPad because Safari's worker timer counts whole milliseconds, so a sub-millisecond block measured 0;
  on Android it showed huge numbers while stopped. Rule: measure only while it matters, over seconds,
  and when the timer is too coarse say so ("under 5%") instead of dividing by almost zero.
- **The cursor must not follow a stepped clock.** On Android the audio clock moves in ~100 ms batches
  (some devices give no output timestamp) and position reports wobble, so the cursor stuttered while
  the sound was fine. Rule: run the cursor on the system clock and pull it gently toward the audio
  clock; test with `scripts/cursor-test.mjs`, which imitates those clocks.
- **Buttons that appear on selection must not move the content.** The text box's move and delete
  buttons sat in the same row as the text, so the text jumped sideways when the box was finished.
  Rule: position such handles outside the content (absolutely), and test that the content's position
  is unchanged before and after selecting.
- **Ask what "save" covers before building it.** A mixer-only Save with a bar after every change was
  not what the user wanted: one Save for everything, asked only when leaving the score. Rule: follow
  the familiar document model (one Save, question on leaving, quiet recovery) unless told otherwise.
- **Two async steps that both touch the same state must be ordered.** Restoring saved settings and
  the engine's "sounds ready" ran side by side; when "ready" came in the middle of the restore, saved
  sound choices were dropped (6 of 9 GODS voices back on MS Basic, "randomly"). Rule: make the later
  step wait for the earlier (`mixLoading`), and reproduce races by slowing one side down in a test
  (`SLOW=1 scripts/reopen-test.mjs`), checking the test fails without the fix.
- **Per-score defaults must be reset per score.** The metronome was "muted by default" only for the
  first score: the engine's `m_metronome` was session-wide, so after unmuting it once every later
  score opened with clicks, and saved settings from older versions replayed it too. Rule: anything
  the user wants "by default" is set in `Session::load` and not restored from saved settings.
- **The device decides, not a web search.** From web reports I told the user iPadOS's photo and
  camera options could not be removed; on their iPad (0.3.2: `accept` with `.mscz` plus generic
  types, and the file input over the Open button instead of `hidden`) Open score already went straight
  to Files. Rule: say "I can't test this here, please check" rather than declaring something
  impossible from secondhand reports. Keep the input over the button, or iPadOS opens its menu
  mid-screen.
- **Never use `confirm()`/`alert()`.** On iPad a system dialog stops the sound; Clear during playback
  left the cursor running in silence. Use the app's own `ask()` dialog, pause when the
  `AudioContext` leaves "running", and never extrapolate a stopped audio clock.
- **Late messages look behind, never ahead.** On iPad the engine's position reports arrive late and
  in bursts; snapping or nudging toward each one made the cursor jerk back and forth. Rule: use the
  upper edge of recent reports, limit corrections per unit of time, and add any newly seen timing
  pattern to `scripts/cursor-test.mjs` before fixing it.
- **Chrome rejects fonts that desktop accepts.** MuseScore's BravuraText.otf fails Chrome's font
  checks, so Paper Hearts' first page (which uses it) was blank on Android, and one failed font
  blocked the whole page. Rule: `scripts/fix-fonts.py` repairs fonts at build time, page drawing
  never waits on a font that fails, and every shipped font is loaded in Chrome when fonts change.
- **A self-check can be fooled by the app's own actions.** On the Pixel the only "sound gaps" were
  jumps while playing: the queue is emptied on purpose and the first fresh block played at once ran
  dry, so the self-check grew the delay for good and told the reader the phone stuttered. Rule: after
  a deliberate flush, refill before playing (`PRIME_FRAMES`) and don't count that refill; test jumps
  as well as steady playback (`android-test.mjs`).
- **Test the phone over USB in the reader's own setting, and leave it as found.** Use the phone's
  Chrome socket (not Playwright's `launchBrowser`, which leaves a file in `/data/local/tmp`), a local
  build on its own origin so the reader's saved data is never touched, the page under test in front,
  and close only your own tabs. Ask the user not to use the phone meanwhile and tell them when it's
  free.
- **An event can be lost when its target is removed.** Pinch zoom rebuilt the pages when the first
  finger lifted; the other finger's touchend went to a removed element, the app counted a finger
  down for good, and page drawing (which waits for fingers) never ran again: blank pages after a
  zoom, "sometimes" (issue #9). Rule: never remove the element under a pointer mid-gesture (finish
  on the last finger), and never let a wait depend on one event arriving.
- **The engine's load path must make every call desktop makes.** Swing markings did nothing
  because our `Session::load` skipped `Score::updateSwing()` (desktop calls it in
  `MasterNotation::setMasterScore`). Rule: when something plays differently from desktop, compare
  our load and playback set-up with desktop's call by call before looking elsewhere.
- **Two roundings of the same time are not equal.** The timeline sent times to 0.1 ms and positions
  to 1 µs, so a note's own time read a hair before its point, and at a line's first note the lookup
  fell back to the previous line's closing barline (same time): markers and the line drawn at the
  end of the line before. Rule: compare times with a tolerance, and test every note position
  (`tap-precision-test.mjs`), not a few.
- **A device test must prove which build it ran.** The phone kept the previous build for one more
  reload (service worker), so a fix "made no difference". Rule: check a string unique to the new
  build in the loaded script before measuring.
- **After a jump, the newest report still describes the old place.** Re-syncing the line to the first
  report after a seek put it half a second before the tapped note on Android. Rule: hold on the
  target until a report reaches it.
- **A nearly full system drive breaks browser caching silently** (the 49 MB sound font was not cached,
  so the update test reported a 60 MB download). Check free space before blaming the service worker;
  run browser tests with `TMP`/`TEMP` on a drive with space.
- **A control that rounds must not change what it shows.** Volume sliders count whole percent; touching
  one re-sent the rounded value (and cut +12 dB parts to the slider's +10 dB), so Save lit up with no
  change (issue #5). Rule: until the control moves to another mark, keep the exact stored value; cover
  every source unit's range (desktop saves up to +12 dB).
- **Tests must not trust state left from before the step.** Waiting for `app.state.playbackReady`
  after opening a score passed at once on the previous score's `true`; tapping a fixed screen point
  after the view had followed the playback hit the gap between pages; the status bar coming and going
  above the score moved it mid-gesture. Rule: reset or wait for the new state, compute screen points
  just before using them, and measure layout once the status bar has settled.
- **Every long frame during playback was a page drawing.** Drawing a page at once (100+ ms on a phone)
  froze the playback line at each page turn. Rule: long main-thread work while music plays goes in
  pieces (`pageDrawer`), and `build/jank`-style measurement (long frames vs `performance.measure`)
  finds the cause before guessing.
- **Anything that opens a score by itself must wait for the engine.** A score opened automatically at
  startup reached the worker before the engine had started ("reading 'FS'"). Rule: automatic opens
  (the website preview's score) wait for `engineReady`.
- **A device test shares storage with the reader's tab on the same address.** A phone test on
  `localhost:5173` cleared the user's own test data there. Rule: a test runs on an address of its own
  (`127.0.0.1` vs `localhost`) and says so.
- **Wait for the new result, not for any result.** Checks waited for "N scores" or for page canvases,
  which the previous search or score already showed. Rule: wait for something only the new state has.

- **A phone test can stall on another tab's background work.** Connecting to the Pixel's Chrome timed
  out (even after 2 minutes) while the user's Stripe dashboard was the open tab: its service worker was
  running, and Playwright's connection waits on every target. Rule: open the test page as its own tab
  first (`adb shell am start -a android.intent.action.VIEW -d <url> com.android.chrome`), wait until
  `/json/list` shows no `service_worker`, then connect; close only the tabs at the test's address.

- **Text that changes inside a panel must not change its size.** The loop panel's hint went from two
  lines to one when a marker button was tapped; the panel, anchored to the bottom bar, shrank 17 px
  and its buttons jumped (seen by the user in a demo video, on every device). Rule: alternative
  texts share one grid cell (the tallest sets the height) and cross-fade; measure element positions
  frame by frame while clicking, at phone, iPad and desktop widths.
- **Work queued for one layout can run after the layout changed.** Reopening a score after an update
  switched it to the continuous view at once; a page drawing still queued for the page view's 6 pages
  then asked for page 5 of a 1-page layout and threw. Rule: anything queued per page checks the page
  still exists when it runs, and restores are tested by switching views immediately
  (`update-restart-test.mjs`).

- **A size observer doesn't see padding change.** The Settings panel was placed under the top bar from
  a `ResizeObserver` on it (content box). On Android the status bar's room is padding on the bar, so
  when it changed nothing was reported, and the panel hung ~60 px below the bar with the score
  showing between (user's screenshot, 1.0.15); a deliberate 8 px gap above the bottom bar looked
  like a mistake too. Rule: place a panel between the bars by measuring them when it opens (and on
  resize, `box: "border-box"`), and test by changing `--safe-t` while it is closed and while open.

- **Android paints the strip under the gesture bar from the installed app's manifest.** It was light
  grey on the Pixel. Measured over USB (15 Oct 2026): the page ends above the gesture bar
  (`innerHeight` 841 of 924, safe area bottom 0), and the installed WebAPK (read from its
  `AndroidManifest.xml`) stores `backgroundColor = #e9ecef`, the strip's exact colour; changing the
  page's own background did nothing. Chrome keeps the manifest as it was at install and refreshes
  it only by updating the WebAPK (by itself after about a day, or `chrome://webapks`, *Request
  update*). Rule: `background_color` and `theme_color` in the manifest are the colours around the
  app on Android; change them knowing installed copies follow late, and check what the installed
  copy holds (`adb pull` its APK) before guessing.

- **Chrome may never rebuild an installed app for a colour change.** The grey strip outlived the
  navy manifest by three days: Chrome checked on 17 Oct with navy live and kept the 7 Oct copy
  (`chrome://webapks`: version code 1); "Update Status: Succeeded" only meant the request was
  accepted. A reinstall fixed it (18 Oct 2026). Rule: read `chrome://webapks` (over DevTools) before
  telling the user to wait, and offer the reinstall, after checking their data shows in a normal tab.

- **Playwright tells a page it is always visible.** Connected to the Pixel's Chrome, the page said
  "visible" on the home screen and with the screen off (Playwright's focus emulation), so leaving
  the app looked like it never paused. Also `adb shell input keyevent KEYCODE_SLEEP` is ignored
  while music plays; `KEYCODE_POWER` turns the screen off. Rule: test anything about leaving the
  app over a plain DevTools connection (`android-background-test.mjs`), and record the screen state
  (`dumpsys power` mWakefulness) with each result.

- **The engine isn't in git, so each PC publishes its own.** 1.0.14 needed the engine's `mss_staves`
  (notes kept by their staff), built on the other PC; 1.0.13-1.0.19 went out from this PC with its
  9 Oct engine, so the app quietly fell back and the feature never reached the live site (found
  16 Oct 2026, comparing exports). Rule: `deploy-pages.sh` runs `check-engine.mjs`, which refuses to
  publish an engine lacking a function the app calls; after an engine change, build it on the PC
  that publishes and compare it with the live one (`compare-engines.mjs`).

- **The speed doesn't stretch pauses.** Notes are pinned to the music by their time at 100% speed,
  worked out as the time now × the speed; but MuseScore adds fermata, breath and section-break pauses
  as plain seconds at any speed, so at 50% a note after a pause landed on other music (up to 3 s off
  in GODS; found when notes-views-test ran on a score with pauses, 16 Oct 2026). Rule: never convert
  times between speeds by scaling; the engine's timeline gives each point's time at 100% (6th value).
  Run tests that involve the speed on a score with pauses.

- **Android freezes a web app that plays only through Web Audio.** With *Keep playing* on, about
  2 minutes after the app was left (home screen), Android moved all of Chrome's processes to
  "cached" and then froze them (`dumpsys activity processes`: `isFrozen=true`). The sound stopped
  while the AudioContext still said "running", no gap was counted, and on return the clock jumped
  on: "playback continues but the sound stops" (#28, 17 Oct 2026). The phone test had passed
  because it watched only the clock and gaps, for 30 s. Fixed by a silent looping `<audio>`
  element played alongside while *Keep playing* is on (`updateKeepAlive`): Chrome then shows its
  media notification, whose service keeps Chrome from being frozen. Rule: a check on sound measures
  the sound played (`app.engine.level`, with its time, since a stopped audio thread sends no new
  level), tests last longer than the device's own delays, and the cause is looked for in the
  device's process state before guessing.

- **A message shown while waiting must be taken away on every path.** Play showed "Starting
  audio…" whenever the sound was stopped, but only the app's first audio start cleared it; after
  the device or Chrome stopped the sound (here: the notification's pause, with the app in the
  background), the message stayed for good (the user saw it on the Pixel, 17 Oct 2026). Rule: a
  "…ing" message ends with what happened (cleared, or "couldn't start, tap again"), with a time
  limit; `selfcheck-test` stops the sound and checks it.

- **A test in a Chrome tab is not a test of the installed app.** The #28 fix passed every run in a
  Chrome tab, but the music still stopped in the user's installed app (17 Oct 2026): the installed
  app is its own Android task and can be treated differently. Rule: anything about leaving the
  app, notifications, the status bar or the home screen is tested in the installed app too (read
  only, the reader's data untouched), or the result says plainly it was a tab.

- **Say before every phone run whether it turns the screen off.** `android-background-test`
  presses the power key (the screen-off case), which locks the phone; the user had to unlock it
  after every run and thought something else was turning it off. Rule: name it each time, and use
  `SCREEN_OFF=0` once that case has passed.

- **Re-measure a written-down finding before building on it.** The #30 notes said removing or copying
  a finished text box cleared its typing from the undo list; measured again in WebKit, nothing did
  (17 Oct 2026), and a fix built on the note passed nothing. Rule: before building on a recorded
  measurement, rerun the smallest version of it (a few lines in a blank page), and keep a control
  in the test that shows the check can fail (`undo-typing-test`'s plain input).

- **A deploy can leave a phone on a bare page** (14 Dec 2026, the user's installed Android app: the start page with no
  script running, no version line, no recents, "frozen", for hours; the iPad was fine). GitHub Pages' servers keep every
  file 10 minutes, each on its own clock, so a phone updating just after a deploy (two within 11 minutes that evening)
  could be handed a new `sw.js` and file list with an older `index.html`; `sw.js` never checked a download against its
  hash, and `index.html` could not have passed (two `\r\r\n` survived `gen-precache`'s `\r\n` replace). The app's own log
  said only "not installed: 1 file(s) could not be downloaded". Rules: never deploy twice within 10 minutes
  (`deploy-pages.sh` refuses); a deploy is done only when `verify-live.mjs` says every file matches; every download is
  checked by hash; a failure names the file; and a page whose script does not run must offer a way out (**Repair**,
  `repair.js`). A fix for "nothing shows" must be tested with the page's real policy: my first Repair script was
  inline and the CSP blocked it (found by `repair-test`, not by reading). The cause of the one failed file on the phone
  was never proven (the log did not name it).
- **A stale `build/ghpages` rejects the publish.** The other PC published 1.0.27 and this PC's worktree
  was a commit behind, so `deploy-pages.sh` was refused at the push (19 Oct 2026). Rule: before
  publishing, `git -C build/ghpages fetch origin gh-pages && git -C build/ghpages reset --hard
  origin/gh-pages`; the script replaces every file anyway. A Pages build can also sit queued for 20+
  minutes: check `gh run list`, and the live script's hash, before saying it is live.

- **The browser's name is not the device.** The longer sound queue went only to browsers saying "Android"; a
  friend's Android tablet (Chrome asks for desktop sites there, so it says "Linux x86_64") got the short one
  and stuttered at the start of every visit, because what the queue learned was also forgotten each time, and a
  queue running dry before the first note was counted as a stutter (playback report of 5 Nov, read 12 Nov
  2026). Rule: no choice from the user agent; decide from what is measured, keep what a device has taught the
  app, and count as a stutter only sound that was cut. A device nobody here owns is imitated from its report
  (`worklet-burst-test.mjs`), and the fix is called unproven until its owner sends a new report.
- **Compare two cases in one interleaved run, never one after the other.** On the Pixel with AirPods (17 Nov 2026),
  tapping Play before the sounds loaded gave one sound gap in each of 4 rounds and waiting gave none in 4, so I
  called early Play the cause. Repeated an hour later, early Play gave 0 gaps in 8 rounds, and 12 rounds alternating
  early/waited gave 0 in both: the phone's own state had changed (swap 99% full, a camera service at 100% CPU,
  other apps playing sound). Rule: alternate the cases within one run (`ALTERNATE=1` in
  `android-bt-earlyplay-test.mjs`), record the phone's load and memory (`top`, `dumpsys meminfo`) with each run, and
  don't name a cause from a single before/after pair. The same run showed the Bluetooth side clean (AudioFlinger's
  A2DP thread and the Bluetooth quality report both at 0 underruns) when Chrome's audio buffer still ran dry.
- **When the app's counters say "fine" and the user hears crackle, believe the ear and ask the cheap questions first.**
  The Bluetooth crackle (18 Nov 2026) read clean everywhere I looked (0 gaps counted, engine load 8%, AudioFlinger
  and the Bluetooth quality report at 0 underruns), and I blamed in turn the radio link, early Play, a camera tab
  and clipping. The user's own answers (other apps clean over the same earbuds, PocketScore clean on the
  speaker) pointed at the sound path from the start. What settled it was a blind, randomised listening test of the
  paths themselves (`scripts/bt-blind-test/`): Chrome's AudioWorklet output crackled over Bluetooth even when it
  only copied memory; buffer sources did not. Rule: ask "does it happen in other apps, and on the speaker?" before
  measuring; when only the ear can tell, build a blind test with the variant hidden, random order and three
  rounds, and take the counters as a record, not a verdict.
- **A check that reads the thing under test's own bookkeeping cannot fail.** The buffer player's "silent after
  Pause" check read the level the player itself reported, which is 0 as soon as its list of scheduled chunks is
  cleared, so it passed on a player whose flush forgot to `stop()` the sources. And looking a second late
  passed it too, because the leftover audio had played out by itself. Rule: check the real object (here every
  `AudioBufferSourceNode` with sound in it, 40 ms after Pause) and show the check failing on a deliberately
  broken copy (`chunk-player-test.mjs`: 3-5 loud buffers left, against none).

- **A listening test must use the sound path that is known to be good.** The first Sound delay run played through
  the AudioWorklet, which crackles over the user's AirPods, and its loop jumps restarted the sound each time; the user
  said it was not a fair test (23 Nov 2026). Rule: when a path has a known fault, a test of something else (delay,
  sync) uses the clean one (`?player=chunk`), plays straight through with no restarts, and short segments (15 s) are enough.
- **Opening the microphone on Android Chrome changes where the sound goes.** With AirPods connected, `getUserMedia`
  switched them from music (`bt_a2dp`) to the call profile (`bt_sco`), so a loopback measured the wrong thing and found
  no clicks (23 Nov 2026). Rule: never measure Bluetooth music delay with a microphone in the same Chrome; watch the
  audio route (`dumpsys audio`, *Active communication device*) during any run that opens an input.

- **A tapped note was cut off by the move that came with it** (10 Dec 2026, from the user's phone recording:
  "the same sound chopped up and delayed", random, lasting until Play). `Session::seekAt` sounded the note and
  then seeked in the same call; in the real, asynchronous audio engine a seek to a new place flushes sound, so
  the preview was silent or a fragment, by timing. The Node test passed because everything there runs in order.
  Rule: move first, then sound (`Engine.seekAt` makes two calls; seeking to where it already is changes
  nothing); test with real touch taps on *different* notes in the browser (`tap-new-note-test.mjs`), which fails
  on the old order. The C++ should also seek before it triggers, at the next engine rebuild. Separate, not
  fixed: the stopped queue (`idleTarget` in `msaudio-worker.js`) only grows, up to ~255 ms of delay, until restart.

- **The stopped stream ran dry on the phone, and a tapped note landed on it** (12 Dec 2026, the user's playback report on
  the speaker, not Bluetooth): while stopped, the audio worker streamed silence all the time; on the phone it ran dry
  13-16 times a second (the stopped queue already at its 256 ms cap), tapped notes came out chopped or delayed, and
  pressing Play fixed it. It never happened on the PC (0 dry spells). The same dry spells, at 1-2 a second, were
  already in the log before 1.1.0. Fix (1.1.3): stopped and silent for ~1.4 s, the worker stops rendering; anything
  the score engine sends (a tapped note) wakes it and the player starts a clean run (`idle-sleep-test`, which fails on
  the old worker). Rule: don't keep a stream running for nothing; a state that only the phone shows is called unproven
  until a new report from the phone.
- **A page could stay blank until a zoom rebuilt it** (10 Dec 2026, user's phone screenshot (the device was not stated; none of the user's devices is an iPhone): page 2 empty,
  playback line drawn, taps playing notes from the unseen music; "pressing zoom gets the score to appear").
  Drawing a tile waits on the engine, fonts, pictures and canvas memory, and a tile marked "in progress" is
  never asked again; if any one of them never answers, nothing restarts it. Not reproduced (swiping at 47% on
  four scores and the canvas-limit test all drew every page), so the cause is unknown. Rule: a wait must not
  be able to last for good (cf. issue #9, "never let a wait depend on one event"): a sweep redraws a tile in view
  that stays blank for ~6 s, dropping the shared request that hung (`opsLoading`), and each attempt checks it
  is still the latest. `blank-heal-test.mjs` makes the engine ignore one page request and fails without the sweep.

### iPhone (tested by hand on 10 Oct 2026, iOS 26; it can't be automated from this PC)

- **How to test on an iPhone from Windows.** There is no USB control (no `adb` equivalent; Safari's
  inspector needs a Mac). Serve the dev server on the network (`npx vite --port 5180 --host`, iPhone
  on the same Wi-Fi at `http://192.168.1.46:5180/`) and work from the user's screenshots. Over plain
  http the audio engine (AudioWorklet) and the service worker don't run, so don't test playback that
  way. The status bar style and the manifest are read only when the app is added to the home screen:
  delete the test icon and add it again after changing them. A home-screen app has no reload; close
  it fully (swipe it away) and reopen. Ask the user to set Auto-Lock to Never while testing.
- **Measure on the device before fixing.** A light strip under the bottom bar of the home-screen app
  took three wrong fixes (a taller page, the manifest's background colour, the page's background)
  until a dev-only readout showed the numbers: screen 874, window 812, `100lvh` 874, safe area top 62.
  With `black-translucent`, iOS 26 starts the page under the status bar but keeps it one status bar
  short, and paints the rest itself, where no CSS reaches. Rule: on an iPhone, first add a dev-only
  readout (screen, window, `vh`/`lvh`/`svh`/`dvh`, safe areas, the element's box; probes use
  `box-sizing: content-box`, since the page is border-box) and decide from it. Undo a fix that makes
  things worse at once (`100lvh` pushed the buttons off the screen). Fixed with
  `apple-mobile-web-app-status-bar-style` `black`; keep it unless a device shows otherwise.
- **iOS takes the home-screen app's settings from the page as it is when Add to Home Screen is
  tapped, and keeps them.** After 1.0.3, copies added from a browser still showing the stored 1.0.2
  (the offline copy hadn't updated yet) kept the old status bar, and updating the app later didn't
  change it; re-adding from a page showing 1.0.3 did. Safari stayed on 1.0.2 for a long time because
  GitHub Pages lets browsers keep `sw.js` 10 minutes (now registered with `updateViaCache: "none"`).
  Rule: when testing a change to the status bar style, `apple-*` tags or the manifest, first check the
  page shows the new version number, then add it; tell existing users the same.
- **Each home-screen icon on an iPhone keeps its own storage.** A note saved in one PocketScore icon
  was not in a second icon added from the same site (checked on the iPhone). Rule: never advise
  re-adding the app without saying the new icon starts without notes and settings; prefer fixes
  that reach existing icons through the normal update.
- **Safari and the home-screen app are different heights.** A top gap fixed for Safari (short, with
  its bars) left a big empty band in the taller home-screen app. Rule: check both, and prefer one rule
  that works at every height (`clamp()`) to a breakpoint.
- **Write device instructions from the device.** "Tap Share" was wrong on iOS 26: Safari's bar shows
  •••, and Add to Home Screen is ••• > Share > View More, near the bottom of the list. Rule: wording
  about the phone's own buttons comes from the user's screenshots, never from memory. Browsers on the
  same iPhone differ too: Chrome's Share is beside the address (then View More, Add to Home Screen),
  and iPad Safari has Share at the top right, not under •••. So the steps are chosen per browser and
  device (`CriOS` in the user agent; iPad = `iPad` or a Mac with touch), with a general line for
  browsers nobody has checked, and the wording avoids positions that vary ("further down the list",
  not "near the bottom": on the iPad, Add to Home Screen is mid-list).
- **Look at the start screen at a real phone's height.** In Safari an iPhone shows only ~660 CSS px,
  and the zoom buttons (useless before a score is open) covered the Tip button. Rule: check the start
  screen at the visible height with the browser's bars, hide controls that do nothing yet, and keep
  the buttons above the explanatory text.
