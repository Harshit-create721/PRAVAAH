# PRAVAAH — SIH presentation diagrams

Three 16:9 diagrams in the accepted dark teal palette. Each has a 3840×2160
PNG for inserting into slides and an SVG with editable text, shapes and arrows.
The SVG canvas is 1920×1080; it scales without losing resolution. Use Arial
when editing to preserve text spacing.

**For the user's white PowerPoint background, use the [white-slide versions](white/README.md).**
They retain the same diagrams with dark text, teal accents and a pure white
canvas. Rebuild them with `node docs/diagrams/sih-2026-09-22/render.mjs --theme white`.

**Only one technical approach slide is available:** use the
[single combined diagram](technical-approach/README.md) in the main pitch.
It combines the essentials from the three diagrams with larger type.

The latest version is the [visual slide with real interface screenshots](technical-approach-real-ui/README.md).
It retains the project conveyor, camera/backlight and gateway renders, and
replaces the monitor/phone mockups with the production dashboard and native
Android app captured using recorded pilot data. The earlier
[visual one-slide version](technical-approach-visual/README.md) is preserved.

| Diagram | PNG | Editable SVG | Suggested explanation |
|---|---|---|---|
| System architecture | [PNG](01-system-architecture.png) | [SVG](01-system-architecture.svg) | Sensors feed the local gateway; rules and sensor ML support the dashboard, with optional remote access. |
| Backlit joint inspection | [PNG](02-vision-workflow.png) | [SVG](02-vision-workflow.svg) | Light passing through a splice becomes a normalised area measurement, evaluated per identified pass. |
| Alert delivery | [PNG](03-alert-delivery.png) | [SVG](03-alert-delivery.svg) | The gateway records one alarm and delivers its measured evidence to the dashboard and connected operator app. |

For a short pitch, use architecture as the overview. Vision and alert delivery
can support the technical explanation or serve as backup slides for questions.

The diagrams preserve the current implementation status:

- Vibration, IR temperature and Hall speed use the pilot sensor path.
- Load-cell and alignment sensing remain planned. No invented readings appear.
- Backlit vision logic has been evaluated on saved frames; automatic pilot
  pass integration is pending. The configured belt band, per-pass peak and
  steady-state gate are shown. Limits depend on the camera/lighting mount.
- Sensor ML describes deviation from a baseline and stays separate from joint
  vision rules. It does not predict a fault mode or remaining belt life.
- The remote relay is optional and off by default; local dashboard operation
  does not depend on it. Android notifications need a connected monitoring
  session. Operator acknowledgement is a human action, not an automatic stop.

Sources checked: `CLAUDE.md`, `docs/joint-vision-backlit.md`,
`server/index.js`, `server/rules.js`, `server/config.js`,
`firmware/pravaah_serial_node/pravaah_serial_node.ino`, and `mobile/README.md`.
The older detailed Graphviz diagrams remain unchanged.

Rebuild from the repository root using the installed Playwright/Chrome:

```sh
node docs/diagrams/sih-2026-09-22/render.mjs
```

All diagrams were rendered and visually reviewed. Text stays inside the slide
safe area. Files were generated from native SVG objects, without image models.
