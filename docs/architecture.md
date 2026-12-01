# PRAVAAH — product diagrams

Two diagrams, both generated from Graphviz sources in `docs/diagrams/` so they
can be re-rendered when the rig changes instead of being redrawn by hand.

For the SIH pitch, use the [presentation diagram set](diagrams/sih-2026-09-22/README.md):
system architecture, backlit vision workflow and alert delivery, in the film's
dark palette. Each includes an editable SVG and a 4K PNG. Those simplified
diagrams reflect the newer backlit vision work and planned tension/alignment
sensors; the detailed Graphviz diagrams below retain their earlier snapshot.

| Diagram | Source | Answers |
|---|---|---|
| System architecture | `diagrams/architecture.dot` | What are the parts, where does each one run, what talks to what |
| One reading, end to end | `diagrams/sample-path.dot` | What happens to a single sensor frame, and where the system refuses to guess |

## 1. System architecture

![PRAVAAH system architecture](diagrams/architecture.svg)

Four layers, top to bottom: the instrumented conveyor, the transport that gets
frames off it, the single-process on-site gateway, and the people reading it.

The gateway is deliberately one Node process (`server/index.js`) that *is* the
MQTT broker, the validator, the database and the web server. That is what makes
the install "copy the folder, run `npm start`", and it is why the whole product
keeps working with the site's internet down — the relay in layer 4 is an
addition to the local dashboard, never a dependency of it.

## 2. One reading, end to end

![The path of one sensor reading](diagrams/sample-path.svg)

This is the one to have on screen when someone asks *"how do you know the
numbers are real?"* Every branch is a code path: the reject route
(`schema.js` → `rejects` table → **NO SIGNAL**), the per-joint baseline that
makes each splice its own reference, the 3-sample debounce before an alarm, and
the ML model reported beside the rules rather than as their verdict.

## Conventions used in both

These match the non-negotiable principles in `CLAUDE.md`, and the diagrams are
wrong the moment they stop matching:

- **Dashed = not instrumented today, or off by default.** The camera node, the
  SCT-013 current transformer, the right-hand marker sensor, the WiFi firmware
  path and the relay publisher are all drawn dashed and say why. Solid-lining
  one of them to make a slide look fuller is exactly the claim the roster
  exists to prevent.
- **Red = the honesty branches** in the reading diagram: rejection and alarm.
- The conveyor is labelled as what it *is* — a 1.2 m pilot test rig — while the
  dashboard's twin models the target mining machine. Same split as
  `label` vs `siteLabel` in `server/config.js`; see the decision in `CLAUDE.md`.

## Re-rendering

Needs Graphviz (`brew install graphviz`). Both PNG and SVG are committed so the
diagrams survive in a repo checkout without the toolchain.

```sh
cd docs/diagrams
for d in architecture sample-path; do
  dot -Tsvg "$d.dot" -o "$d.svg"
  dot -Tpng -Gdpi=170 "$d.dot" -o "$d.png"   # raise dpi for print/poster
done
```

## When to update them

- A sensor is actually fitted → move it from dashed to solid, and add its
  channels. The camera node is the next one due.
- A new channel, rule or API route → the gateway layer names them explicitly.
- A known issue is fixed or found → the architecture diagram references KI-4 by
  id only; the table in `CLAUDE.md` stays the register.
