# Visual technical approach — one slide

Use `pravaah-technical-approach-visual.png` in the white TECHNICAL APPROACH slide.
It is 3840×2160 (16:9). The SVG embeds the same imagery and keeps the labels,
callouts and connectors editable; the 3D renders themselves are raster assets.

Five images come from the existing project: the mining conveyor model, its
camera/LED inspection cutaway, and the film's gateway, dashboard and phone.
No generative images, fabricated device screenshots or new example readings
were introduced. Screen values come from the existing fenced `demo-mode.js`
snapshot at 38 seconds and are labelled as simulated demo UI on the slide.
The film's dashboard reuses actual channel/alarm markup.

Sensor leaders use the projected, visible housing anchors from the conveyor
renderer. The camera callout connects to a close-up of the actual inspection
geometry. Planned tension/alignment sensing and pending live vision-pass
integration remain labelled. The gateway depicts the on-site processing role;
it is the film's concept device, not a photo of the pilot laptop.

The white composition was visually reviewed; the device images have transparent
backgrounds, so the monitor/phone grouping has no white rectangular cutouts.
Browser capture reported no page errors, anchor checks passed and all text
remained within the safe area. The isolated preview gateway was stopped.

Rebuild the composition using the retained images:

```sh
node docs/diagrams/sih-2026-09-22/technical-approach-visual/render.mjs
```

To refresh images, first run an isolated gateway at 127.0.0.1:8813 with relay
disabled and its own demo-output database, then run `capture-assets.mjs` in
this directory. Capture changes only the browser's presentation styles; no
application or film source is modified. `assets/anchors.json` preserves the
camera projection/crop mapping used by the attached sensor callouts.
