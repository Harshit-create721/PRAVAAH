# Team Hunterz — PRAVAAH submission script

Three-minute recording plan, revised 23 September 2026.

The opening is a short acted scenario. It leads into the existing 45-second
animation, followed by footage of the physical prototype and the expert's own
feedback. The animation stays at normal speed. Its simulated readings remain
distinct from the subsequent prototype footage.

## 0:00–0:20 — Opening skit and introduction

Show the stopped conveyor, then the two presenters. Keep the acting natural.

**Friend, looking at the conveyor:**

> The conveyor's stopped. The whole line is waiting.

**You:**

> Could we have spotted the warning signs earlier?

Brief pause. Turn towards the camera.

**You:**

> That's the problem we're tackling. We're Team Hunterz, and this is PRAVAAH.
> Here's how it works.

Cut directly to the animation.

## 0:20–1:05 — Existing animation with voiceover

Use `demo-output/jury-45s-v8-sensors-2026-09-21/pravaah-45s-refined.mp4`.
The timestamps below refer to the complete submission, not the animation's
own clock. Pause briefly between sentences; do not stretch the video.

| Submission time | Animation time | Voiceover |
|---|---|---|
| 0:20–0:30 | 0–10 s | Sensors monitor vibration, temperature and belt speed. The model also includes load cells for tension and switches for belt alignment. |
| 0:30–0:43 | 10–23 s | An LED backlight makes openings at the joint visible to the camera. We measure the illuminated area relative to belt width and retain the peak evidence frame. |
| 0:43–0:51 | 23–31 s | The dashboard shows readings and trends. Threshold rules check limits, while machine learning separately flags unusual sensor behaviour. |
| 0:51–1:01 | 31–41 s | When a configured limit is crossed, the system sends the alert and measured evidence to the dashboard and connected operator app. |
| 1:01–1:05 | 41–45 s | Now, here is our working prototype. |

## 1:05–2:15 — Real prototype demonstration

Use the actual rig and interfaces. Let the visuals remain visible during short
pauses. Show the named sensor or interface as its corresponding line is spoken.

### 1:05–1:17 — Running conveyor

> This is our working conveyor prototype. The belt is running, and the
> connected sensor nodes are sending measurements to our local gateway.

### 1:17–1:32 — Sensors and changing readings

> Here, we're measuring vibration, surface temperature and belt speed. Watch
> these readings update on the dashboard as the conveyor runs. These are
> measurements from the physical rig.

### 1:32–1:47 — Camera and LED inspection station

> This is the camera and LED backlight used for joint inspection. As the joint
> passes the inspection area, the system measures light passing through
> openings.

### 1:47–2:03 — Dashboard and Android app

> The local gateway evaluates the readings and stores the results. Operators
> can follow trends, review measured alarm evidence and check the conveyor's
> condition through the mobile app.

If the integration-test recording contains an actual alert, use its measurement
and dashboard/app result here. Otherwise show actual readings and the real
alarm-review interface; this script does not require staging a fault or
inventing an alert.

### 2:03–2:15 — Integration and on-site operation

> We've completed integration testing. The system connects sensing, inspection
> and operator visibility, with local processing that allows on-site monitoring
> without a cloud connection.

The integration-test statement reflects the team's September 22 update. This
script adds no measured accuracy, failure-prediction or delivery-latency claims.

## 2:15–2:20 — Expert introduction

> We shared our software with an industry expert. Here's their feedback.

## 2:20–2:45 — Expert feedback

Play approximately 25 seconds of the expert's own audio. Select a specific
observation about usefulness, operation or an improvement, preserving its
meaning. Display the expert's correct name, role and organisation. Do not
narrate over the clip. No expert quotation has been invented in this script.

## 2:45–3:00 — Closing

Return to the presenter or use the running prototype as the closing shot.

> PRAVAAH brings sensor monitoring, joint inspection and operator alerts into
> one workflow. Our goal is to help maintenance teams investigate warning
> signs and make informed decisions.
>
> We're Team Hunterz. Thank you.

Rehearse against the timeline once. Trim pauses or shorten the selected expert
clip as needed to keep the completed edit within three minutes, including the
final frame.
