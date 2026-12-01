# Technical approach with real interface screenshots

Use **pravaah-technical-approach-real-ui.png** on the white TECHNICAL APPROACH
slide. It is a single 3840×2160 image (16:9). The SVG embeds the same source
images and retains editable labels and connectors. No PPTX file is implied.

The dashboard and phone mockups have been replaced with screenshots of:

- The running production web dashboard, without demo mode. The screenshot
  shows its real condition, channel, vibration-history and alarm panels.
- The installed native Android APK, `mobile/builds/pravaah-ml-2026-09-07.apk`,
  running in an Android emulator. The slide uses its Overview screen.

Both interfaces received the same isolated playback of the actual September 6
pilot recording, segment S005, at 1×. Measured values are unchanged; replay
updates timestamps and records playback provenance. These are real interfaces
with **recorded pilot data**, not screenshots of the conveyor operating today.
The selected segment had no active alarms; no alarm was fabricated for the
screenshots. The desktop and app were captured at different moments in the
same playback session.

The existing project renders supply the conveyor, camera/LED cutaway and
gateway concept. The gateway image represents the processing role, not a
photograph of the pilot laptop. Sensor ML stays separate from threshold rules.
The optional relay is shown as an architectural path; these captures used the
local network path.

The user subsequently reported that integration testing is complete. The
current slide removes “Pass integration pending”, the subtitle and both bottom
notes. Tension and belt alignment now have callouts attached to their existing
3D hardware, alongside the original three sensors. Parenthetical labels show
MLX90614, ADXL345, A3144 Hall sensor, load cell, paired edge switches, and USB
camera + LED. No specific load-cell or edge-switch part number is recorded in
the project, so those labels use the documented sensor type. These are diagram
changes; no new telemetry channels or readings were introduced.

The screenshot provenance above remains applicable despite removing the
bottom-right caption. The previous slide and renderer are retained in
`revisions/before-integration-update/`.

## Technology labels added September 23

The slide now identifies ESP32 nodes, the USB/MQTT transport, Python + OpenCV
vision, the Node.js HTTP API, WebSocket updates, IsolationForest sensor ML,
SQLite storage, the HTML/CSS/JavaScript dashboard and React Native + Expo app.
These are compact annotations alongside the existing assets.

The user mentioned React for the dashboard and Express for the API. This
checkout instead serves `web/index.html` and DOM-based `web/app.js`, and
`server/index.js` uses `node:http.createServer`. Neither React nor Express is
a gateway dependency in the root `package.json`. `mobile/package.json` does
confirm React Native and Expo. A clarification about a newer React/Express
version was requested; pending that information, the labels follow the source
used for these screenshots. No framework migration was performed.

Other label sources: `server/store.js` for SQLite, `edge/vision_node.py` for
Python/OpenCV, `ML/SIH-2026/ml/train.py` for IsolationForest, and the existing
firmware/transport documentation for ESP32 and MQTT. Preserved the preceding
slide in `revisions/before-tech-stack-2026-09-23/`. Rendered and visually
reviewed the revised PNG and SVG; physical anchor and text checks pass.

## Retained screenshots

- `assets/dashboard-overview.png`: full dashboard overview, 2880×2160.
- `assets/dashboard-readings.png`: full data workspace, 2880×2160. The slide
  uses an unchanged crop of the first two columns, without rewriting any UI.
- `assets/app-overview.png`: native app Overview, 1080×2400, used on the slide.
- `assets/app-trends.png`: native app temperature-history screen.
- `assets/app-trends-detail.png`: scrolled history detail.
- `assets/app-readings.png`: scrolled overview with ML and sensor readings.

Screens remain unretouched. Full screenshots are supplied separately for
inspection at their original resolution. The slide allocates separate space
to the desktop and app with no screenshot overlap.

## Rebuild the slide

```sh
node docs/diagrams/sih-2026-09-22/technical-approach-real-ui/render.mjs
```

The render checks sensor leaders against the original 3D housing anchors,
checks text bounds and checks text-to-text overlap. PNG integrity/dimensions
were verified and the completed composition was visually reviewed.
`layout-check.json` records layout checks. `capture-provenance.json` records
source file hashes, dimensions and native APK identity.

## Refresh screenshots

Start an isolated gateway from the repository root, with its own database:

```sh
node --input-type=module -e 'import config from "./server/config.js"; config.http={host:"127.0.0.1",port:8813}; config.mqtt={...config.mqtt,host:"127.0.0.1",port:1885,url:"mqtt://127.0.0.1:1885"}; config.relay.enabled=false; config.storage.file="demo-output/technical-slide-real-ui.db"; config.siteLabel="Pilot test rig · recorded playback"; await import("./server/index.js");'
```

In a separate terminal:

```sh
node tools/replay-recording.js --dir BeltData/2026-09-06T17-29-57.647Z-a70e3e55-cleaned-v1 --mqtt mqtt://127.0.0.1:1885 --from S005 --limit 1 --speed 1 --gap 3 --loop
node docs/diagrams/sih-2026-09-22/technical-approach-real-ui/capture-dashboard.mjs
```

The capture script uses ordinary page scrolling and native trend/component
filters. It waits for sensor data and a confirmed ML baseline window. It does
not change application markup, styling, readings or chart traces. A playback
loop includes the original segment boundary gap, so wait for fresh data if
capturing manually. `assets/dashboard-capture.json` records the gateway state
and the absence of browser page errors at capture.

For Android, launch the existing `Pravaah_API_36` AVD in read-only mode without
snapshot saving, install the APK, and use Connection settings. Use
`http://10.0.2.2:8813` as both the primary test address and LAN fallback.
The local gateway does not expose the cloud `/subscribe` endpoint, so the app
falls back to its actual LAN `/ws` endpoint. Leave the write token empty and
background monitoring disabled. Capture the desired screen with:

```sh
adb -s emulator-5554 exec-out screencap -p > docs/diagrams/sih-2026-09-22/technical-approach-real-ui/assets/app-overview.png
```

Stop the replay, isolated gateway and task-owned emulator after capture. The
September 22 capture session was stopped after verification. Production
gateway storage, application source, movie source and video masters were not
changed for this revision.
