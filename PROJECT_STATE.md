# PRAVAAH — project state (checkpoint 2 + animation update, 2026-09-14)

## Animation update — 14 Sept 2026

The working tree now differs from checkpoint 2. The older archives remain intact.

- User correction: the default 3D model is **mining**, for both the live gateway
  and recorded playback. It shows the troughed belt, coal load, loading chute,
  idlers, support legs and mining drive train. The pilot rig's measured sensor
  values and calibration still drive its motion and monitoring.
- Animation refinement: replaced the fixed coal mound with an advecting bed and
  72 stable faceted fragments following hopper/carriage/discharge paths; added
  carrying and return idler surface rotation and stronger pulley marks. All motion
  freezes together on pause, missing data or zero speed. Coal throughput is not
  measured and the viewer labels the material flow as illustrative.
- Rendering refinement: 60 fps WebGL target, 24 fps SVG fallback; stationary
  geometry remains in GPU buffers between motion frames. Selection, camera,
  texture and data changes invalidate the appropriate cached buffers.

- `web/belt-motion.js` and `web/app.js`: moving belt tread bands around the full
  loop and rotating pulley index marks, driven by fresh `belt_speed` and measured
  `beltLengthM`. Static geometry and labels are reused between animation frames
  WebGL and SVG both receive moving geometry with component IDs.
- Motion holds at zero speed, lost/invalid/stale speed, offline Hall node or a
  recording segment gap. Pause/resume affects animation only. Hidden/offscreen
  scenes stop scheduling frames; reduced-motion preference starts paused.
- The animation does not estimate shaft RPM, direction, absolute marker/splice
  position, or mechanical vibration displacement. These are illustrative marks.
- `npm run demo:recording`: plays the supplied cleaned BeltData at 1x on
  http://localhost:8812, MQTT loopback port 1884, `data/replay-animation.db`, relay
  disabled. No live database or existing gateway is replaced. Ctrl+C stops both
  processes. Playback now loops through all 78 segments continuously, retaining
  the 3-second segment/cycle gaps; the model readout shows the cycle number.
- Replay frames retain sensor values and add `playback` metadata (original
  recording time, rate). The gateway exposes it for model/report labelling;
  the recorder excludes these frames from new sensor-acquisition datasets.
- Tests: elapsed-time motion and speed scaling, invalid/stale/zero inputs, path
  continuity, real BeltData speed, both geometry variants, actual scene/controller
  caching, pause/resume, visibility, replay gaps and SVG fallback.
- Verification: recorded MQTT frames reached the isolated gateway, fresh speed
  yielded ~0.34 loops/s, and the new JS assets served successfully. Browser UI
  verification was unavailable (no connected browser); scene geometry was rendered
  directly and inspected instead. The earlier review's other alarm/security
  findings remain open.
- Automated verification passed: 62 gateway/tool tests after the animation refinement;
  the earlier 84 scene checks also passed.

---

**`CLAUDE.md` in the repo root is now the central brain** — the map, the
decision record and the known-issue register. Read that first; this file is the
append-only checkpoint log behind it.

Read this first in any new session. It records what exists, what was changed on
13 Sept, how each change was verified, what is still open, and how to return to
either checkpoint.

| Checkpoint | What it is | Archive |
|---|---|---|
| **1** (~23:00 IST) | Team's UI refresh + replay tooling, **before** the product pass | `_snapshots/2026-09-13_code-state.tar.gz` |
| **2** (~23:30 IST) | **After** the product pass described in §3 — current state | `_snapshots/2026-09-13b_code-state.tar.gz` |

---

## 1. Where things stand

| Area | State |
|---|---|
| Problem statement | SIH26008 "AI-Enabled Conveyor Belt Joint Rupture and Damage Prediction" (Ministry of Steel, Smart Automation), pitched as PRAVAAH for Indian mining. Blueprint: `C:\Users\OMEN\Downloads\SIH26008_Conveyor_Belt_Technical_Feasibility_and_Solution_Blueprint.docx` |
| Physical rig | Working bench conveyor (photo `ConveryBelt/e1fbec17-….jpg`). Live data flow confirmed working by the team. |
| Sensors on rig | 3 ESP32 USB nodes, firmware `pravaah-serial-node 0.2.2`: `esp32-vibration-01` (ADXL345), `esp32-thermal-01` (MLX90614), `esp32-marker-01` (Hall, one magnet taped on belt, 1.20 m loop). 12 / 20 channels live. |
| Coming next | Vision sensor (camera) for belt rupture / splice monitoring. |
| Dashboard | Team UI refresh (see `docs/dashboard-product-refresh.md`) **plus the product pass in §3**. |
| ML | `ML/SIH-2026` IsolationForest baseline, trained 2026-09-07 on the SAME 6 Sept recording (in-sample). Supervised fault classifier is trained on SYNTHETIC labels only — never quote its F1 as real. |
| Git | Being pushed to a team branch (14 Sept). Snapshots in §6 remain as local, git-ignored checkpoints. |

### The bench rig (from the photo)
- Small **flat-belt** conveyor: green PVC belt, aluminium profile frame, white end pulleys,
  two painted end brackets standing on the floor, right-angle gear motor on the head pulley.
- No troughed idlers, hopper, take-up, scraper, stringer legs or pull-cord.
- Gearbox label reads approx **"RATIO 7.5:1, RPM 173"**; motor tag approx **25 W, 1-ph 220 V,
  0.23 A, 1300 RPM**. Partly legible — **confirm on the real nameplates** before entering
  `gearRatio`, `driveRatedCurrentA`, `driveRatedRpm` in `server/config.js`. Measure the drive
  pulley diameter for `pulleyDiameterMm` (not entered — no values are guessed).
- IR sensor target on the rig has not been surveyed; record it.

---

## 2. Session 13 Sept — before the product pass (checkpoint 1)

1. Inspected `BeltData/2026-09-06T17-29-57.647Z-a70e3e55-cleaned-v1`: ~45 min source run,
   **1062 s retained in 78 segments**, 6,527 rows. 43 % of source rows removed (USB gaps
   4.7 + 10.3 min, unhealthy/out-of-range, last 300 s). NOT 2–3 hours.
2. Added `tools/replay-recording.js` (verbatim payloads, `ts` re-stamped to now, nodes marked
   offline + ML window flushed at each segment break; `--speed 1` whenever ML matters).
3. Added `tools/gateway-offline.js` (relay OFF, separate DB default `data/replay.db`,
   refuses `data/beltguard.db`, `--fresh` wipes it).
4. Created `ML/SIH-2026/.venv` (Python 3.14.3 + pinned requirements); `ml/predict.py --self-test` 225/225 PASS.
5. Replayed the recording: live ML == `outputs/anomaly_scores.csv`; old rules raised a false
   PLAN INSPECTION (crest 6.16 > 6.0, single frame) on the healthy run.
6. Critique produced (25 flaws) — status of each is in §4.

---

## 3. Product pass (checkpoint 1 → checkpoint 2)

### Server
| File | Change |
|---|---|
| `server/config.js` | `siteLabel: 'Pilot test rig'` (display; MQTT `site` stays `factory`), `timeZone: 'Asia/Kolkata'`; **relay OFF unless `RELAY_PUBLISH_SECRET` is set or `PRAVAAH_RELAY=1`**; CV-01 `label: 'Bench test conveyor'`, **`model: 'bench'`**; threshold **`persistSamples: 3`** |
| `server/index.js` | `persistentFindings()` + `RULE_SAMPLE`: a planned-inspection alarm needs the breach on 3 consecutive NEW samples of the rule's channel; urgent/critical (≥2× limit) fire at once; component colours still show the instantaneous metric. `applyFindings` **escalates an open alarm in place** (worse level or larger ratio; never downgrades) and stores `component` + `ratio` in evidence. Open alarms re-armed from DB at start-up (no duplicates after restart). Close clears by `value.id`. Snapshot adds `server.siteLabel`, `server.timeZone`, `geometry.model`; `componentStatus` gets `model`. |
| `server/rules.js` | Findings carry `component` and `ratio`. Thermal message: "above the IR sensor body temperature" (not "ambient"). |
| `server/schema.js` | Labels: `ambient` → "IR sensor body temperature", `temperature_delta` → "Surface above sensor body". Channel keys unchanged. |
| `server/store.js` | `updateAlarm()`; `recentAlarms()` returns `closed_by` and `close_notes` from `maintenance`. |
| `server/components.js` | `alarmBelongsTo()` — alarm matched to the part its rule MEASURED (evidence.component), family fallback for legacy rows (fixes vibration alarm lighting the IR idler spot). `BENCH_PARTS` + `componentsFor(model)`: bench roster = 8 real parts; `idlers` shown as "IR temperature spot" (group belt), `gearbox` as "Right-angle gearbox". |
| `start-pravaah.sh` | Relay status line matches the new default. |

### Frontend
| File | Change |
|---|---|
| `web/index.html` | Local fonts (`/fonts/fonts.css`); **summary cards + banner above the 3D model**; tagline removed; header **Sound on/off**; **Status report** button; **Engineering detail** toggle on channels; alarms **Open / History** tabs; "Gateway activity" → collapsed **Diagnostics**; `<dialog>` form for acknowledge/close (name, finding, notes); ML transient + agreement lines. |
| `web/app.js` | IST clock/axis/alarm times; storage wrapper; **ML status only when held 3 consecutive windows**, brief spikes shown as a note, one-line **rules-vs-ML agreement**; plain-language ML reasons; uninstalled channels folded ("Not installed on this conveyor (8)"); engineering channels hidden by default; chart min-span axis; **alarm cards**: "LEVEL: fault at part", suggested check, IST opened time, worst reading; named ack/close form (name remembered); alarm history view; **chime + pulse + tab title count** on new/escalated alarm; friendly sensor names (id underneath, firmware in tooltip), health chips named; coverage panel uses rule titles + "needs a CT / motor speed sensor"; roster/tooltip use rule titles and channel labels; 3D markers for never-seen sensors (CT, CAM, MARKER L/R) hidden unless a part is inspected; **`drawBenchRig()` bench model** (flat belt, aluminium frame, end brackets, right-angle gear motor, IR spot patch) with bench label/sensor positions and camera presets pulled in; status report wired to `readiness.js`. |
| `web/dashboard-ui.js` | New pure helpers: `axisRange`, `formatTime`, `nodeName`, `humanReason`, `sustainedML`, `RULE_TEXT`, `ruleTitle`, `ENGINEERING_CHANNELS`. |
| `web/style.css` | Appended "Product pass" block (summary above model, model height `clamp(300px,44vh,680px)`, toggles, tabs, dialog, diagnostics, alarm pulse with reduced-motion fallback). |
| `web/fonts/` | IBM Plex Sans/Mono + Noto Sans Devanagari woff2 (latin, latin-ext, devanagari; OFL 1.1) + `fonts.css`. 697 KB. |

### Tests added
- `server/components.test.js` — alarm→component mapping, legacy fallback, bench roster (4 tests).
- `tools/dashboard-helpers.test.js` — axis span, IST format, reason/node wording, sustained ML, rule text (5 tests).

### Verification (all on 13 Sept)
- `node --test server/*.test.js tools/*.test.js` → **51 / 51 pass**; `node tools/test-scene3d.js` → **84 / 84 pass**.
- Alarm end-to-end against a live gateway (hand-built MQTT frames): single spike no alarm; 3 consecutive → one planned alarm on **Head shaft bearings**; 9.0 escalates same alarm; 13.0 → urgent; smaller later breach does not downgrade; close records technician + notes; new breach after close → new alarm; restart re-arms open alarm (no duplicate) → **17 / 17 pass**.
- Browser (headless Chrome over CDP, live replay): verdict visible at 1366×768, no developer strings, IST clock, folded channels, engineering toggle, friendly names, local fonts, diagnostics collapsed, no CT/CAM/MARKER labels, alarm card wording, suggested check, tab count, pulse, bearings flagged (not IR spot), dialog close, history "by R. Sharma: adjusted", status report opens, no console errors, no external requests → **29 / 29 pass**.
- **Full healthy recording replayed (10×) through the new rules: 6,527 rows, 2 crest samples > 6.0 ingested (max 7.897), 0 rule alarms, 0 rejects.**

---

## 4. Flaw list status (the 25 from the critique)

| # | Flaw | Status |
|---|---|---|
| 1 | Verdict below the fold at 1366×768 | **Fixed** |
| 2 | 3D labels tiny/overlapping; labels for sensors not installed | **Mostly fixed** (unseen sensors hidden, bench labels placed); label text size unchanged |
| 3 | 3D model ≠ real rig | **Superseded 14 Sept** — default is `model: 'mining'` by user decision (live + playback); `model: 'bench'` still available and matches the rig |
| 4 | Developer strings on screen | **Fixed** on main views (Diagnostics keeps raw topics by design) |
| 5 | Engineering channels, NO SIGNAL rows, 8-state legend | **Mostly fixed**; legend still 8 states |
| 6 | Duplicated info, marketing tagline | **Partly** (tagline removed; condition still in card and state panel) |
| 7 | Chart autoscale exaggerates noise | **Fixed** |
| 8 | "FACTORY" / "Test conveyor 1" | **Fixed** (display names); MQTT site id unchanged |
| 9 | False alarm from desk-default crest limit | **Fixed** via persistence (limit 6.0 unchanged; set a measured limit when the rig is characterised) |
| 10 | Rules vs ML contradiction/flicker | **Fixed** (sustained ML + agreement line) |
| 11 | Alarm lights wrong component | **Fixed** |
| 12 | Open alarm keeps first value | **Fixed** (escalation) |
| 13 | "Ambient" is sensor die temperature | **Fixed** (labels + message) |
| 14 | Close via `prompt()`, anonymous | **Fixed** (named form, outcome list, notes) |
| 15 | No alarm history UI | **Fixed** |
| 16 | `readiness.js` report dead code | **Fixed** (Status report button) |
| 17 | No audible/visual alarm | **Fixed** (chime needs one click on the page first — browser rule) |
| 18 | No login / roles | **Open** (names recorded, not authenticated) |
| 19 | Commissioning = editing config.js | **Open** |
| 20 | Single conveyor, no plant overview | **Open** |
| 21 | No business KPIs | **Open** |
| 22 | English only | **Open** |
| 23 | Google Fonts from internet | **Fixed** |
| 24 | Relay on by default; open writes; MQTT/HTTP unauthenticated | **Partly** — relay OFF by default; **set `RELAY_WRITE_TOKEN` on the relay** if ever enabled; MQTT + dashboard auth still open |
| 25 | No PLC/SCADA path | **Open** |

Also still true: joint/splice sensing absent until the vision sensor lands; nameplate values
and pulley diameter not entered; ML model in-sample.

---

## 5. How to run (from this folder)

```bash
# Live rig (nodes on USB)
./start-pravaah.sh                       # macOS/Linux: gateway + serial bridge
npm start                                # gateway only (Windows: start-beltguard.bat)

# Demo / UI check on recorded data, nothing leaves the laptop
node tools/gateway-offline.js --fresh
node tools/replay-recording.js --dir BeltData/2026-09-06T17-29-57.647Z-a70e3e55-cleaned-v1 --gap 3
# open http://localhost:8811  (click once anywhere so the alarm chime is allowed)

# Tests
node --test server/*.test.js tools/*.test.js
node tools/test-scene3d.js
ML/SIH-2026/.venv/Scripts/python.exe ML/SIH-2026/ml/predict.py --self-test
```

Headless screenshots: Chrome over CDP (`--remote-debugging-port`, `Page.navigate`,
`Page.captureScreenshot`) with `ws` from node_modules. Never `--virtual-time-budget`
(starves the WebSocket). `Network.setBlockedURLs` does not block the WebSocket.
When injecting test frames during a replay, send them < 500 ms apart or real frames
interleave and the persistence rule (correctly) sees no sustained breach.
The laptop has run low on RAM (Windows killed the gateway once) — close heavy apps before a demo.

---

## 6. Reverting

```bash
cd PRAVAAH-main
# what changed since a checkpoint (use the matching fingerprint file)
while read h s t f; do [ "$(sha256sum "$f" 2>/dev/null | cut -c1-16)" = "$h" ] || echo "CHANGED: $f"; done < _snapshots/2026-09-13b_fingerprint.txt

# restore a checkpoint (overwrites files in the archive; files created later are NOT deleted)
sha256sum _snapshots/2026-09-13b_code-state.tar.gz     # compare with _snapshots/2026-09-13b_code-state.sha256
tar -xzf _snapshots/2026-09-13b_code-state.tar.gz -C .
npm install                                            # if node_modules is missing
```

- **Checkpoint 1 (before the product pass):** `_snapshots/2026-09-13_code-state.tar.gz`,
  SHA-256 `8dfbd643fae9c01bfda8e79c89f75955acfcaecab096ed590a18d777a62982ca`,
  fingerprints `_snapshots/2026-09-13_fingerprint.txt`.
  Restoring it does NOT delete files added later: remove `web/fonts/`,
  `server/components.test.js`, `tools/dashboard-helpers.test.js` by hand if you need an exact match.
- **Checkpoint 2 (current):** `_snapshots/2026-09-13b_code-state.tar.gz`, hash in
  `_snapshots/2026-09-13b_code-state.sha256`, fingerprints `_snapshots/2026-09-13b_fingerprint.txt`.

Archives exclude `node_modules`, `ML/SIH-2026/.venv`, `__pycache__`, `BeltData/`, `data/`,
`ConveryBelt/`, `_snapshots/`.

---

## 7. Open decisions for the team
- Next items from §4 (login/roles, settings screen, plant overview, KPIs, Hindi, MQTT/HTTP auth, SCADA).
- Confirm nameplate values and measure the pulley diameter; survey the IR sensor target.
- Measure the rig's healthy crest/RMS distribution and set `vibrationCrest` / `vibrationRmsG` from it.
- Decided 14 Sept: `model: 'mining'` is the default. Switch CV-01 to `model: 'bench'` in `server/config.js` if a demo must show the actual rig.
- Vision sensor: camera model, mount point, `edge/vision_node.py` path.

---

## 8. 2026-09-18 — joint rupture detection: seam open area (vision → rules → alarm)

**What changed**
- `server/schema.js`: new joint channel `seam_open_area` (unit W², range 0–20). Near-black
  pixels in the belt band ÷ belt_width_px². Dimensionless; not bounded by 1.
- `server/store.js`: `joint_pass` now gains missing channel columns on start (mirrors the
  telemetry migration). Verified on a copy of the live `data/beltguard.db`: column added,
  3,026 passes intact, insert works.
- `server/rules.js`: `seam_opening` (ABSOLUTE limit `seamOpenAreaLimit`, not baseline-relative —
  a sound joint reads ~0.4 and ratios against that fire on noise) and `seam_growth` (trend over
  passes; gate is the fit's own 2×stderr noise floor, slope must be positive; measurable
  widening is urgent, like `crack_growth`).
- `server/index.js`: vision `seam_open_area` is dropped (logged as a reject) unless the belt is
  `steady`. The same open joint read 0.052 stopped vs 0.020 running (area-fraction metric) —
  motion blur lightens the gap — so the limit only means something at one operating state.
  Needs `belt_speed`; with no speed sensor the state is `unknown` and the channel never enters.
- `server/config.js`: `seamOpenAreaLimit: 0.7`, measured on the UVC mount (repaired 0.39–0.43,
  damaged 1.13–1.32 running). Per-mount, like every absolute limit.
- `web/dashboard-ui.js` / `web/app.js`: operator wording for both rules; drawer readout.
- `edge/vision_node.py` 0.2.0: `seam_open_area()`; `--belt-band TOP:BOTTOM` (REQUIRED for the
  channel — the automatic edge search locked onto the frame rail by 244–606 px on real frames,
  so an auto band is a made-up number; `--calibrate` now prints the rows to use); edge search
  for `belt_offset` confined near the band; `--min-focus` default 8.0 on the belt band (old 60
  dropped every frame of this dark belt; sharp frames score 9.7–20); `--gap-black 70`.
- Tests: `server/rules.test.js` (4), `server/store.test.js` (1, legacy-DB migration),
  `tools/dashboard-helpers.test.js` (+1). Suites: 77 gateway/tool, 49 relay, 84 scene3d — all pass.

**Evidence** `ConveryBelt/images/staple-joint/` (untracked): damaged stopped, damaged running,
repaired running, each with NOTES.md. Camera moved between damaged and repaired sets.

**What did NOT work, so nobody retries it**
- Staple COUNTING: 7–10 on twelve identical frames of a stopped belt (truth 10), 0–2 running.
- Localised seam windows: seam localisation fails on smeared frames (half returned 0).
- Darkness thresholds relative to belt brightness: count shadows; all overlapped.
- Gap unevenness (std/mean): ill-conditioned near zero; repaired scored *more* uneven.
- "No motion blur" (first measurement): wrong metric (gradient-peak width floors at 1 px).
  Real smear is ~1 mm at ~300 mm/s (shutter ~1/250–1/330 s).

**Hardware/rig facts learned**
- `pravaah_serial_node.ino` emits only `kind:"telemetry"`; it never sends a per-lap joint event,
  so the bridge's joint branch is dead on this rig and the magnet cannot trigger the camera.
  Pass identity for the vision node is the ArUco tag (planned 20 mm) — not bonded yet, so the
  node cannot publish on this belt until it is.
- Belt speed from joint-pass period: 409 (6 Sept) → 348 → 319 → 306 mm/s with the damaged
  joint, back to 413 after repair. Suggestive, confounded by re-tensioning. Hall sensor should
  settle it. No camera-derived speed went into config.
- `CAP_PROP_EXPOSURE` (and gain/focus) is a no-op through AVFoundation on the UVC camera and
  the iPhone; `--exposure` does nothing on macOS. Only more light shortens the shutter.
- Belt width is still an ASSUMED 62 mm (template tracking). Never measured with calipers.

**Still open**
- Bond the ArUco tag; measure belt width; Hall-sensor speed cross-check; graded damage series
  from one fixed mount to calibrate `seamOpenAreaLimit` beyond one joint / one repair;
  marker pairs straddling the seam to light up `marker_drift` / `marker_asymmetry` (elongation).
- CLAUDE.md still says 64 gateway/tool tests; it is 77 (left alone: CLAUDE.md has an
  unrelated uncommitted edit from another session).

### 8a. Same day, later — backlit seam imaging
User fitted an LED strip inside the loop. `vision_node.py --backlit` counts pixels whose
brightest channel exceeds `--gap-bright` (240) in the band; passes are held open for
`--pass-window-s` (0.6) and the PEAK is published with the peak frame as evidence, because the
seam saturates for only 1-3 frames as it crosses the strip and the tag frame is usually not
the lit one. Sound joint: per-pass peak 0.0018-0.0052 W², between passes 0.0001.
`seamOpenAreaLimit` now 0.02 (sensitivity choice, x3.8 over sound; front-lit value 0.7 kept
in the comment). Trap found and documented: the strip visible past the belt edge during the
pass read 0.045 and looked like a peak - keep the strip inside the edges and inset the band.
Evidence: `ConveryBelt/images/staple-joint/2026-09-18-repaired-backlit/NOTES.md`.
Still no damaged frames in the backlit configuration.
Glare check (front-lit repaired frames): belt saturates to 255 with 0.046-0.086 W² above 240 -
a bright front lamp would trip the backlit rule on a sound joint. Node now measures a
"backlit floor" (median transmitted area over frames with no pass open) and warns above
0.001 W². Front light, if used for the tag, must be dim enough that the belt never saturates.

### 8b. 2026-09-18 ~03:10 IST — the stapled joint RUPTURED, and was captured backlit
The joint parted while running with the LED strip fitted (LED had been switched off for
a while, so the run-to-failure recorder was not yet started - the recorder exists at
`edge/overnight_recorder.py`, tested, not yet used for a full night). Two lossless frames
and NOTES.md in `ConveryBelt/images/staple-joint/2026-09-18-ruptured-backlit/`.
Numbers: band 380:840 read 0.0015 (LOWER than a sound pass); whole frame below the strip
read 0.020 W² vs 0.004-0.007 for sound seam peaks. The belt sagged ~300 rows, so the
light left the band. Lesson written into the recorder: log a whole-frame area too, and
flag band-brightness shifts as `belt_geometry_changed`. Whole-frame is robust to belt
movement but not to strip overhang; both numbers are logged. Front-lit reference frame of
the rupture geometry: requested, pending.

### 8c. 03:35 IST — overnight run-to-failure recording LAUNCHED
`edge/overnight_recorder.py` running as PID in `ConveryBelt/overnight/2026-09-18/recorder.pid`
under `caffeinate -i -s`, 11 h, band 380:840. The belt has TWO stapled seams ~16 mm apart
crossing the strip together; the recorder splits each pass into saturated column groups
(`seam1` = already-open joint, x≈962, continuity 1.00; `seam2` = appears when the other
joint opens) plus the intact joint's dim pinpoints (`dim_*`, x≈1112, continuity 0.12).
Events `second_seam_saturated/continuous/alarm` mark the second joint's rupture. Bloom of
the open bar at the dim level had to be excluded by column-span overlap, not centre
distance (bug found and fixed in the smoke test). Morning checklist in the run's README.md.
Final overnight launch 03:49:35 IST, PID in `ConveryBelt/overnight/2026-09-18/recorder.pid`.
Lessons baked into `edge/overnight_recorder.py` tonight, each found by testing on the live
belt: (1) an open joint keeps light in view for most of a lap, so passes must be local maxima
with a hold (2.0 s for a 2.8 s lap), not lit/unlit thresholds; (2) the moving bar throws
saturated fragments a few px away - seam1 is the LARGEST group, a second seam must be >= 110 px
away; (3) that comparison must be within ONE frame, since the belt moves ~12 px/frame;
(4) events need size gates (a 76 px speck fired "continuous"); (5) the intact seam's pinpoints
are not resolvable at speed next to a bright bar - its rupture shows as seam2. Process lesson:
an edit script failed its anchor assertion before its single write at the end, so nothing was
written while the compile and test "passed" on the old code - verify edits by grep before
trusting a test. Earlier launches (03:35, 03:48) left rows in the run's CSVs; the run README
says which to ignore.

### 8d. 04:16:31 IST — the belt failed; run-to-failure data captured
575 laps of the open joint, 27 min, then failure. The light signature was FLAT (area 0.055
→ 0.051, continuity 0.72 → 0.72); the precursor was the lap period stretching 2.84 → 5.71 s
over the final ~15 s with the joint position wandering. The intact joint never opened. The
post-04:29 readings are the bare strip after the user handled the rig. Analysis in the run's
README. Design consequence: Hall-period variance is the rupture indicator to trust; the seam
measurement confirms and gives the evidence frame. Recorder stopped 04:34.

### 8e. 2026-09-21 — documented and saved
Consolidated write-up: `docs/joint-vision-backlit.md` (measurement definition, all result
tables, the failure analysis, what did not work, rig facts, how to run, limits, evidence
index, next steps). `CLAUDE.md` brought current: map rows for `edge/` and `ConveryBelt/`,
test count 77, a "Joint vision" decision section, KI-7 (no pass identity on the bench: no
ArUco tag, firmware emits no joint event), KI-8 (`--exposure` no-op on macOS), KI-9
(`seamOpenAreaLimit` is a sensitivity choice, per mount). Evidence: `SHA256SUMS` for
`ConveryBelt/images/staple-joint/` and `ConveryBelt/overnight/2026-09-18/`; frames stay
local (~150 MB), notes/CSVs tracked, `light.csv` tracked gzipped (1.1 MB). `.gitignore` now
keeps the GPS-bearing iPhone media and the frames out of git. A stray duplicate
`PROJECT_STATE.md` inside the overnight folder (from a relative-path slip on the night) was
removed after confirming its text is in this file. Suites: 77 / 49 / 84 pass.

## 9. 2026-09-21 — repaired belt and presentation vision chapter

The user reports that the conveyor belt has been fixed and is running again.
The earlier instruction to re-splice it is complete per that report. Belt width,
post-repair calibration, and camera pass identity are still unverified.

Extended the existing 60-second presentation animation to 90 seconds, keeping
the first 55 seconds' sensor-tour structure. Added a 30-second vision chapter:
camera/backlight cutaway, bright-pixel mask and width² normalisation, peak over
0.6 seconds, steady-speed acceptance, mount-specific opening alarm and peak
image evidence. Widening requires 10+ passes above measurement noise. The
separate recorded-results panel quotes the 18 Sept lap periods and flat seam
area; Hall-period detection is explicitly a proposed next step.

Example frames and readings remain fenced in `web/demo-mode.js`; drawing is in
`web/demo-vision.js`, with CSS in `web/demo-mode.css`. The vision example does
not inject a new ML input or publish any sample. The old demo's severity ladder
was corrected to match the real gateway (1× planned, 2× urgent); ML CRITICAL
remains its own verdict. Belt-cycle units and the bearing/IR-spot alert wording
were clarified. The presentation keeps the simulated-data marker and states
that live camera pass triggering on the bench is still pending.

Recorder improvements: `--out`, unique frame directories, correct sampling for
`--fps`, and replacement of final MP4 only after a successful encode. Vision
exports go to `demo-output/vision-2026-09-21/`; the old 60-second MP4s remain in
the parent folder. Browser screenshots: `demo-output/vision-review/`.

Verification: 81 gateway/tool tests, 49 relay tests, 84 scene checks passed.
`tools/check-demo.js` checked both 1920×1080 layouts, scene bounds, repeated
frames after seeking backwards, no browser errors, normal-dashboard isolation
and unchanged gateway sample/pass counts. Used a separate loopback gateway
on HTTP 8813 / MQTT 1885, relay disabled, database `demo-output/vision-preview.db`.
Both exports were decoded without errors and verified at 90.000 s,
1920×1080, H.264/yuv420p, 30 fps, 2,700 frames each. Encoded vision scenes were
visually inspected. A separate 1 fps recorder check also retained the 90.000 s
duration. The temporary offline preview gateway was stopped after export.

## 10. 2026-09-21 — rebuilt 45-second jury film

The user requested a full rebuild for a three-minute presentation: a 45-second
animation with their voiceover, plus a real conveyor demonstration. Answered
the LED-versus-laser question first: retain broad LED backlighting for the
implemented transmitted-light area metric; a laser line would require a
different measurement pipeline and calibration.

Rebuilt the film as sense → inspect → detect → act → recorded experiment →
working-prototype handoff. The mining twin now has a visible camera, bracket,
LED and three sensor housings from frame zero. All are presentation-only
geometry in `web/demo-hardware.js`; the normal dashboard is unchanged. A
labelled inspection-station cutaway reveals the camera's optical path without
the frame obscuring it. Sensor labels project from the actual 3D anchor points.

Four compact cards display readings, units, trends and limits. The optical
panel transforms the synthetic peak image into its counted mask, describes
width-squared normalisation and the 0.6-second pass window, holds comparisons
while speed changes, then shows an opening alert and image evidence. ML remains
a separate sensor-baseline score. The historical chart is distinctly labelled;
pilot vision triggering and speed-regularity validation remain pending.

`web/demo-presentation.js` now owns composition and camera moves; the obsolete
90-second `web/demo-vision.js` drawing module was removed. Examples remain in
`web/demo-mode.js`, with a permanent simulated-data chip. Belt position and
camera moves are pure in video time. Output directory:
`demo-output/jury-45s-2026-09-21/`; previous 60- and 90-second MP4s preserved.
`docs/presentation-45s.md` includes a 99-word timed voiceover and a three-minute
running order reserving 80 seconds for the actual rig.

Verification: 83 gateway/tool tests, 49 relay tests and 84 scene checks pass.
Browser QA passes both layouts, including frame-zero camera presence, bounds,
steady-speed gating, deterministic forward/backward seeking, no browser errors
and unchanged gateway sample/pass counts. Reviewed opening, zoom, mask, alert,
evidence and closing frames at 1920×1080. The isolated preview uses HTTP 8813 /
MQTT 1885, relay disabled, database `demo-output/jury-preview.db`.

Final MP4 verified by ffprobe and a complete error-free decode: 45.000 seconds,
1,350 frames, 1920×1080, 30 fps, H.264/yuv420p, 5,681,203 bytes, no audio.
Six encoded scenes were extracted to `preview.jpg` and visually inspected.
The temporary preview gateway was stopped after export.

## 11. 2026-09-21 — film revision: visible sensors and matched inspection reveal

User review identified an abrupt cutaway at 11–12 seconds and Hall/IR callouts
that appeared to point at nothing. Asset audit confirmed custom procedural
geometry plus the existing WebGL renderer, not a Blender/GLTF source. Preserved
the previous MP4 and saved the prior presentation source under the new output
directory. Wrote `docs/film-shot-plan.md` before implementing the revised edit.

The root causes were a one-frame geometry filter switch at 11.2 s and sensor
housings mounted behind the machine from the chosen camera angle. Hall and IR
now have near-side bodies, brackets, connectors/cables and visible front-face
anchors. Vibration mounting was clarified too. Callout placement chooses a
visible surface of its component using the actual depth-tested scene, then
checks it again during browser QA. Label collisions were corrected.

`web/demo-compositor.js` renders complete and isolated views with identical
camera and belt phase, and dissolves only the surrounding context over
10.7–11.6 s; it restores context over 22.6–23.7 s. The camera moves through
actual 3D space with eased dolly/orbit/tilt. The detail angle shows the LED's
illuminated diffuser and emitter elements. A return-belt callout and explicit
frame-hidden label explain the cutaway. The new studio-lighting option in
`scene3d.js` affects presentation faces only, preserving the operator view.

Added `tools/render-demo-shots.js`: eight named PNG sequences and per-shot
H.264 clips, source hashes, selected-shot rerendering and compatible-shot
assembly. Reviewed a complete 960×540 / 12 fps rough cut through representative
stills and dense transition contact sheets before starting the 1080p master.
Master output: `demo-output/jury-45s-v2-2026-09-21/`. Voiceover remains 99 words
and the film remains 45 seconds. No generative images/videos were used.

Verification before final encode: 85 gateway/tool tests, 49 relay tests and
84 scene checks pass. Both browser layouts pass bounds, callout depth/visibility,
label collision, acquisition gate, out-of-order seeking and gateway-isolation
checks. Chrome sometimes differs by two single-level text-edge color channels;
the pixel comparison permits at most 32 channels at ±1 across the entire frame,
rejecting any larger difference. Preview gateway: loopback HTTP 8813 / MQTT
1885, relay disabled, database `demo-output/jury-v2-preview.db`.

Final master `pravaah-45s-refined.mp4` passed ffprobe frame counting and a
complete error-free decode: 45.000 seconds, 1,350 frames, 1920×1080, 30 fps,
H.264/yuv420p, 6,915,497 bytes, no audio. Reviewed encoded master frames from
the hero, context dissolve, illuminated inspection station, measured mask,
action, recorded experiment and ending in `final-contact-sheet.jpg`. Also
reviewed the full-resolution inspection reveal in `reveal-contact-sheet.jpg`.
The seven-second inspection preview contains 210 frames with the same format.
The temporary preview gateway was stopped after verification.

## 12. 2026-09-21 — generated alarm reaches an operator

The user requested a brief UI overlay showing alert generation and how it
reaches a person. Inspected gateway alarm broadcasts, the connected mobile
store, Android notification delivery and tap-to-open alarm routing before
authoring. The notification path exists, with connected Android monitoring
enabled; the film does not enable the relay or send actual notifications.

Reworked only the action content within the existing 29–36 second scene:
generated alarm with joint/values/retained image → animated delivery path →
operator notification. The notification contains severity, joint and measured
area/limit, with a tap-to-open cue and acknowledgement pending. It is a
simplified illustration, not a physical-phone capture. No image attachment,
acknowledged human response or measured delivery latency is claimed. All
readings still originate in the permitted `demo-mode.js` simulation fence.

The 45-second camera path and sensor/reveal fixes are preserved. Updated
`docs/film-shot-plan.md` before editing, then revised the 29–36 s voiceover line.
Output is `demo-output/jury-45s-v3-alert-2026-09-21/`, with previous presentation
source backed up in `source-before/`; v2 and earlier MP4s remain intact.

Pre-render checks: 85 gateway/tool tests, 49 relay tests and 84 scene checks
passed. Extended browser QA checks the notification entry/hold, actual values,
acknowledgement-pending status, panel spacing, visibility outside the action
scene and deterministic backward seeking. Both layouts passed with unchanged
gateway data and no browser errors. Preview gateway uses loopback HTTP 8813 /
MQTT 1885, relay disabled, database `demo-output/jury-v3-preview.db`.

## 13. 2026-09-21 — spatial alert handoff replaces static card swap

The user rejected the v3 alert as bland during its full-film render. Stopped
that renderer; kept its seven-second preview and completed shot intermediates.
Updated the shot plan, preserved v3 source, and rebuilt the action shot with
`web/demo-alert.js`: a source pulse attached to the projected camera station,
a travelling event through a dimensional gateway, and a phone that moves in,
rotates towards the viewer and receives a raised notification. Gateway/phone
use separate CSS 3D surfaces; the actual conveyor camera dollies back/left.
Telemetry cards fade away to leave space for the handoff and measured evidence.

The 45-second runtime and voiceover remain unchanged from v3. Notification
content follows the implemented connected-Android monitoring flow, with no
real sends, image attachment, human acknowledgement or latency guarantee.
The rendered hold retains acknowledgement-pending wording. The new module is
included in shot source hashes, preventing mixed-revision assembly.

Output: `demo-output/jury-45s-v4-motion-2026-09-21/`. Preview stills confirmed
framing, depth, readable final phone content and the source-to-phone route.
Both browser layouts passed visibility, bounds, collisions, measured content,
3D phone rotation, source attachment and out-of-order seeking. Gateway data
remained unchanged. All 85 gateway/tool tests, 49 relay tests and 84 scene
checks passed. The isolated v3 preview gateway remains in use for this render.

The revised action preview passed a full decode and ffprobe frame counting:
7.000 seconds, 210 frames, 1920×1080, H.264/yuv420p, 30 fps, no audio.
Reviewed its dense half-second contact sheet for the source pulse, travelling
event, changing phone perspective, notification arrival and final reading hold.

Final v4 master passed frame counting and a complete error-free decode:
45.000 seconds, 1,350 frames, 1920×1080, 30 fps, H.264/yuv420p, 7,478,762
bytes, no audio. All eight clips use the same source hash. Reviewed the
encoded full-film contact sheet and the entry/exit around the action shot.
The isolated preview gateway was stopped after verification.

## 14. 2026-09-21 — live dashboard view, dual-screen delivery, failure chapter removed

The user requested real-time dashboard monitoring and alert delivery to the
dashboard as well as the phone. Confirmed `server/index.js` broadcasts the
same alarm payload to WebSocket clients and the optional relay. Added
`web/demo-dashboard.js`, which makes read-only copies of real rendered
`chan-row` and joint `alarm` markup from the fenced demo snapshot. Sensor
values and moving history use the same state as the conveyor. Native alarm
formatting, suggested check and controls remain; original IDs/action attributes
and wall-clock age text are removed from the copies.

Added the optical alarm inside `demo-mode.js` only, with its existing
steady-speed/identified-pass gate and real severity ladder. This populates
the actual dashboard renderer without sending anything to the gateway.
Reframed the machine and added a dimensional desktop monitor. The source event
now branches through the gateway to monitor and phone; both show J01 and
0.0500 W² against 0.0200 W², with acknowledgement pending.

During this work the user removed the “Learn from a real failure” segment.
Deleted its scene, chart, caption, experiment values and voiceover from the
current film. Monitoring is now 23–31 s and delivery is 31–41 s; closing stays
41–45 s. The original experiment documentation and older exports are intact.
The delivery choreography maps to the longer action slot so its movements and
reading hold remain smooth. Updated the shot plan and narration.

Output: `demo-output/jury-45s-v5-dashboard-2026-09-21/`. Both layouts pass bounds,
component visibility, live-value agreement with demo state, optical alarm
gates, dual-screen evidence, read-only DOM copies, phone motion and out-of-order
seeking. The failure chapter is absent from the scene list and DOM. No browser
errors or gateway data changes. All 85 gateway/tool tests, 49 relay tests and
84 scene checks pass. Loopback preview: HTTP 8813 / MQTT 1885, relay disabled,
database `demo-output/jury-v5-preview.db`.

The 18-second monitoring/delivery preview and final master passed complete
error-free decoding. Final master: 45.000 seconds, 1,350 counted frames,
1920×1080, 30 fps, H.264/yuv420p, 8,316,400 bytes, no audio. All seven clips
share the same source hash. Reviewed the encoded film contact sheet, dense
monitoring/alert preview and transitions at 23, 31 and 41 seconds. The film
goes directly from dual-screen delivery to the prototype handoff; the removed
failure chapter does not appear. Updated narration is in
`docs/presentation-45s.md`.
The isolated v5 preview gateway was stopped after final verification.

## 15. 2026-09-21 — simplify the crowded dashboard/phone delivery shot

The user supplied a v5 frame showing the gateway overlapping the monitor and
too much simultaneous text. Preserved the previous source and master. Moved
the gateway beneath the conveyor, reduced its scale to 0.75, and reduced the
delivery monitor/phone to 0.82/0.88. Device captions now use one short line on
a shared baseline. Removed the duplicate source evidence/thumbnail, numbered
explanations and source label. Kept the attached alert pulse, dimensional
gateway/phone motion and both travelling delivery branches; endpoints follow
the visible devices.

The monitor chart now fades out completely before the alarm fades in, avoiding
the overlapping text in the supplied frame. The read-only alarm insert retains
the real rule title and measured message at larger sizes; detailed maintenance
guidance and action controls stay in the actual operator dashboard. Live
reading rows still come from its renderer. Narration, 45-second duration and
the removal of the real-failure chapter remain unchanged.

Output: `demo-output/jury-45s-v6-clean-2026-09-21/`. Preview gateway: loopback
HTTP 8813 / MQTT 1885, relay disabled, database `demo-output/jury-v6-preview.db`.
Both layouts passed existing browser QA and new spacing checks sampled every
0.2 seconds through the moving handoff. The new check caught the old phone
exit translation approaching its caption; removed that translation so the
reading hold fades out in place. Chart and alarm text are never visible
together. Deterministic seeking, native-value agreement, gateway isolation
and browser error checks passed. All 85 gateway/tool tests, 49 relay tests and
84 scene checks passed. Source snapshot and initial layout previews retained.

The revised delivery preview passed counted-frame verification and complete
error-free decoding: 10.000 seconds, 300 frames, 1920×1080, 30 fps,
H.264/yuv420p, no audio. Reviewed a half-second contact sheet across device
entry, event splitting, clean panel replacement and the final reading hold.

Final v6 master passed frame counting and complete error-free decoding:
45.000 seconds, 1,350 frames, 1920×1080, 30 fps, H.264/yuv420p, 7,977,510
bytes, no audio. All seven clips share one source hash. Reviewed encoded
full-film frames and the monitoring/action, chart/alarm and closing transitions.
The isolated v6 preview gateway was stopped after final verification.

## 16. 2026-09-21 — light film palette and planned tension/alignment sensors

The user requested easier reading on a light background and additional load
cell/tension and belt-alignment sensors, acknowledging these are not installed.
Preserved the v6 source/master. Switched the film, readings, optics card,
dashboard and phone to warm off-white surfaces, charcoal text and dark teal.
Retained the optical camera pixels and existing metal/rubber materials.
Removed the inherited machine-panel shadow and offscreen drawer shadow, which
became distracting on the pale background; softened the notification shadow.

Added illustrative load cells inline with both tail take-up screws and paired
edge-switch housings with vertical contact rollers beside the normal belt
edges. These live only in `demo-hardware.js`, with visible, depth-tested
callout anchors. The 7–10 s part of the existing sensing shot shows only the
two new labels and planned-coverage cards. Existing measurement cards are
hidden during that beat. The load-cell text discusses tension and slip risk;
alignment text describes monitoring centring and detecting sideways drift.
No new numeric readings, gateway channels/rules, automatic steering or failure
probabilities were added. Updated the 4–10 s narration and documented
manufacturer references in `docs/film-shot-plan.md`. Remaining timings,
camera moves, clean device spacing and the removed failure chapter are retained.

Output: `demo-output/jury-45s-v7-light-2026-09-21/`. Offline preview gateway:
loopback HTTP 8813 / MQTT 1885, relay off, `demo-output/jury-v7-preview.db`.
Both layouts pass browser QA, including new sensor visibility, callout hits,
planned labels and visibility at 7–10 s, all existing boundaries, moving-device
spacing, native dashboard value agreement and gateway isolation. No browser
errors. Light text-edge blending differed by one channel level in 29 pixels
(48 channels) on one repeat seek; retained the one-level maximum and increased
the existing tolerance from 32 to 64 channels out of 8,294,400. Repeat seeking
then passed. All 85 gateway/tool tests, 49 relay tests and 84 scene checks pass.
Representative text colour pairs measure 4.77:1 or higher, with main title
12.13:1 and body text 6.13:1. Reviewed full-size sensor, optics, alert and closing
frames before starting the shot previews.

The encoded sensor and alert previews passed full decoding and frame counts:
6.000 seconds / 180 frames and 10.000 seconds / 300 frames respectively,
both 1080p/30 H.264/yuv420p and silent. Reviewed their dense half-second
contact sheets for label changes, hardware attachment, screen transitions
and reading holds. Rendering remaining shots for the full light master.

Final v7 master passed counted-frame verification and complete error-free
decoding: 45.000 seconds, 1,350 frames, 1920×1080, 30 fps, H.264/yuv420p,
9,768,868 bytes, no audio. All seven clips share one source hash. Reviewed
encoded full-film frames and the planned-sensor, inspection, dashboard and
closing transitions. Updated voiceover is in `docs/presentation-45s.md`.
The isolated v7 preview gateway was stopped after verification.

## 17. 2026-09-21 — restore dark palette and highlight six sensor readings

The user preferred the previous dark theme and requested stronger sensor
highlights in the opening, including values for the two proposed sensors.
Preserved v7 source and outputs. Restored the accepted v6 film, dashboard and
phone palette while retaining the shadow fixes and planned hardware. The
opening now has six reading cards and a timed tour: vibration, IR temperature,
Hall speed, vision camera/LED context, take-up load cell and belt alignment.
Each active assembly brightens, receives a projected ring and attached value
label, and lights its matching card. Only the active callout remains during
the tour, keeping attention on the physical sensor and its reading.

Added planned examples exclusively to `DEMO_SCRIPT` in `web/demo-mode.js`:
119–124 N take-up force and CENTRED alignment with binary left/right trips
0 / 0. Cards and callouts explicitly identify these as simulated readings
for planned sensors. Force is not converted into calibrated belt tension;
binary switches do not report millimetre offset. No gateway channels, rules,
ML inputs or real notifications were added. At 10 seconds, the existing
four-card inspection view returns. The 45-second timing, clean dashboard/phone
delivery and removal of the real-failure chapter remain. Updated narration
and shot plan describe the six-sensor opening.

Output: `demo-output/jury-45s-v8-sensors-2026-09-21/`. Offline preview gateway:
loopback HTTP 8813 / MQTT 1885, relay off, `demo-output/jury-v8-preview.db`.
All 86 gateway/tool tests, 49 relay tests and 84 scene checks passed. Both
browser layouts pass sensor visibility, physical anchor attachment, matching
callout/card values, planned disclosure, bounds/collisions, deterministic
backward seeking and all previous vision/alert checks. Gateway data remained
unchanged and no browser errors occurred. The highlight test confirms that
only selected hardware changes and original face data remains unmodified.

The ten-second opening preview passed complete error-free decoding and
counted-frame verification: 10.000 seconds, 300 frames, 1920×1080, 30 fps,
H.264/yuv420p, no audio. Reviewed full-size representative frames and its
half-second contact sheet for sensor focus, attached readings and clear
spacing. Both opening clips match the current source hash. Rendering the
remaining five shots for the complete dark master.

Final v8 master passed counted-frame verification and complete error-free
decoding: 45.000 seconds, 1,350 frames, 1920×1080, 30 fps, H.264/yuv420p,
8,150,220 bytes, no audio. All seven clips match the current source hash.
Reviewed encoded full-film frames and the sensor/inspection, dashboard and
closing transitions. The isolated v8 preview gateway was stopped after
verification. The final master and ten-second opening preview are retained
alongside contact sheets and reproducible shot manifests.

## 18. 2026-09-22 — SIH presentation diagrams

Created three diagrams in `docs/diagrams/sih-2026-09-22/`: system architecture,
backlit joint inspection and alert delivery/operator response. Each has native
editable SVG text/shapes/arrows and a 3840×2160 PNG in the accepted dark teal
palette. `render.mjs` reproduces the set through Playwright/Chrome. Sources
were checked against the current gateway rules, firmware, mobile documentation
and backlit-vision record rather than copying the older architecture snapshot.

The diagrams distinguish current pilot sensors, pending vision-pass integration,
planned load-cell/alignment sensing and the optional remote relay. Sensor ML
remains separate from joint-vision rules. No simulated sensor readings, failure
probabilities or automatic shutdown claims were introduced. The vision diagram
shows the configured band, bright-pixel area normalisation, per-pass peak,
joint identity and steady-belt gate. The alert diagram shows measured alarm
evidence on both paths and human acknowledgement returning to the gateway.

All three renders were visually reviewed; adjusted a vision callout to avoid
crossing the light ray and routed pending sensor inputs into gateway intake.
Safe-area text checks pass. Existing diagrams, film source and video masters
remain unchanged. A README supplies short presentation captions and sources.

The user clarified that their PowerPoint background is white. Added a white
theme for all three diagrams in `docs/diagrams/sih-2026-09-22/white/`, using
dark text, dark teal connectors and restrained pale fills. The original dark
exports remain available. `render.mjs --theme white` reproduces the revised
SVGs and 4K PNGs. All three were visually reviewed and passed text safe-area,
SVG background/dimension and PNG dimension checks. The white ZIP passed an
archive integrity check. The video is unchanged.

The user then clarified that TECHNICAL APPROACH has only one slide. Created
`docs/diagrams/sih-2026-09-22/technical-approach/` with one combined white
diagram, exported as a 4K PNG and editable SVG. Five main blocks cover sensor
and vision inputs, the local gateway, dashboard and operator app. Detailed
vision processing and alert return paths are condensed; planned sensing stays
in one footer row. The primary type is larger than in the three-diagram set.
Pending vision integration and optional relay remain visible. The combined
diagram passed text safe-area checks and was visually reviewed at full size.

The user found the single box diagram bland and requested images. Rebuilt the
one-slide technical approach in `technical-approach-visual/` using renders of
the existing conveyor, camera/LED cutaway and film gateway/monitor/phone.
The main conveyor has three physically attached sensor labels and a camera
zoom leader. Reduced copy to short feature labels; retained planned sensing,
pending pass integration and simulated-UI disclosure. The SVG embeds the five
images and keeps labels/connectors editable; a 4K PNG is ready for PowerPoint.

Capture used an isolated loopback gateway (HTTP 8813, MQTT 1885, relay off,
`demo-output/technical-slide-preview.db`). UI values came only from the
existing fenced demo snapshot. Browser capture had no page errors; visible
sensor-anchor and text-bound checks passed. Reviewed the final white slide
and fixed rectangular device-image overlap by rendering transparent device
backgrounds. The gateway was stopped. Production source and movie remain
unchanged; capture/build scripts and assets are retained for reproduction.

The user requested actual dashboard and app screenshots for greater technical
credibility. Added `technical-approach-real-ui/`, a new single white slide with
the production web dashboard and installed native Android APK. Both received
unchanged measured values from recorded pilot segment S005 at 1× in an
isolated HTTP 8813 / MQTT 1885 session. The native APK ran in the read-only
Pravaah_API_36 emulator and connected through its normal LAN fallback. No
cloud relay publisher or Android background notifications were enabled.

The slide retains the physical sensor callouts, camera/backlight cutaway and
concept gateway. Dashboard and app screenshots have separate space and are
labelled as real interfaces with recorded pilot data. The selected segment
had no active alarms; none was fabricated. Pending vision-pass integration
and planned tension/alignment remain explicit. A 4K PNG and self-contained
SVG are provided with original screenshots, capture provenance and rebuild
scripts. Sensor-anchor, safe-area and text-overlap checks pass; source PNGs
and export dimensions were verified and the final slide visually reviewed.
The task-owned replay, gateway and emulator were stopped after capture.

The user then reported that integration testing is complete and requested a
cleaner technical slide. Removed the pending-pass note, subtitle, planned
sensor footer and bottom-right hardware/interface/data caption. Added visible
leaders and highlight rings on the existing take-up load-cell and paired
alignment-switch geometry. All five sensor callouts now include parenthetical
sensor names: MLX90614, ADXL345, A3144 Hall sensor, load cell and paired edge
switches. The vision insert identifies USB camera + LED. No specific load-cell
or alignment-switch part number was found, so none was invented.

Rebuilt the same 4K PNG and editable SVG in `technical-approach-real-ui/`.
All five physical anchor checks and text bounds/overlap checks pass. Verified
the requested removals and PNG integrity/dimensions, then visually reviewed
the slide. Source UI screenshots are unchanged; recorded-data provenance
remains in README/capture metadata. Preserved the previous deliverables and
renderer in `revisions/before-integration-update/`. This presentation edit
records the user's integration-test update, without claiming a new code or
hardware test was executed during the slide revision.

## 19. 2026-09-23 — technical stack on the one-slide diagram

Added compact technology labels to the real-UI technical approach slide:
ESP32, Python/OpenCV, Node.js HTTP API, WebSocket, IsolationForest, SQLite,
HTML/CSS/JavaScript, and React Native + Expo. Existing MQTT transport labels,
five sensor callouts, camera insert and original screenshots remain.

The user requested React dashboard and Express API labels. Source inspection
found a plain JavaScript dashboard (`web/index.html`, DOM-based `web/app.js`)
and a `node:http` server (`server/index.js`), with no React/Express dependency
in the gateway package. The mobile package confirms React Native and Expo.
Asked whether the React/Express version exists elsewhere; no answer arrived
before completing this revision, so slide labels follow the checked source.
Do not infer a React/Express migration from the user's wording or this edit.

The prior slide is retained in `technical-approach-real-ui/revisions/
before-tech-stack-2026-09-23/`. The new 4K PNG and self-contained SVG passed
sensor-anchor, text-safe-area and text-overlap checks and were visually
reviewed. No application source, data, live service or video changed.

## 20. 2026-09-24 — local live camera preview and crack readout

Added a bounded JPEG preview from the existing OpenCV vision node to MQTT
`beltguard/factory/CV-01/camera/frame` (640 px, 5 fps, non-retained). The
gateway keeps only the newest frame in memory, serves it at
`/api/camera/frame?conveyor=CV-01`, and expires it after three seconds. Camera
pixels are not stored in SQLite, included in WebSocket snapshots, or sent to
the optional public relay. The production dashboard now has a responsive
camera inspection panel for the physical pilot rig. It shows the live image
separately from the latest actual camera pass: calibrated crack-feature length,
opening, seam open area, focus quality, and a link to the saved evidence frame.
Missing readings stay `NO MEASUREMENT`; after a gateway restart, the panel
waits for a new pass this session.

The updated gateway was started through `start-pravaah.sh --no-open`; the
thermal, vibration and marker nodes reconnected and were live. In an isolated
HTTP 8813 / MQTT 1885 gateway with relay disabled, a valid JPEG and vision
pass reached the dashboard; desktop/mobile screenshots were visually checked,
and a stale frame correctly disappeared while the older measured value kept
its time label. The actual Python node also captured and published preview
frames through that isolated path. `npm test`, the scene tests, syntax checks,
and `git diff --check` passed. Temporary test database was removed.

Hardware is not yet showing the belt. macOS lists a UVC camera; it captured a
frame at 1280×720 YUYV and OpenCV index 0 also captured a frame with that
size set, but the image showed the room/presenter. The vision node was not
left running on the production broker, and no real belt joint/crack pass or
camera calibration was claimed. The user needs to identify/aim the mounted
camera at the splice and provide the measured marker size or mm-per-pixel
calibration before a physical crack result can be verified.

Follow-up: the user reported the camera online. A fresh capture from OpenCV
index 0 at 1280×720 now shows the actual stapled belt joint and backlight.
Started `python3 -u edge/vision_node.py --camera 0 --width 1280 --height 720`
against the production gateway. Fresh JPEG timestamps and changing frame
hashes were verified, and the browser displayed `LIVE CAMERA` with no errors.
Added a one-second heartbeat after successful camera reads, so the camera
node remains live even without a marker pass. The process is intentionally
uncalibrated: no marker size/mm-per-pixel or belt band was guessed, no joint
pass has been reported, and the crack readout remains `NO MEASUREMENT`.

## 21. 2026-09-29 — industry review beside the working dashboard

Created `demo-output/expert-review-2026-09-29/PRAVAAH-industry-review-dashboard.mp4`:
the supplied portrait specialist review on the left and the production dashboard
on the right, with changing telemetry, conveyor motion, signal history and alarm
status. The full 30.6-second review and original AAC audio are preserved in a
1920×1080 / 30 fps H.264 deliverable.

No sensor boards were connected during this session. The capture uses real
recorded pilot segment S005 at 1x through an isolated gateway, and the video
explicitly labels it recorded playback. It is not a fresh live hardware capture.
The normal app was not changed for this layout: `tools/expert-review-layout.css`
is injected only by `tools/render-expert-review.mjs`. The temporary replay and
isolated gateway were stopped after capture. Reproduction and data provenance
are documented in `docs/expert-review-video.md`.

Verified complete decode, metadata, unchanged audio stream, changing real
readings and belt phase, no browser errors, and representative final frames.
