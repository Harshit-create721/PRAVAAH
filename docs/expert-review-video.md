# Industry specialist review with working dashboard

Delivered video: `demo-output/expert-review-2026-09-29/PRAVAAH-industry-review-dashboard.mp4`

The supplied portrait review, `docs/WhatsApp Video 2026-09-25 at 00.36.23.mp4`,
appears on the left. The actual production dashboard appears on the right,
showing the conveyor model, changing measurements, signal history and alarm
status. The full review and original AAC audio are preserved. Delivery is
1920×1080, 30 fps, H.264/yuv420p, 30.600 seconds, approximately 8.3 MiB.

## Data provenance

The sensor boards were not connected during this edit. The dashboard therefore
uses real recorded pilot measurements, clearly labelled as recorded playback
in the video. This is not a fresh live hardware capture or a simultaneous
recording of the specialist and prototype.

Source: `BeltData/2026-09-06T17-29-57.647Z-a70e3e55-cleaned-v1`, segment S005,
replayed at its original speed through an isolated gateway, MQTT and the
dashboard's existing WebSocket connection. The values and alarm state are not
scripted. This segment has no open alarms. Capture waits for a continuous
interval to avoid the replay's intentional offline gap between segments.

`tools/expert-review-layout.css` rearranges existing dashboard panels only in
the capture browser. It does not alter measurements or the normal application
layout. No simulated presentation mode or generated imagery is used.

## Reproduce

Run the following from the repository root in separate terminals. The isolated
gateway launcher disables the public relay and uses a separate database.

```sh
PRAVAAH_HTTP_PORT=8813 PRAVAAH_MQTT_PORT=1885 node tools/gateway-offline.js --db demo-output/expert-review-2026-09-29/review-capture.db
```

```sh
node tools/replay-recording.js --dir BeltData/2026-09-06T17-29-57.647Z-a70e3e55-cleaned-v1 --mqtt mqtt://127.0.0.1:1885 --from S005 --limit 1 --speed 1 --loop
```

Once the replay has three fresh sensor channels:

```sh
node tools/render-expert-review.mjs --url http://127.0.0.1:8813 --recorded --preview
node tools/render-expert-review.mjs --url http://127.0.0.1:8813 --recorded
```

Stop the replay and isolated gateway after rendering. For a fresh capture,
connect the running prototype to its normal gateway and omit `--recorded`:

```sh
node tools/render-expert-review.mjs --url http://127.0.0.1:8811 --out demo-output/expert-review-live
```

The renderer checks that the label matches the gateway's playback state. It
requires at least three fresh sensor channels and an advancing conveyor
animation. Dependencies are the project's Playwright installation, Chrome,
FFmpeg and FFprobe.

## Verification

- FFprobe confirmed duration, 1920×1080, 30 fps, H.264/yuv420p and AAC audio.
- Full video decoded without errors. Original and delivered AAC stream hashes
  matched, confirming the review audio was copied unchanged.
- Thirty gateway snapshots showed fresh channels, changing readings and an
  advancing belt phase; the browser reported no page errors.
- Beginning, quarter, middle, three-quarter and final frames were visually
  reviewed for framing, clipping, readability and layout consistency.

Capture frames, `capture-provenance.json`, the dashboard-only video, previews
and a contact sheet are retained beside the final file in `demo-output/`.
