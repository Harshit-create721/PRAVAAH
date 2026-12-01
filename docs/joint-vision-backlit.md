# Backlit joint inspection and the first run-to-failure

Updated 21 September 2026. This is the record of the vision work done on the
bench rig on 17–18 September: what was built, what was measured, what failed,
and what the first real joint failure showed. Session-by-session narrative is
in [`PROJECT_STATE.md`](../PROJECT_STATE.md) §8–8d; per-capture detail is in the
`NOTES.md` beside each evidence set. Read this first, then those.

Everything here comes from **one belt, one camera mount, one night**. It shows
that the measurements discriminate and what a failure looked like once. It does
not validate a detector, and there are no fault labels
([`ML/SIH-2026/AGENTS.md`](../ML/SIH-2026/AGENTS.md) §2 applies).

## What exists now

| Piece | Where | State |
|---|---|---|
| `seam_open_area` joint channel | `server/schema.js` | Shipped. Unit W², range 0–20 |
| `joint_pass` column migration | `server/store.js` | Shipped. Verified on a copy of the live DB: 3,026 passes intact |
| `seam_opening` and `seam_growth` rules | `server/rules.js` | Shipped, tested |
| Steady-state gate for the channel | `server/index.js` | Shipped |
| `seamOpenAreaLimit` | `server/config.js` | 0.02, backlit mount. A sensitivity choice, see *Limits* |
| Operator wording, drawer readout | `web/dashboard-ui.js`, `web/app.js` | Shipped |
| Vision node 0.2.0 | `edge/vision_node.py` | Measures front-lit or `--backlit`. **Cannot publish on this rig yet** — see *Limits* |
| Run-to-failure recorder | `edge/overnight_recorder.py` | Standalone, files only. Used for the 18 Sept run |
| Tests | `server/rules.test.js`, `server/store.test.js`, `tools/dashboard-helpers.test.js` | 77 gateway/tool, 49 relay, 84 scene3d — all pass |

## The measurement

`seam_open_area` is the open area of the splice in **belt-width squares**:
counted pixels ÷ `belt_width_px²`. It is dimensionless, so it needs no mm
calibration and camera distance cancels. It is not bounded by 1 — the visible
band is several belt-widths long.

Two ways to count, same channel:

- **Front-lit** — near-black pixels (gray < 70) in the belt band, in columns
  whose brightness is belt-like (0.6–1.6× the band median). The threshold is
  absolute on purpose: a through-gap is near-black whatever the lighting, while
  shadows are mid-dark and defeat any threshold relative to belt brightness.
- **Backlit** (`--backlit`, an LED strip inside the loop, behind the belt from
  the camera) — pixels whose brightest colour channel exceeds 240. Only light
  passing *through* the belt can do that, so a sound joint reads near zero and
  the shadow floor of the front-lit method disappears. Works with any LED colour.

Neither version localises the seam. That is deliberate: seam localisation on
motion-smeared frames was unreliable (see *What did not work*).

Three rules that the data forced:

1. **`--belt-band TOP:BOTTOM` is required.** The node's automatic edge finder
   locked onto the frame rail and the pulley — off by 244 and 606 px on real
   frames. A wrong band is a made-up number, so without a configured band the
   channel is suppressed. `--calibrate` prints the rows to use.
2. **Only comparable at one operating state.** The same open joint read 0.052
   stopped and 0.020 running (area-fraction metric), because motion blur
   lightens the gap. The gateway drops the channel unless the belt is `steady`.
3. **Backlit passes publish the peak over a window** (`--pass-window-s`, 0.6 s).
   A sound seam saturates for one to three frames as it crosses the strip, and
   that is usually not the frame the ArUco tag was seen in.

## Results

### Front-lit: damaged vs the same joint repaired

Through the node's own code with a configured band, belt running:

| State | `seam_open_area` (W²) |
|---|---|
| Repaired | 0.390 – 0.434 |
| Damaged (loose and missing staples, gap up to ~12 mm) | 1.128 – 1.323 |

Clean separation on all 20 frames; a limit of 0.7 sits ×1.61 from the worst
frame on each side. The ~0.4 floor is shadow and dark tape along the visible
band, so it is per mount. The camera was moved between the two captures.

### Backlit: the sound joint

Eight passes, inset band 380:840, belt running at 2.82 s per lap:

| | W² |
|---|---|
| Per-pass peak | 0.0018 – 0.0052 |
| Between passes | ≤ 0.0001 |

A repaired stapled joint is not optically closed: it shows a continuous
hairline of light along each seam, brighter at a few spots.

### Backlit: ruptured vs intact seam in one frame

The belt has two stapled seams about 16 mm apart. One opened, one did not.
Same camera, same LED, same instant (`2026-09-18-ruptured-backlit/`):

| | Ruptured seam | Intact seam |
|---|---|---|
| Saturated area (V > 240) | 0.0198 W² | 0 — not one saturated pixel |
| Lit area incl. bloom (V > 150) | 0.1207 W² | 0.0010 W² |
| Continuity of the lit run (rows lit ÷ rows spanned) | 1.00 | 0.12 |
| Run width across the seam | median 10 px | median 4 px |

The intact seam is a chain of pinpoints through staple holes; the rupture is a
continuous saturated bar. **Continuity** separates them as sharply as area and
is less sensitive to LED brightness and to where the seam sits under the strip.
It is a candidate second channel (`seam_lit_continuity`), proposed, not built.

The same frame also showed that **a rupture is a geometry event**: the belt
sagged about 300 rows, the light left the band chosen for the running belt, and
the band metric read 0.0015 — lower than a sound pass — while the whole frame
read 0.020. Never rely on a fixed band alone.

### Run to failure, 18 September 03:49 → 04:16 IST

`edge/overnight_recorder.py` logged every frame and every lap of the
already-open joint until the belt failed (`ConveryBelt/overnight/2026-09-18/`).

| | First quarter | Last quarter |
|---|---|---|
| Seam open area (W²) | 0.0546 | 0.0506 |
| Lit continuity | 0.72 | 0.72 |
| Bar width | 56 px | 56 px |

575 laps over 27.0 minutes at 2.81 ± 0.02 s. The light signature was **flat**
(area slope −0.00027 W²/min, about a 7 % drift). The joint did not widen
gradually; it failed suddenly.

**The precursor was the lap period**, in the last ~15 seconds:

| Time | Lap period |
|---|---|
| 04:16:14 | 2.84 s (normal) |
| 04:16:17 | 3.14 s |
| 04:16:23 | 3.73 s |
| 04:16:28 | 4.62 s |
| 04:16:36 | 5.71 s — belt stopped at 04:16:31–36 |

The joint's position wandered across the frame and the light peaks collapsed as
it slowed. Band brightness did not change at the stop: the belt halted in
place. Readings after ~04:29 are the bare LED strip while the rig was being
handled, not passes.

This agrees with an independent daytime observation: belt speed from the
joint-pass period fell 409 → 348 → 319 → 306 mm/s as the joint was damaged and
returned to 413 mm/s after repair (confounded by re-tensioning — not
established from one observation).

**Design consequence.** For a fastener joint that is already open, belt speed
and its regularity were the leading indicator; the seam measurement confirms
and supplies the evidence frame. The Hall-sensor period and its variance
deserve to be a first-class rupture signal. The intact second joint never
opened, so the original question — what a sound joint's failure looks like
from the start — is still open.

## What did not work (so nobody retries it)

| Approach | What happened |
|---|---|
| Counting staples | 7–10 on twelve identical frames of a stopped belt whose true count was 10; 0–2 on running frames. Discrete objects are yes/no decisions that glare flips |
| Localised seam windows | Seam localisation fails on smeared frames: half the damaged running frames returned 0, one repaired frame 0.063 |
| Darkness thresholds relative to belt brightness | Count shadows. Every variant overlapped |
| Gap unevenness (std ÷ mean) | Ill-conditioned near zero; the repaired joint scored *more* uneven |
| Lit width per row (backlit) | Saturation bloom inflates a hairline to 0.08–0.18 W; no cleaner than area |
| "No motion blur" (first measurement) | Wrong metric: gradient-peak width of the strongest edge floors at 1 px. Real smear is ~1 mm (shutter ~1/250–1/330 s), measured by averaging the seam's transition over 130–190 aligned rows |
| Lit/unlit pass detection in the recorder | An open joint keeps light in view for most of a lap, so the first pass never closed. Passes are local maxima with a 2.0 s hold |
| Seam identity by x order | The moving bar sheds saturated specks that stole the seam slot. Seam 1 is the largest group; a second seam must be ≥ 110 px away **within the same frame** (the belt moves ~12 px per frame) and pass size gates |

## Rig and platform facts learned

- The UVC camera offers 1280×720 and 1920×1080 at 30 fps only. Device and
  OpenCV indices are enumeration order and shifted when it was plugged in;
  re-list before trusting an index. It stopped delivering frames once (USB) and
  needed a replug; the recorder reconnects by itself.
- `CAP_PROP_EXPOSURE`, gain and focus are **no-ops through AVFoundation** on
  both the UVC camera and the iPhone. `vision_node.py --exposure` does nothing
  on macOS. Only more light shortens the shutter.
- Backlit traps: the LED strip showing **past a belt edge** read 0.045 W² and
  looked like a peak (the belt is ~2 mm narrower across the splice); front-light
  **glare** saturated 0.05–0.09 W² of the glossy belt. Keep the strip inside
  both belt edges, inset the band, and keep any front light dim. The node
  prints a *backlit floor* and warns above 0.001 W².
- `pravaah_serial_node.ino` emits only `kind:"telemetry"`. It never sends a
  per-lap joint event, so the serial bridge's joint branch is dead on this rig
  and the magnet cannot trigger the camera.
- Scale at the working mount was ~9.9 px/mm **assuming a 62 mm belt**. The belt
  width has never been measured with calipers; it does not enter
  `seam_open_area`, but every millimetre figure in the notes scales with it.

## How to run

The dashboard now has a separate live camera preview. `vision_node.py` publishes
small JPEGs on `beltguard/<site>/<conveyor>/camera/frame` (5 fps by default),
and the local gateway serves only its freshest frame at
`/api/camera/frame?conveyor=CV-01`. This does not require a marker, does not
produce a crack verdict, and stops displaying an image three seconds after
frames cease. The **latest camera pass** readout uses the existing calibrated
per-pass measurements and links to its saved evidence frame; the preview itself
is neither archived nor sent through the remote relay. A camera mount and
sensor wiring alone do not establish that ArUco passage detection and
calibration are working on the current rig; verify those with a real pass.

Vision node, backlit (needs an ArUco tag on the belt for pass identity, and a
front light dim enough that the belt never saturates):

```bash
python edge/vision_node.py --calibrate          # click the two belt edges; prints --belt-band
python edge/vision_node.py --marker-mm 20 --belt-band 380:840 --backlit
```

Run-to-failure recorder (no tag needed — on a one-joint belt the light is the
pass; writes files only, never publishes):

```bash
nohup caffeinate -i -s python3 edge/overnight_recorder.py \
  --belt-band 380:840 --hours 11 --out ConveryBelt/overnight/<date> \
  > ConveryBelt/overnight/<date>/stdout.log 2>&1 &
```

It writes `light.csv` (every frame), `passes.csv` (every lap, seams split),
`events.csv`, `frames/`, `recorder.log` and a `README.md` with the column
definitions. Stop it with `kill <pid>`; it finishes the frame and closes files.

## Limits

- **The vision node cannot publish on this rig yet.** Pass identity comes from
  an ArUco tag, none is bonded, and the firmware offers no joint event to use
  instead. The measurement is validated on saved frames only.
- `seamOpenAreaLimit: 0.02` is a **sensitivity choice**, ×3.8 above the worst
  sound pass (a 1.2 mm opening across a 62 mm belt). No damaged frames exist in
  the backlit configuration from before the rupture. It is per mount:
  re-measure a sound joint if the camera or strip moves.
- Backlighting sees **through-gaps only**: separation, rips, punctures,
  fastener holes. Not surface cracks, cover wear or delamination. On a
  vulcanised mining splice it is a rip-and-separation detector, not a full
  splice-health monitor.
- The intact joint's pinpoints are not resolvable at belt speed beside a bright
  open bar (bloom and smear). Its opening would appear as a second saturated
  group.

## Evidence

| Folder | Contents | In git |
|---|---|---|
| `ConveryBelt/images/staple-joint/2026-09-18-damaged/` | 12 frames, stopped, front-lit | `NOTES.md`, checksums |
| `…-damaged-running/` | 10 frames, running, front-lit | `NOTES.md`, checksums |
| `…-repaired-running/` | 10 frames, running, front-lit | `NOTES.md`, checksums |
| `…-repaired-backlit/` | sound joint, backlit; includes the edge-overhang cautionary frames | `NOTES.md`, checksums |
| `…-ruptured-backlit/` | the rupture, two seams in one frame | `NOTES.md`, checksums |
| `ConveryBelt/overnight/2026-09-18/` | the run to failure | `README.md`, `passes.csv`, `events.csv`, `recorder.log`, `light.csv.gz`, checksums |

Frames are **local only** (~150 MB) and are covered by the `SHA256SUMS` in each
tree, the way `BeltData/` is. Back them up; git does not hold them. The iPhone
photos and clips elsewhere under `ConveryBelt/` carry GPS coordinates and must
never be committed.

## Next steps

1. **Completed per user, 21 September:** belt repaired and running again.
   No new calibration measurements or pass-trigger installation were reported.
2. Measure the belt width with calipers.
3. Bond the ArUco tag (20 mm) so the node can publish; or add a per-lap joint
   event to the serial firmware so the magnet can trigger the camera.
4. Run the recorder on the fresh splice to failure — the experiment the first
   night did not finish — and, when staples can be loosened, a graded damage
   series from one fixed mount to calibrate `seamOpenAreaLimit`.
5. Promote lap-period variance from the Hall sensor to a rule, and cross-check
   the speed-vs-damage observation against it.
6. Consider `seam_lit_continuity` as a second backlit channel.
