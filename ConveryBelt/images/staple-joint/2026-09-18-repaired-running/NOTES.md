# Stapled joint — REPAIRED, belt running

Captured 2026-09-18, after the staples were replaced. 10 peak frames from a
633-frame / 22 s burst at 30.3 fps.

**The camera was moved between the damaged and repaired captures.** Absolute mm
figures therefore carry extra uncertainty (scale estimates ranged 8.8-11.5 px/mm
across the sets). The dimensionless dark-seam-area fraction is the comparator to
trust: it is a fraction of belt area, independent of camera distance and of the
assumed 62 mm belt width.

## Damaged vs repaired

                        dark seam area   median gap   max gap   wire coverage
  damaged, stopped          0.048          2.33 mm    11.6 mm       0.269
  damaged, running          0.020          5.81 mm    12.2 mm       0.261
  repaired, running         0.001          1.16 mm     2.21 mm      0.439

Open seam area fell 20-48x. Max gap fell from ~12 mm to 2.2 mm.

The comparison is CONSERVATIVE: the repaired frames carry MORE motion blur than
the damaged ones (the belt now runs faster), and smear inflates apparent gap
width. The repaired gap measured smaller regardless.

## Why this metric and not staple counting
A staple counter scored 7-10 on twelve identical frames of a STOPPED belt whose
true count was 10, and 0-2 on running frames. Discrete object counting is
brittle: every staple is a yes/no decision that glare can flip. The continuous
area measure separates the two joint states by more than an order of magnitude.

## Belt speed recovered
Pass period 2.90 s, sd 0.04 -> 413 mm/s. The 6 Sept baseline was 2.93 s /
409 mm/s. With the damaged joint the speed had fallen to 348, then 319, then
306 mm/s over the session.

So joint damage also registered on a non-vision channel. CAVEAT: re-stapling
changed belt tension and effective length too, which affects drive grip, so
"damage caused drag" is NOT established from one observation. Cross-check with
the Hall sensor.

## Still true
- One joint, one repair. This shows the MEASUREMENT discriminates. It does not
  validate a model, and there are no fault labels here.
- Belt width still never measured with calipers.

## Final metric definition (what vision_node.py implements) and its calibration

`seam_open_area` = count of near-black pixels (gray < 70) inside the belt band,
divided by belt_width_px². Belt band = rows between the detected belt edges;
columns = those whose mean brightness in the band is 0.6-1.6x the band median
(excludes the frame, pulley and background). No seam localisation at all.

Why this exact definition, after the alternatives failed on these frames:
- Localised windows (one belt-width around the seam) collapsed the separation,
  because seam localisation is unreliable on smeared frames: half the damaged
  running frames returned 0 (seam not found), one repaired frame 0.063.
- Relative darkness thresholds (0.5-0.65 x belt median) all overlapped: they
  count shadows. A THROUGH-gap is near-black regardless of lighting; shadows
  are mid-dark. Absolute is physically right here.
- Normalising by visible belt area separated but depended on field of view.

Per-frame values, this definition:
  damaged stopped   0.75-1.07   (median 0.94)
  damaged running   1.12-1.75   (median 1.31)
  repaired running  0.34-0.44   (median 0.40)   <- CLEAN, x2.55 margin

config.js seamOpenAreaLimit = 0.7.

The repaired floor (~0.4 W²) is shadow and dark tape along the visible band
(1.6-1.9 belt-widths of belt in view), not seam. It scales with how much belt
the camera sees, so the limit is per-mount: re-measure a sound joint if the
camera moves. Same caveat as every absolute limit in config.js.
