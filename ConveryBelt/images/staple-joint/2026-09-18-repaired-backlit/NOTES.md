# Repaired joint, BACKLIT (LED strip inside the loop), belt running

Captured 2026-09-18 after the user fitted a green LED strip between the runs,
behind the return run from the camera. Front light off; belt reads ~48/255.
`sound_backlit_*` are the frames a naive whole-band metric ranked highest -
they are WRONG and kept as the cautionary example (see below).
`seam_peak_*` are true seam-lit frames from an inset band.

## What transmits on a repaired stapled joint
A continuous hairline of light along each seam, brighter at a few spots. Two
seams are visible now (columns ~872-886 and ~1038-1055). So a sound mechanical
splice is not optically closed; the baseline is small but not zero.

## The trap: light AROUND the belt, not through it
With the band set to the full belt (rows 363-892) the per-pass "peak" was
0.041-0.048 W^2 - and every one of those frames showed no seam light at all.
The bright pixels were a ~350 px horizontal run in the bottom 40 rows: the LED
strip visible PAST the belt's bottom edge while the joint passed (the belt is
~2 mm narrower across the splice, measured earlier). Trimming the band to rows
380-840 took those frames to exactly 0.0000.

Fix both ways: keep the strip from overhanging either belt edge in the
camera's view, and set --belt-band inside the edges.

## Measured with the inset band (380-840, W = 460 px), 8 passes
  frames lit per pass        1-3 (the seam saturates only when directly
                             between strip and lens; the tag frame is
                             usually NOT the lit frame -> node publishes the
                             PEAK over --pass-window-s)
  per-pass PEAK area(V>240)  0.0018-0.0052 W^2
  between passes             <= 0.0001 W^2
  period                     2.82 s, sd 0.03 (~426 mm/s)

Lit WIDTH per row was also tried (hairline should be ~1-2% of W, a rupture
~19%): saturation bloom around bright spots inflated it to 0.08-0.18 W on the
sound joint, so it is no cleaner than area. Channel stays as area.

## Limit
config.js seamOpenAreaLimit = 0.02: a SENSITIVITY CHOICE with x3.8 headroom
over the worst sound pass; 1.2 mm full-width opening on a 62 mm belt. The
damaged joint's 12 mm gap would read ~0.19. No damaged frames were captured
backlit (joint already repaired) - the graded damage series should be done in
this configuration.
