# Overnight backlit joint recording — started 2026-09-18T03:35:15.791+05:30

Settings: camera 0 1920x1080, belt band rows 380:840
(W = 460 px), lit pixel = brightest channel > 240, pass threshold
0.0004 W², alarm level 0.02 W² (= config seamOpenAreaLimit at the
time), rupture level 0.1 W², routine frame every 50
passes, snapshot every 10 min, planned 11.0 h.

`area_w2` = lit pixels in the band / W². Belt-width SQUARES, not bounded by 1.
`area_frame_w2` = lit pixels in the WHOLE frame below row 130 (where the strip
itself shows) / W². Survives the belt moving: a ruptured belt sags and its light leaves the
band. When the two disagree, trust the frame value and look at the saved image.

This belt has TWO stapled seams ~16 mm apart that cross the strip together, so one "pass"
holds both. `passes.csv` splits them: saturated column groups in x order are `seam1`
(lower x) and `seam2` (higher x), each with area, continuity (rows lit / rows spanned; a
through-gap is ~1.0, pinpoints through staple holes ~0.1) and median run width. `dim_*` is
the brightest group at the dim level (> 150) away from any saturated group -
the intact seam's pinpoints. At the start of this run seam1 is the already-open joint and
seam2 does not exist; events `second_seam_saturated` / `second_seam_continuous` /
`second_seam_alarm` mark the other joint opening.
`edge_top_frac` / `edge_bot_frac` = fraction of lit pixels in 20 rows above / 50 rows
below the band: light AROUND the belt (strip overhang, tracking drift), not through it.
If these rise with a pass, the pass peak is contaminated. `band_mean` = mean brightness
of the band; the belt reads ~50, the bare strip far more.

Pass identity is the light itself (one-joint belt, no ArUco tag). A rip elsewhere
would also be logged as a pass; the frame shows which.

Belt width is an ASSUMED 62 mm (never measured with calipers); it does not enter
`area_w2`, which is dimensionless.

## Reading this in the morning

1. `recorder.log` — heartbeats every minute. Look for `WARNING` lines (floor, no passes)
   and `EVENT` lines. `second_seam_saturated` → the intact joint first let a saturated
   bar through. `second_seam_continuous` → that bar spans ≥ 80% of the seam: it has
   opened. `second_seam_alarm` → its area crossed the alarm limit. `passes_stopped` →
   the belt stopped (motor off, or parted). `belt_geometry_changed` → the belt moved
   (sag/drop). `camera_lost` / `camera_back` → USB hiccup; check for a gap in light.csv.
2. `passes.csv` — one row per lap. Plot `seam2_area_w2` and `seam2_continuity` against
   time: that is the second joint's degradation curve. `dim_area_w2` / `dim_continuity`
   is the same joint BEFORE it saturates (its pinpoints growing). `seam1_*` is the joint
   that had already opened at the start.
3. `frames/` — every `second_seam_*` and `new_record_peak` event has a lossless PNG;
   routine JPEGs every 50 passes; snapshots every 10 min.
4. Stop early with `kill $(cat recorder.pid)`; it finishes the current frame and closes
   the files. It stops by itself after 11 h.

At launch (03:35 IST): seam1 (open joint) x≈962, area 0.020, continuity 1.00, width 11 px;
the intact joint is the dim group at x≈1112, area 0.00095, continuity 0.12. The belt was
STATIONARY when the recorder started; the user was about to start it.
# Overnight backlit joint recording — started 2026-09-18T03:48:07.974+05:30

Settings: camera 0 1920x1080, belt band rows 380:840
(W = 460 px), lit pixel = brightest channel > 240, pass threshold
0.0006 W², alarm level 0.02 W² (= config seamOpenAreaLimit at the
time), rupture level 0.1 W², routine frame every 50
passes, snapshot every 10 min, planned 11.0 h.

`area_w2` = lit pixels in the band / W². Belt-width SQUARES, not bounded by 1.
A pass is a LOCAL MAXIMUM of `area_frame_w2` at least 2.0 s from the next, standing
0.0006 above the rolling floor (20th percentile of the last ~10 s) - not a lit/unlit
threshold, because the open joint keeps light in view for most of every lap. The last column
of light.csv is `lit` (above floor + threshold), not in-pass.
`area_frame_w2` = lit pixels in the WHOLE frame below row 130 (where the strip
itself shows) / W². Survives the belt moving: a ruptured belt sags and its light leaves the
band. When the two disagree, trust the frame value and look at the saved image.

This belt has TWO stapled seams ~16 mm apart that cross the strip together, so one "pass"
holds both. `passes.csv` splits them: saturated column groups in x order are `seam1`
(lower x) and `seam2` (higher x), each with area, continuity (rows lit / rows spanned; a
through-gap is ~1.0, pinpoints through staple holes ~0.1) and median run width. `dim_*` is
the brightest group at the dim level (> 110) away from any saturated group -
the intact seam's pinpoints. At the start of this run seam1 is the already-open joint and
seam2 does not exist; events `second_seam_saturated` / `second_seam_continuous` /
`second_seam_alarm` mark the other joint opening.
`edge_top_frac` / `edge_bot_frac` = fraction of lit pixels in 20 rows above / 50 rows
below the band: light AROUND the belt (strip overhang, tracking drift), not through it.
If these rise with a pass, the pass peak is contaminated. `band_mean` = mean brightness
of the band; the belt reads ~50, the bare strip far more.

Pass identity is the light itself (one-joint belt, no ArUco tag). A rip elsewhere
would also be logged as a pass; the frame shows which.

Belt width is an ASSUMED 62 mm (never measured with calipers); it does not enter
`area_w2`, which is dimensionless.
# Overnight backlit joint recording — started 2026-09-18T03:49:38.127+05:30

Settings: camera 0 1920x1080, belt band rows 380:840
(W = 460 px), lit pixel = brightest channel > 240, pass threshold
0.0006 W², alarm level 0.02 W² (= config seamOpenAreaLimit at the
time), rupture level 0.1 W², routine frame every 50
passes, snapshot every 10 min, planned 11.0 h.

`area_w2` = lit pixels in the band / W². Belt-width SQUARES, not bounded by 1.
A pass is a LOCAL MAXIMUM of `area_frame_w2` at least 2.0 s from the next, standing
0.0006 above the rolling floor (20th percentile of the last ~10 s) - not a lit/unlit
threshold, because the open joint keeps light in view for most of every lap. The last column
of light.csv is `lit` (above floor + threshold), not in-pass.
`area_frame_w2` = lit pixels in the WHOLE frame below row 130 (where the strip
itself shows) / W². Survives the belt moving: a ruptured belt sags and its light leaves the
band. When the two disagree, trust the frame value and look at the saved image.

This belt has TWO stapled seams ~16 mm apart that cross the strip together, so one "pass"
holds both. `passes.csv` splits them: saturated column groups in x order are `seam1`
(lower x) and `seam2` (higher x), each with area, continuity (rows lit / rows spanned; a
through-gap is ~1.0, pinpoints through staple holes ~0.1) and median run width. `dim_*` is
the brightest group at the dim level (> 110) away from any saturated group -
the intact seam's pinpoints - UNRELIABLE next to a bright open bar at speed: the bar's
bloom competes with them and smear dims them. The intact joint's actual opening is caught
by `seam2` regardless. At the start of this run seam1 is the already-open joint and
seam2 does not exist; events `second_seam_saturated` / `second_seam_continuous` /
`second_seam_alarm` mark the other joint opening.
`edge_top_frac` / `edge_bot_frac` = fraction of lit pixels in 20 rows above / 50 rows
below the band: light AROUND the belt (strip overhang, tracking drift), not through it.
If these rise with a pass, the pass peak is contaminated. `band_mean` = mean brightness
of the band; the belt reads ~50, the bare strip far more.

Pass identity is the light itself (one-joint belt, no ArUco tag). A rip elsewhere
would also be logged as a pass; the frame shows which.

Belt width is an ASSUMED 62 mm (never measured with calipers); it does not enter
`area_w2`, which is dimensionless.

## Launch history — read before analysing
- 03:35 launch: threshold-based pass logic; the open joint kept light in view all lap, so the
  single pass never closed. light.csv rows 03:35-03:40 have `in_pass` semantics in the last
  column and passes.csv row 1 is from this version.
- 03:48 launch (~1 min): peak-based passes but WITHOUT the size gates below. The
  `second_seam_continuous` event at 03:48:59 (area 0.00061, a speck) is from this version:
  IGNORE IT.
- **03:49:35 FINAL launch (PID in recorder.pid): the version to trust.** Passes are local
  maxima of `area_frame_w2` held for 2.0 s; seam1 = largest saturated group in the peak
  frame; seam2 = largest other saturated group >= 110 px away in the SAME frame, needing
  >= 300 px and, for "continuous", >= 25% of W rows; dim candidates bounded at the alarm
  level (bloom rejected). Use passes.csv and events.csv rows at or after
  2026-09-18T03:49:35.
- The intact joint's pinpoints are NOT resolvable at speed next to the bright open bar
  (dim_* mostly empty). Its opening will appear as seam2. That is the event to look for.
- First two minutes of the final run: 42 passes, period 2.81 s (2.74-2.84), seam1 x~945,
  area ~0.056 W², continuity ~0.72, floor 0.0007, 28 fps.

## RESULT — the belt failed at 04:16:31 IST (analysis written 04:40)

**What the recorder captured:** 575 laps of the already-open joint from the final launch
(03:49:35) to failure — 27.0 minutes — then the stop, then the user handling the rig from
~04:29 (hand visible in `rupture_level_00589`; the 0.15–0.25 W² readings from 04:29:44 on
are the bare LED strip with no belt in front of it, NOT passes).

**Degradation curve of the open joint (seam1), 575 laps:** FLAT.
  area        first-quarter median 0.0546 → last-quarter 0.0506 W²  (slope −0.00027/min,
              significant but a 7% drift)
  continuity  0.72 → 0.72
  width       56 px → 56 px
No gradual opening of the light signature before failure.

**The precursor was the lap period, ~15 s before the stop:**
  04:16:14  2.84 s (normal)      04:16:23  3.73 s
  04:16:17  3.14 s               04:16:28  4.62 s
  04:16:20  2.87 s               04:16:36  5.71 s → stopped
The joint's x position also wandered (909 → 1066 → 742 → 848 px) and the light peaks
collapsed (0.055 → 0.015 → 0.005) as it slowed. The belt was slipping and juddering
before it stopped. Band brightness stayed 26–28 throughout the stop: the belt halted in
place, it did not drop.

**Interpretation (one joint, one failure):** a mechanical-fastener joint that is already
open fails SUDDENLY, not by widening. What degrades in the final seconds is belt motion —
speed and regularity — consistent with the joint letting go and the belt losing drive.
This matches the daytime observation that belt speed fell 409 → 306 mm/s as the joint
damaged and recovered to 413 after repair. For PRAVAAH that points at the Hall-sensor
period (and its variance) as the rupture indicator to trust, with the backlit seam
measurement as the confirmation and the evidence image.

**The second (intact) joint did not open.** No `seam2` group ever appeared. The night's
intended experiment did not run to its end; the belt failed at the joint that was already
open. A re-spliced belt and the same recorder would answer the original question.

Recorder stopped 04:34:08 (636 passes counted overall, including post-failure noise).

## Files and git (added 21 Sept)
`light.csv` (7.7 MB, every frame) is tracked as `light.csv.gz` — `gunzip -k light.csv.gz`
restores it byte for byte. `frames/`, the raw `light.csv`, `recorder.pid` and `stdout.log`
are local only. `SHA256SUMS` covers everything here, frames included, so a local copy can be
verified with `shasum -a 256 -c SHA256SUMS`. Analysis and context:
`docs/joint-vision-backlit.md`.
