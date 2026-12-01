# PRAVAAH — diagrams for white presentation slides

All three diagrams use a pure white background, dark text, teal connectors
and restrained pale fills. Gold dashed paths identify pending, planned or
optional elements. The content and layout match the original diagram set.

- `01-system-architecture`: sensing, local gateway, dashboard and optional app link.
- `02-vision-workflow`: backlight geometry and joint-area measurement.
- `03-alert-delivery`: alarm evidence, delivery and operator response.

Insert the PNGs directly into your white slides. Each is 3840×2160 pixels
(16:9). SVG versions contain editable text, shapes and connectors and scale
without losing resolution. The font is Arial.

Planned tension/alignment sensors and pending pilot vision-pass integration
remain labelled. The remote relay is optional; app notifications require a
connected monitoring session. No sensor readings are invented.

Rebuild from the repository root:

```sh
node docs/diagrams/sih-2026-09-22/render.mjs --theme white
```

The parent README lists implementation sources and suggested captions.
