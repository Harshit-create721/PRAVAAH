# PRAVAAH — central brain

Single entry point for this repo. Read this first; it is the map and the
decision record. Detailed narrative lives elsewhere (see *Where else to look*).
Keep it short — it is loaded into every agent session.

## What this is

Real-time conveyor belt joint/splice integrity monitoring, built for
**SIH26008** — *Belt Joint Rupture and Conveyor Belt Damages in the Iron Ore
Mining Industry*. Sensors on a conveyor feed an on-site gateway that applies
threshold rules and an ML condition model, and drives a live dashboard with a
3D digital twin.

The npm package is still named `beltguard-edge` to match the MQTT topic prefix
and the firmware. Don't "fix" that; it would desync the nodes.

## The one thing to understand first

**The hardware is a 1.2 m flat-belt bench rig. The dashboard shows a troughed
mining conveyor.** This is deliberate, decided 2026-09-16.

SIH26008 is an iron ore problem, so the twin models the *target* machine
(`model: 'mining'` in `server/config.js`) — troughed belt, loading chute, impact
idlers, take-up, pull-cord. The real measurements from the bench rig drive it.

Honesty is preserved by naming, not by downgrading the model:

- conveyor label = the machine being modelled → **"Iron ore conveyor"**
- `siteLabel` = where the numbers come from → **"Pilot test rig"**

Do **not** rename CV-01 after the bench, and do **not** switch `model` back to
`'bench'`. Labelling it "Bench test conveyor" next to the 18-part mining roster
reads as a claim that the bench loop has a hopper and a pull-cord. It does not.
The `bench` code path (`BENCH_PARTS`, `drawBenchRig`) is intentionally dead in
the shipped config and survives only in tests.

## Non-negotiable principles

1. **Never fabricate a value.** Out-of-range readings are rejected, not clamped.
   An unset config field shows as "not configured", never a guess.
2. **Never claim hardware that isn't there.** If a part is not instrumented, the
   roster says so rather than showing it healthy.
3. **Plant data stays on site by default.** The relay is off unless
   `RELAY_PUBLISH_SECRET` is set or `PRAVAAH_RELAY=1`. If you enable it, also set
   `RELAY_WRITE_TOKEN` on the relay or anyone can ack/close alarms.
4. **Every on-screen time is in the plant zone and labelled** (`Asia/Kolkata`,
   "IST"). Exports stay UTC.

## Map

| Path | What lives there |
|---|---|
| `server/` | Gateway: embedded MQTT broker + HTTP + WebSocket. `index.js` (ingest, alarms), `rules.js` (thresholds), `components.js` (part roster), `store.js` (SQLite), `schema.js` (validation), `ml-worker.js`, `relay-publisher.js` |
| `server/config.js` | **All asset metadata.** Every number must be measured on the rig |
| `web/` | Dashboard. `app.js` (render/wiring), `dashboard-ui.js` (pure, tested helpers), `scene3d.js` + `webgl3d.js` (3D), `belt-motion.js` (animation), `readiness.js` |
| `tools/` | Recording/replay/dev: `record-session.js`, `replay-recording.js`, `demo-recording.js`, `gateway-offline.js`, `bench-publisher.js`, `serial-bridge.js`, `record-demo.js`, and most tests |
| `demo-output/` | Rendered product-demo MP4s (see *The 3D demo* below) |
| `firmware/` | ESP32 sketches: `beltguard_node` (WiFi/MQTT), `pravaah_serial_node` (USB serial, used by the current rig) |
| `edge/` | `vision_node.py` — camera-based joint inspection, front-lit or `--backlit`. `overnight_recorder.py` — standalone run-to-failure recorder; writes files, never publishes |
| `ML/SIH-2026/` | Condition-monitoring pipeline. Has its own `AGENTS.md` |
| `mobile/` | Mobile app. Has its own `AGENTS.md` / `CLAUDE.md` |
| `relay/` | Public relay service (separate npm project, own tests) |
| `BeltData/` | Cleaned 6 Sept rig recording, checksummed. Demo/replay source |
| `ConveryBelt/` | Rig photos, joint evidence sets, the 18 Sept run to failure. Notes, CSVs and `SHA256SUMS` are tracked; frames are local only. **The iPhone media carries GPS — never add it** |

**New pure UI logic belongs in `web/dashboard-ui.js`, not `app.js`** — that is
the module the tests can import without a browser.

## Run and verify

```sh
npm start                  # gateway + dashboard -> http://localhost:8811 (MQTT 1883)
npm run demo:recording     # replay BeltData -> :8812, MQTT 1884, relay off
npm run record:demo        # render the 3D product-demo MP4s (~20 min)
./start-pravaah.sh         # full demo launcher

npm test                   # 86 gateway/tool tests, then 49 relay tests
node tools/test-scene3d.js # 84 scene-geometry checks (not in npm test)
```

All three suites must pass before merging. `node tools/test-scene3d.js` is easy
to forget — it is not wired into `npm test`.

## The 3D demo

`?demo=1` runs a scripted 45-second walkthrough inside the real dashboard and
the real 3D model — live for a jury, or rendered to MP4 by
`npm run record:demo`. Full documentation is README section 9a.

**`web/demo-mode.js` is the only file in this repo allowed to invent a sensor
reading.** That is a deliberate, fenced exception to README:58 ("no demo data,
no seeded history, no placeholder readings"): it is reachable only behind
`?demo=1`, it paints an unremovable SIMULATED DEMONSTRATION DATA chip, and it
neutralises the live snapshot first so it never inherits the operator's local
alarms. The main scene, roster, colours, alarm message formats and ML thresholds
come from the real product. The new optical cutaway and camera pixels are
illustrations, explicitly labelled as simulated.

Two rules when editing it. Keep every claim inside what the system supports
(`ML/SIH-2026/AGENTS.md` §2 — no fault mode, no RUL, no confidence, and **no
RPM-deviation alarm** while `nominalRpm` is null); `tools/demo-mode.test.js`
enforces this. And keep frames pure in `t` — `loopsUpTo(t)` integrates belt
travel in closed form precisely because `advanceMotion()`'s `dt` accumulator
made captures depend on render order.

The rebuilt 45-second jury film mounts camera + LED on the model from frame
zero. `web/demo-hardware.js` supplies that assembly and a labelled inspection
cutaway; `web/demo-presentation.js` supplies camera moves, trend cards, counted
pixel masks and inspection evidence. Examples stay
in `demo-mode.js`. Vision remains separate from the sensor ML model; automatic
pilot pass triggering remains pending. The historical failure chapter was
removed at the user's request. Current export:
`demo-output/jury-45s-v8-sensors-2026-09-21/`; timed voiceover in `docs/presentation-45s.md`.
Previous 90 s exports remain in `demo-output/vision-2026-09-21/`, and original
60 s files in the parent folder. `node tools/check-demo.js <offline-gateway-url>`
checks both layouts, visible callout targets, label collisions and frame
repeatability. The v2 edit uses a matched context dissolve at 10.7–11.6 and
22.6–23.7 s (`demo-compositor.js`), near-side Hall/IR housings, a visible LED
diffuser and demo-only studio lighting. Shot plan: `docs/film-shot-plan.md`.
`tools/render-demo-shots.js` retains named PNG sequences and individual clips,
then assembles the master; source hashes prevent mixing incompatible takes.
The first 45-second export is also preserved in its original folder.
The v5 film adds dashboard monitoring at 23–31 s and dual-screen alert delivery
at 31–41 s. `demo-dashboard.js` reuses real channel/alarm DOM from the fenced
demo snapshot. `demo-alert.js` animates a source pulse, gateway and rotating
phone, with delivery paths to both screens and acknowledgement pending. The
removed real-failure segment gives the screens more reading time. Previous
masters and previews remain intact. No real messages or commands are sent.
The v6 cleanup separates the smaller gateway, monitor and phone, removes
duplicate evidence/captions, and enlarges the monitor's essential alarm text.
History fades out before alarm text appears; browser QA checks moving-device
spacing throughout the handoff. Timings and narration remain unchanged.
The v8 film restores the accepted dark theme. From 1–10 s, six sensor
housings, attached value labels and corresponding reading cards highlight in
sequence. Planned load-cell/edge-switch examples show explicitly simulated
take-up force in N and centred / left-right trip states from `demo-mode.js`
only; they add no gateway channels or rules. No millimetre offset, calibrated
belt-tension conversion, slip probability or automatic centring is claimed.

## Joint vision (seam open area)

Built and measured 17–18 Sept 2026; full record in `docs/joint-vision-backlit.md`.
**Rig update, 21 Sept:** the user reports the conveyor belt has been repaired
and is running again.
**Integration update, 22 Sept:** the user reports integration testing is
complete. The current technical-approach slide therefore omits the pending
pass-integration note. KI-7 below records the earlier code inspection, not a
fresh test of the updated rig; this slide revision did not collect new test
logs or calibration measurements.
**Dashboard update, 24 Sept:** `edge/vision_node.py` publishes non-retained
JPEG previews to the local gateway; `web/app.js` displays the live image and
the latest validated per-pass crack/opening/seam measurements separately.
The local pipeline passed an isolated end-to-end test. After the user
reconnected/aimed the camera, OpenCV camera 0 at 1280×720 showed the real belt
joint and backlight; the production preview is now live. No calibrated joint
pass or crack result has been verified. Do not present the preview as a crack
verdict.
Decisions that look wrong at a glance and are not:

- The vision signal is a **continuous area**, `seam_open_area` in belt-width
  squares, not a staple count. Counting scored 7–10 on identical frozen frames.
- The rule is **absolute**, not baseline-relative: a sound joint reads near
  zero and ratios against that fire on noise. `seamOpenAreaLimit` is per mount.
- The gateway drops the channel unless the belt is `steady`: the same open
  joint read 0.052 stopped and 0.020 running.
- `--belt-band` is **required** by the node; its automatic edge finder locked
  onto the frame rail by up to 606 px.
- The one real failure so far showed a **flat** light signature and a lap
  period that stretched 2.84 → 5.71 s in the last ~15 s. Speed regularity was
  the leading indicator; the seam measurement confirms and gives the evidence.

## Known open issues

Verified, deliberately not fixed. **KI-1..KI-3 are Harshit's design area —
raise them with him rather than silently changing his work.**

| ID | Where | Issue | Bites when |
|---|---|---|---|
| **KI-1** | `web/app.js` (`mlWindows`) | `mlWindows` is a module-level array shared by every conveyor. `renderML` pushes into it; switching conveyor tabs never clears it. ML windows from different machines pool into one sustained run, so the headline can describe a machine whose data isn't in the run | A 2nd conveyor is configured. Unreachable today (only CV-01) |
| **KI-2** | `web/app.js` (`benchFramed`) | A one-shot latch multiplies `cam`, `HOME` and every `VIEWS` preset by 0.7 the first time a bench conveyor is drawn, and never undoes it. Switching back to a mining conveyor leaves every camera preset shrunk until reload | A bench conveyor and a mining conveyor both exist. Unreachable today |
| **KI-3** | `web/dashboard-ui.js` (`sustainedML`) | Headline status is the **least severe** of the last 3 ML windows. Documented and intentional, but an alternating CRITICAL/NORMAL machine always displays "Within baseline range", and de-escalation is instant while escalation needs 3 windows — biased toward "normal" in exactly the flapping case that signals an intermittent fault | Any intermittent fault. **Live now** |
| **KI-4** | `firmware/beltguard_node/*.ino:404`, `server/schema.js` | Firmware sends `ts` = ms since boot and its comment claims "the GATEWAY restamps it on arrival". It does not. `schema.js` sees a value `< 1e12`, reads it as Unix **seconds** and multiplies by 1000, producing 1970 dates. Verified: `ts: 500000` is stored as `1970-01-06T18:53:20Z`. The serial node sends no `ts` and is stamped correctly, which is why the bench rig never showed it | The WiFi/MQTT ESP32 node is used. Pre-existing, predates the dashboard work |
| **KI-5** | `tools/gateway-offline.js`, `tools/replay-recording.js` | `flag()` returns boolean `true` for a value-less flag. `--db` with no value writes a database named `true`, and `--fresh` deletes it. `--limit` with no value becomes 1. `--from` with an unknown segment id silently replays from the first segment instead of erroring | A typo'd or incomplete CLI invocation, e.g. mid-demo |
| **KI-6** | `server/index.js` (`persistentFindings`) | The `persistSamples` counter is never reset across a sensor outage. A node that drops out with `count >= 3` alarms on its first breaching sample after it returns, so the 3-sample debounce silently doesn't apply after any gap | A node reconnects while still breaching |

| **KI-7** | `edge/vision_node.py`, `firmware/pravaah_serial_node` | Earlier inspection: the vision node used ArUco pass identity without a bonded belt tag; serial firmware emitted telemetry only, so the magnet did not trigger a camera pass. Saved-frame validation was documented. | User reports integration testing complete on 22 Sept. Updated trigger details and test evidence were not collected during the presentation revision. |
| **KI-8** | `edge/vision_node.py` (`--exposure`) | `CAP_PROP_EXPOSURE`, gain and focus are no-ops through AVFoundation, so `--exposure` silently does nothing on macOS. Measured smear is ~1 mm at ~300 mm/s. Only more light shortens the shutter | The node runs on a Mac |
| **KI-9** | `server/config.js` (`seamOpenAreaLimit`) | 0.02 is a sensitivity choice (×3.8 over the worst sound pass on the backlit mount), not a calibrated rupture level: no damaged frames exist in that configuration, and it is per mount | The camera or LED strip moves, or the limit is quoted as a measured threshold |

Smaller cleanups, not tracked above: three private copies of the same HTML-escape
helper (`web/app.js:91`, `web/scene3d.js:299`, `web/readiness.js:3` — the last
one escapes operator-typed close notes, so it is the copy that matters if they
drift); `no_rule` and `blind` now render the same colour `#8a9ca8`, so a dead
sensor looks identical to an unconfigured threshold on the 3D model, and the
dashed-outline mechanism that used to distinguish them is dead code.

## Where else to look

- `PROJECT_STATE.md` — append-only session checkpoint log: what changed when, how
  it was verified, how to roll back to a snapshot. Narrative, not reference.
- `docs/` — `joint-vision-backlit.md` (the vision work, its measurements and the
  first run to failure), `architecture.md` (system + data-path diagrams, Graphviz sources in
  `docs/diagrams/`; dashed there means not instrumented), `dataset-schema.md`,
  `dataset-collection-plan.md`, `conveyor-recording.md`, `sensor-debugging.md`,
  ML review notes.
- `README.md` — full setup, wiring and sensor integration.
- `ML/SIH-2026/AGENTS.md`, `mobile/AGENTS.md` — scoped rules for those subtrees.

## Conventions

- Comments explain **why**, especially where a value was measured or a choice
  looks wrong at a glance. Several near-misses in this repo were caused by
  someone "fixing" a deliberate decision — leave the reasoning in place.
- Asset metadata goes in `server/config.js` and must be measured, never guessed.
- Update the *Known open issues* table when one is fixed or a new one is found.
