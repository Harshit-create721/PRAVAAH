# PRAVAAH film revision — shot plan

Asset audit: the conveyor is procedural geometry in `web/app.js` and
`web/scene3d.js`, depth-rendered by the project's custom WebGL viewport.
There is no Blender/GLTF asset to replace. Belt, roller and load travel come
from `web/belt-motion.js`. The film adds its inspection hardware in
`web/demo-hardware.js`. Keep these assets and the 45-second narration timing.

The first edit failed visually at 11.2 seconds: geometry disappeared halfway
through a zoom. Hall/IR sensor callouts projected correctly but their physical
housings were occluded on the far side. The LED's downward face was hidden by
the high viewing angle. These are composition/visibility problems.

| Shot | Purpose / framing | Camera start → end / lens | Target & movement | Duration | Lighting / motion | Graphics | Edit |
|---|---|---|---|---|---|---|---|
| 01 Hero | Establish the complete machine and begin sensor tour | Three-quarter wide → slightly closer; long product lens | Complete conveyor; restrained dolly and orbit | 0–4 s | Same studio lights and real belt motion; vibration housing highlights at 1 s, IR at 2.5 s | Six compact readings; active ring, large attached value label and matching card | Continuous into 02 |
| 02 Instrumented machine | Locate all sensing hardware and show values | Medium-wide side view; same lens | Hall at 4 s, camera at 5.5 s, load cell at 7 s, alignment at 8.5 s | 4–10 s | Only selected sensor assembly brightens; the machine remains readable | Six cards stay visible; two planned sensors show labelled simulated force / binary alignment status | Return to original four cards at 10 s, ease toward station |
| 03 Inspection reveal | Explain where the close-up comes from | Full machine → station detail; dolly closer, small tilt below LED | Camera, return strand and LED stay spatially registered | 10–17 s | Visible warm-white LED diffuser; mild key and rim; correct belt travel | “Surrounding frame hidden for clarity”; camera / LED / return belt | Surrounding geometry dissolves over 0.9 s, no one-frame disappearance |
| 04 Measurement insert | Show optical measurement | Detail angle gently rises; restrained macro framing | Camera lens, light and joint; subtle slider | 17–23 s | Keep diffuser visible at changing angle; repeated joint passage | Peak image → counted mask; normalised area | Restore context with matched dissolve |
| 05 Detection | Show real-time dashboard monitoring | Pull back to left-hand machine; desktop monitor turns gently into view at right | Actual dashboard reading rows, changing values and moving history | 23–31 s | Same simulated measurements drive model, monitor and ML; no new fault claims | Three actual channel rows plus signal history and the steady-speed vision gate | Monitor stays on screen into the delivery shot |
| 06 Action | Show one alarm reaching both operator screens | Conveyor at left; smaller gateway below it; monitor at centre; slightly smaller phone rotates in at right | Joint/camera station → gateway → dashboard and phone; clear space between all devices | 31–41 s | Amber source pulse splits into two delivery paths; both screens settle | One short caption per device; enlarged native alarm title and measurements; no duplicate evidence panel | Chart fades out before alarm fades in; readable hold, then fade into the closing hero |
| 07 Closing hero | Hand off to the physical rig | Return to wide three-quarter view | Complete conveyor; slow settle | 41–45 s | Consistent studio treatment | Closing line and prototype handoff | End on stable hero |

Lens values in this renderer are projection units, not a physical camera's
millimetres. Dolly uses camera distance to produce real parallax; focal length
only changes modestly for the inspection insert. Avoid depth of field here:
the camera, light, belt and sensor brackets all carry technical information.

Preview stills and the 9–13 / 22–25 second transition sequences before the
master. Verify visibility by depth-picking each callout endpoint against the
rendered scene, then inspect images. Render named shot sequences and individual
clips, assemble with FFmpeg, and inspect frames from the encoded master. Keep
the prior film and source snapshot intact.

The notification is a presentation illustration of the implemented alarm
event → connected Android app → local notification path. Gateway broadcasts
are in `server/index.js`; mobile event delivery, notification content and
tap-to-open routing are in `mobile/src/store/useRelay.ts`,
`mobile/src/notifications/notifier.ts` and `mobile/app/_layout.tsx`.
Show monitoring enabled and acknowledgement pending. Do not depict SMS,
WhatsApp, a confirmed human response, or an image attachment on the phone:
those are not part of this notification payload. Delivery timing is editorial,
not a measured latency. All simulated data stays within `demo-mode.js`.

The user rejected the first static alert-card treatment. The revised shot
uses a CSS 3D phone with separate front/back/edge surfaces and a raised screen
notification, plus a dimensional gateway graphic. Conveyor motion remains an
actual WebGL camera move. Both scenes are deterministic in film time. Preview
the moving delivery shot before rendering the complete master.

The dashboard extension reuses read-only copies of the real `chan-row` and
`alarm` markup rendered by `web/app.js` from the fenced demo snapshot. Its
three live readings and history use the same state/time as the machine. Add
the optical alarm only inside `demo-mode.js`, with the existing steady-speed
gate and rule severity. The monitor first shows signal history, then the joint
alarm when the delivery animation reaches it. No empty/healthy alarm state is
shown while other thresholds are breached. Clone no IDs or action handlers;
strip wall-clock age text so captured frames stay deterministic. This is a
simulation of real-time monitoring, not a recording of a connected rig.

The v6 cleanup responds to an overcrowded delivery frame. Remove the repeated
source evidence/thumbnail, numbered explanations and extra device captions.
Keep only the native alarm title and measured message in the monitor insert;
omit its maintenance paragraph and action controls, which remain available in
the real dashboard. The chart must become fully invisible before alarm text
appears. Move the gateway below the conveyor, clear of the monitor, and route
the phone branch beneath the monitor stand. Align short captions on one baseline.
Check spacing throughout the entry, reading hold and exit, not just one still.

The user removed the “Learn from a real failure” chapter. Its five seconds
are reassigned to monitoring (+2 s) and delivery/reading hold (+3 s), retaining
the 45-second runtime. Remove its chart, heading and narration from the film;
preserve the underlying experiment documentation and previous exports.

The user rejected the v7 light palette. V8 restores the accepted dark film,
dashboard and phone. Keep v6 device spacing, camera movement, action timing
and the 45-second runtime. Retain the removal of inherited panel/drawer shadows.

New hardware is a proposed arrangement: load cells in the tail take-up force
path and paired edge switches beside the belt. At the user's request, v8 adds
explicitly simulated take-up force examples and centred / left-right trip
readings to the opening. Values originate only in `demo-mode.js`; no gateway
channels or rules are added. This is not a calibrated belt-tension conversion,
millimetre centre offset or slip probability. Alignment stays centred because
the depicted belt does not drift. Both new cards and active labels disclose
their planned/simulated status. The six-card strip returns to four at 10 s.
Manufacturer references supporting the concept:

- [DFE: conveyor tension measurement](https://dfe.com/applications/conveyor-belt-tension-measurement/)
- [Fenner Dunlop: low pretension as a belt-slip cause](https://problemsolver.dcbportal.com/belt-slips/)
- [4B: paired belt-alignment switch mounting](https://www.go4b.com/usa/technical-support/product-manuals/belt-misalignment/touchswitch-belt-alignment-sensor-manual.pdf)
