# Single technical approach slide

Use `pravaah-technical-approach.png` as the single full-slide graphic for
TECHNICAL APPROACH. It is 3840×2160, 16:9, with a white background.
`pravaah-technical-approach.svg` retains editable text, boxes and connectors.

The diagram combines sensing, local analysis and dashboard/operator output.
It replaces the three separate diagrams in the main presentation. More detailed
diagrams can remain outside the one-slide technical approach section.

Suggested short explanation:

“We collect vibration, temperature and belt-speed readings through ESP32
nodes. Our backlit vision logic measures light passing through the joint.
The local gateway validates measurements, checks configured limits and runs
a separate sensor anomaly model. The dashboard displays the evidence, and
an optional relay carries alerts to the connected operator app.”

The slide labels live vision-pass integration as pending and tension/alignment
sensors as planned. Vision was evaluated on saved frames. The app needs an
active connected monitoring session for notifications. The diagram simplifies
the data path; vision readings also pass gateway validation before rule use.

Sources remain the same as the parent diagram set: current gateway/firmware
code, `CLAUDE.md`, backlit vision documentation and the mobile README.

Rebuild from the repository root:

```sh
node docs/diagrams/sih-2026-09-22/technical-approach/render.mjs
```
