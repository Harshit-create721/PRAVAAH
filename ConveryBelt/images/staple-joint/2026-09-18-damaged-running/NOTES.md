# Stapled joint — DAMAGED, belt RUNNING

Captured 2026-09-18, same camera and framing as ../2026-09-18-damaged (which is
the same joint stopped). The camera was NOT moved between the two sets, so the
two are directly comparable at 9.86 px/mm.

These are the 10 darkest frames from a 360-frame / 12 s burst, i.e. the frames
where the joint was crossing the field of view.

## Measured
- 30.3 fps sustained (median inter-frame 33.0 ms).
- Joint passes at t = 1.3, 4.95, ~8.3, 11.78 s -> period ~3.45 s.
  Belt speed ~348 mm/s over the 1.2 m loop.
  NOTE: the 6 Sept session recorded 2.93 s / 409 mm/s. This run is ~15% slower.
  Unexplained - worth checking against the Hall sensor before trusting either.
- Belt travel between consecutive frames: 11.6 mm.

## CORRECTED: there IS motion blur, about 1 mm

An earlier version of this file claimed no measurable blur. That was wrong. The
metric behind it took the gradient-peak width of the STRONGEST edge in a window,
which floors at 1 px and reports the sharpest feature present rather than the
typical smear, so it read 1.0 px on stopped and running frames alike.

Measured properly, by averaging the seam's intensity transition over 130-190
aligned row profiles (10-90% width):

  stopped                16 px
  running (earlier take) 28 px  -> excess 12 px = 1.24 mm
  running (later take)   25 px  ->  excess 9 px = 0.93 mm

Corroborated by directional gradient energy over the staple row (horizontal /
vertical, lower = smeared along travel): stopped 2.85, running 0.85 and 0.68.

So smear is ~1 mm, implying a shutter around 3-4 ms (1/250 to 1/330 s) at
~306 mm/s. Not the sub-0.2 mm originally claimed.

## What that means in practice
- **Staple counting works at speed.** Legs are ~0.5-0.8 mm wide at a 5-7 mm
  pitch, so ~1 mm of smear widens them but leaves them separable.
- **Seam-gap width does NOT survive it cleanly.** The gap is only ~2.4 mm
  median, so ~1 mm of smear is a large fraction of the quantity being measured.
  Either gate gap measurements on the sharpest frames of a pass, or get roughly
  5x more light to reach ~1/1500 s and bring smear under 0.2 mm.

## Caveat
9.86 px/mm still derives from an ASSUMED 62 mm belt width, never measured with
calipers. Every mm figure scales with it, including the speed above.
