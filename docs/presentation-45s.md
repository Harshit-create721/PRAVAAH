# PRAVAAH — 45-second jury film

Use `demo-output/jury-45s-v8-sensors-2026-09-21/pravaah-45s-refined.mp4` full-screen.
The film is silent, leaving room for your voice. Play at normal speed.
The camera, mount and LED backlight are on the 3D model from the first frame.
The revised edit adds visible Hall/IR mounts and a gradual inspection reveal.
The dashboard monitors changing readings from 23–31 seconds. From 31–41
seconds, the alert travels through the gateway to both dashboard and phone.
The real-failure chapter has been removed. The film remains 45 seconds.
The v8 film restores the dark theme. Six sensor housings and matching value
cards highlight in sequence from 1–10 seconds. Planned take-up load cells
and paired belt-alignment switches show labelled simulated readings; these
sensors are not installed on the current rig. No live alarms are claimed.

## Timed voiceover

About 100 words, with a natural speaking pace and brief pauses at each edit.
Practise once with the video before recording; use the timings as cues.

| Time | Say |
|---|---|
| 0–4 s | PRAVAAH combines conveyor monitoring with visual joint inspection. |
| 4–10 s | Speed and vision complete our current sensing. These simulated readings show the planned tension and alignment sensors. |
| 10–17 s | Our inspection design places an LED above the return belt and a camera below. |
| 17–23 s | Bright pixels become open area, normalised by belt width squared. We retain the peak image. |
| 23–31 s | The dashboard updates readings and trends in real time. Rules check limits; machine learning separately flags unusual sensor behaviour. |
| 31–41 s | When a limit is crossed, the same alert reaches the dashboard and operator’s phone, identifying the joint and measurements to inspect. |
| 41–45 s | Now, let me show you the working prototype. |

## Three-minute presentation

| Presentation clock | Segment |
|---|---|
| 0:00–0:20 | State the mining problem and introduce PRAVAAH. |
| 0:20–1:05 | Play the 45-second film with this voiceover. |
| 1:05–2:25 | Show the repaired conveyor running and the actual sensor readings. |
| 2:25–2:50 | Show dashboard alert review and explain the remaining validation steps. |
| 2:50–3:00 | Close with the benefit: evidence to guide inspection. |

## Presenter notes

- The video readings, history and camera pixels are simulated and labelled
  throughout. The monitor reuses the real dashboard's channel and alarm markup,
  with a presentation layout that keeps it readable inside the film.
- The mining conveyor is the target-machine concept. The physical prototype
  is the 1.2 m flat-belt pilot rig. The camera mount in the film illustrates
  the inspection arrangement on the mining twin.
- Backlit vision logic has been implemented and evaluated on saved frames.
  The pilot's automatic pass identity/trigger integration remains pending in
  the current handoff. Do not introduce the animation as a live camera feed.
- W is the belt-band width in the image; the displayed metric is bright-pixel
  area divided by W². The example 0.0200 W² limit is mount-specific, not a
  validated rupture threshold. Recheck calibration after the repair.
- Vision rules are separate from the vibration/thermal/Hall ML model. Its
  score represents deviation from a baseline, not failure probability.
- The added load cells illustrate sensing in the take-up force path; final
  mounting and calibration remain engineering work. Low tension can contribute
  to slip, but this is not a slip-probability measurement. Paired edge switches
  detect misalignment; they do not automatically steer the belt.
  Their displayed force values are examples, not measured rig data or a
  calibrated belt-tension conversion. Alignment is a binary switch status:
  both trips are zero for the centred example, not a millimetre offset.
- The operator notification is a simplified illustration of the existing
  Android alarm flow, with the app connected and monitoring enabled. The app
  displays measured alarm evidence and supports acknowledgement with operator
  write access. The video shows acknowledgement pending; it sends no message.
  The phone notification has no attached camera image, and the animation's
  delivery timing is not a measured latency guarantee.

## LED or laser?

Keep a broad, uniform LED backlight for the implemented transmitted-light
area measurement. Improve diffusion, alignment and shielding first. A laser
line would change the measurement into a structured-light task requiring
different processing and calibration; it is not a drop-in improvement.

Background: [Edmund Optics — machine-vision backlighting](https://www.edmundoptics.com/knowledge-center/application-notes/illumination/backlight-illumination-for-machine-vision/)
and [Basler — structured-light 3D vision](https://www.baslerweb.com/en-sg/learning/robotics-3d-vision/).

## Reproduce

With an offline gateway already running on port 8813:

```sh
node tools/check-demo.js http://localhost:8813
node tools/render-demo-shots.js --url http://localhost:8813 --out demo-output/jury-45s-v8-sensors-2026-09-21
```

The exported format is 1920×1080, H.264/yuv420p, 30 fps, 1,350 frames,
45 seconds, with no audio track. Earlier 60- and 90-second exports remain in
their original directories.
