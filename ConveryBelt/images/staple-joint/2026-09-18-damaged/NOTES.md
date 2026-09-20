# Stapled joint — DAMAGED state, before repair

Captured 2026-09-18 from the UVC camera mounted below the return run, aimed up.
Belt **stopped**. These are the pre-repair condition of the staple-laced joint.

Why these exist: the damage in these frames cannot be recreated once the staples
are replaced. They are the only record of this failure state, and they are the
test case the staple detector has to work against.

## Setup as measured on these frames
- 1920x1080, UVC camera, OpenCV index 0 (AVFoundation). Index is enumeration
  order and shifts when other cameras are plugged in — re-check before trusting it.
- Scale ~9.9 px/mm. **Derived from an ASSUMED 62 mm belt width**, which is a
  template-tracking estimate, not calipers. Every mm figure below scales with it.
- Belt mean 123 vs background 87, zero clipped highlights, sensor noise sd 1.7,
  belt-edge gradient FWHM 1-2 px (~0.1 mm) — genuinely in focus.

## Condition measured, not estimated
- Seam gap: median 2.4 mm, range 0.3-9.3 mm across the belt width.
- About 10 staples visible. Several skewed, one wire detached and lying off the
  seam line, and multiple stretches of open seam with no staple at all.

## Known detector gotcha
Naive bright-wire thresholding finds only ~7 of the ~10 staples: glare merges
neighbours and the seam is not axis-aligned. A detector must fit the seam line
first, then sample perpendicular to it.

## Not in these frames
Motion blur. Every frame here is a stopped belt. At 409 mm/s and 30 fps the belt
travels 13.6 mm between frames, and the within-frame smear is unmeasured.
