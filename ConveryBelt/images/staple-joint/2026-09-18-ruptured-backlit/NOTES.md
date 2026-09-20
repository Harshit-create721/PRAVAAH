# RUPTURED joint under backlight — 2026-09-18, ~03:10 IST

The user reports the stapled joint ruptured while the belt ran with the LED strip
fitted. Room dark, LED on. Two lossless frames captured. A front-lit reference frame
was requested to record the geometry (PENDING at time of writing).

## Measured (V = brightest channel, lit = V > 240)

                                   band 380:840        whole frame below row 130
  ruptured (this)                   0.0013-0.0015        0.0196-0.0198 W²  (~4,150 px)
  sound joint, per-pass peaks       0.0018-0.0052        0.0042-0.0066 W²
  sound joint, no seam in view      0.0000               0.0093 W²  (edge overhang, see below)

The transmitted light is a single vertical shaft ~40 px wide (columns 940-980), rows
130-410, i.e. ~300 rows ABOVE where the seam ran while the belt was intact. The band
brightness fell from ~50 to 27.

## What this teaches
1. **A rupture is a geometry event.** The belt sagged; the light left the band chosen
   for the running belt, and the band metric read LOWER than a sound pass. Any fixed
   region of interest under-reads a real rupture. The recorder now also logs a
   whole-frame transmitted area and flags band-brightness shifts.
2. Whole-frame, the rupture is x3-4.6 above sound seam peaks - at the 0.02 alarm
   limit, not the x10 predicted from a 12 mm gap seen square-on. We are seeing the
   opening obliquely in a sagging belt; the light that reaches the lens depends on
   the angle between strip, gap and camera.
3. The "sound, no seam" whole-frame figure (0.0093) is higher than the sound seam
   peaks because it includes the strip showing past the belt edge. Whole-frame is
   robust to belt movement but NOT to strip overhang. Both fixes still apply: keep the
   strip inside the belt edges; use both numbers.

## Not yet known
- Whether the belt is fully parted or opened at the joint (front-lit frame pending).
- Whether the motor is still running.

## Ruptured vs intact seam IN THE SAME FRAME (ruptured_peak_*.png)
This belt has two stapled seams. One parted, one did not. Same camera, LED, instant.

                              ruptured shaft      intact seam
  saturated area (V>240)       0.0198 W²           0 (no saturated pixel at all)
  lit area (V>150, incl bloom) 0.1207 W²           0.0010 W²        (x120)
  continuity of lit run        1.00 (281/281 rows) 0.12 (47/376 rows)
  run width across seam        median 10 px, max 27 median 4 px, max 8
  mean V of lit pixels         249                 172

The intact seam is a chain of isolated pinpoints (staple holes, hairline); the
rupture is a continuous saturated bar. CONTINUITY of the lit run along the seam
separates them as sharply as area does and is less sensitive to LED brightness and
seam position under the strip. Candidate second channel: seam_lit_continuity (0-1).
Not built; proposed 2026-09-18 03:35.
