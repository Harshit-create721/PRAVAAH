# Processed underside belt clips (2026-09-17)

These are analysis-ready versions of the underside clips, which cannot be
reshot. The originals in `../below/` are untouched.

To regenerate:

```sh
python3 process_clips.py                 # everything (~10 min, three clips in parallel is fine)
python3 process_clips.py C008 --reuse-video   # redo joint detection + stills only
```

Nothing in `ConveryBelt/images/` or `ConveryBelt/video/` is tracked by git.

## What is here

| File | Contents |
|---|---|
| `C008_belt.mp4` | **Sharpest take.** 120 fps, 1/1000 s. Joint covered by brown patches. |
| `C007_belt.mp4` | Same setup as C008, with softer focus. |
| `IMG_6646_belt.mp4` | **Only take with the joint uncovered.** 60 fps at ~1/100 s, so each frame has ~4 mm of motion smear. |
| `frames/<clip>/passNN_joint_fNNNNN.png` | Lossless still, one per belt loop. It is the frame where the joint is closest to the centre. |
| `frames/<clip>/clean_fNNNNN.png` | Clean belt, half a loop later. Use these as negatives. |
| `<clip>_manifest.json` | Source hash, processing parameters, measurements, and a label plus joint box for every still. |
| `<clip>_signals.npz` | Per-frame values: joint pixel count and position, and belt brightness before and after correction. |
| `<clip>_before_after.jpg` | Raw frame next to the processed frame for one pass. |
| `process_clips.py` | The script that produced all of the above. |

In every output the belt runs **horizontally and travels left to right**,
which is what `edge/vision_node.py` `find_belt_edges()` assumes. Pixels were
never rescaled, so px/mm matches the source.

## Per clip

| | C008 | C007 | IMG_6646 |
|---|---|---|---|
| Source kept | 0.5 s to end | 0.6–52.7 s | 0–42.0 s |
| Output | 1140×1002, 120 fps, 7105 frames | 1132×1002, 120 fps, 6252 frames | 3826×924, 60 fps, 2520 frames |
| Joint passes (stills) | 20 | 18 | 14 |
| Loop period | 2.933 s | 2.966 s | 2.938 s |
| Belt-edge blur | ~0.7 mm | ~1.3 mm | sharp edges; joint smeared ~4 mm |
| px/mm (estimate) | 14.1 | 14.0 | 13.0 |
| Belt width (estimate) | 62.5 mm | 63.0 mm | 61.8 mm |
| Flicker, belt, 20 Hz alias | 15.2 % → 2.6 % | 21.3 % → 3.2 % | negligible, not corrected |
| Joint | covered by 3 brown patches | covered by 3 brown patches | uncovered, motion-smeared |

The flicker figures come from the script. Re-measuring them on the encoded
files gives 3.5 % (C008) and 3.8 % (C007).

**Why each cut:**
- **C008:** the phone was still rotating for the first 0.3 s.
- **C007:** a finger crosses the lens at 0.1–0.4 s, and the phone tilts as recording stops.
- **IMG_6646:** the operator's face enters the top of the frame at ~42.4 s.

## What was done

1. **Removed mains flicker (C007, C008).** Room light flickers at 100 Hz.
   With a 1/1000 s shutter at 120 fps, belt brightness swung 45–60 % from
   frame to frame, with the colour shifting too, and rolling-shutter bands
   ran along the display columns. Each frame is divided by a smooth
   per-column, per-channel gain, estimated against the clip's temporal
   median. The passing joint and magnet are excluded from that estimate.
2. **Straightened and cropped** to the belt plus 60 px each side.
3. **Brightened** with one fixed gamma per clip (0.46–0.59), never per frame,
   so brightness stays comparable across the clip. Brightening adds no
   detail.
4. **Stripped** all container metadata, including GPS, and the audio.
5. **Detected joint passes, one per loop.** Only detections that fall on the
   loop rhythm are kept.
   - **C007/C008:** the joint is found by the patches' hue, which is flicker-proof: ~17 vs ~80 for the belt, and clean frames have 0 such pixels.
   - **IMG_6646:** the joint is found by its difference from a clean belt.
   - **Joint box:** a joint must cover ≥18 % of the belt width. The magnet never exceeds 15 %, so the box excludes it.

## What these clips cannot do

- **Show the crack in C007/C008.** The joint is under the brown patches, so
  their joint boxes mark *the patches*. A detector trained on them learns
  "brown = joint". Do not use them to train a joint or crack detector.
- **Resolve a hairline crack in any clip.** A ~0.1 mm crack is ~1.4 px wide
  at 14 px/mm.
- **Undo IMG_6646's smear.** Each frame there smears about 4 mm.
- **Fully fix the darkest flicker frames.** When a frame was exposed at the
  bottom of the flicker cycle, almost no light reached the sensor. The
  sampling phase drifts through that point every ~16 s (e.g. C008 around
  21 s). Those frames stay slightly darker and greener.
- **Give exact scale.** The px/mm and belt-width values are **estimates**:
  the joint's frame-to-frame shift divided by the belt speed, from the
  1.20 m loop and the measured period. No ruler was in frame. The three
  clips agree on a belt width of ~62 mm. Check it with calipers before
  using it as config.
- **Hide a slight keystone.** The camera was not perfectly square to the
  belt, so the belt's apparent width varies ~2 % across C008.

## Privacy

The outputs contain no location data. The only container tag left is the
encoder name. **The source clips in `../below/` still contain GPS.**
