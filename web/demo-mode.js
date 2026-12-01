/**
 * PRAVAAH demonstration mode.
 *
 * ============================ READ THIS FIRST ============================
 * EVERY LIVE-SENSOR EXAMPLE THIS FILE PRODUCES IS SIMULATED.
 * Nothing here reaches
 * the gateway, the store, the rules engine or the ML service, and nothing
 * here is presented in code as model output. The repo's standing rule is
 * README.md:58 - "Sensor channels display actual measurements. There is no
 * demo data, no seeded history, no placeholder readings." This module is the
 * one deliberate exception, so it is fenced off in its own file, it is only
 * reachable behind `?demo=1`, and it paints a permanent on-screen
 * SIMULATED DEMONSTRATION DATA marker that cannot be switched off.
 *
 * What it re-uses, rather than re-implements: the real 3D scene, the real
 * component roster fetched from /api/state, the real status colours, the
 * real alarm message formats and the real ML status thresholds
 * (ML/SIH-2026/models/thresholds.json). The vision chapter adds an illustrative
 * optical cutaway and synthetic camera pixels; their labels identify them.
 *
 * Claims this script is careful NOT to make, because the system cannot
 * support them (see ML/SIH-2026/AGENTS.md section 2):
 *   - no named fault mode ("bearing failure", "splice tear")
 *   - no remaining-useful-life or "X days until failure"
 *   - no confidence or failure-probability figure
 *   - no RPM-deviation alarm: `speed_deviation` cannot fire while
 *     `nominalRpm` is null in server/config.js, so belt speed is shown as a
 *     measured signal feeding the fusion model, never as a threshold alert
 * ========================================================================
 */

import { createPresentation, paintPresentation, presentationCamera, inspectionMix } from './demo-presentation.js';
import { inspectionHardware, highlightHardware, movingSplice, inspectionCutaway } from './demo-hardware.js';
import { createContextDissolve } from './demo-compositor.js';

/**
 * Demonstration timings and examples. The main conveyor
 * is the product's real 3D model with a demo-only mounted inspection station.
 */
export const DEMO_SCRIPT = {
  fps: 30,
  duration: 45,

  /** Steady-state readings before the simulated fault begins. */
  baseline: { vibration_rms: 0.28, temperature: 38.4, ambient: 32.0, hall_rpm: 20.7 },

  // Display-only examples requested for planned sensors. Take-up force is
  // not a calibrated belt-tension conversion. Edge switches are binary;
  // they cannot report a millimetre offset or a slip probability.
  planned: {
    takeup_force_n: [[0,120],[2,122],[4,119],[6,121],[8,124],[10,122],[45,122]],
    alignment_left: 0, alignment_right: 0,
  },

  /**
   * Simulated degradation. Keyframes are [t_seconds, value] and interpolate
   * linearly. Belt speed is derived from hall_rpm and the configured
   * beltLengthM so the two can never disagree on screen.
   */
  fault: {
    vibration_rms: [[23, 0.28], [24.5, 0.49], [26, 0.84], [45, 0.84]],
    temperature: [[23, 38.4], [24.5, 43.0], [26, 50.5], [45, 50.5]],
    hall_rpm: [[23, 20.7], [24.5, 19.5], [26, 18.0], [45, 18.0]],
    anomaly_score: [[23, 11.2], [24.5, 41.5], [26, 71.8], [29, 96.4], [45, 96.4]],
  },

  /**
   * Real thresholds, copied from ML/SIH-2026/models/thresholds.json.
   * Prototype values derived from one unlabelled recording - not safety limits.
   */
  mlThresholds: { watch: 33.9, warning: 62.2, critical: 93.7 },

  /** Rule limits, mirroring server/config.js thresholds for CV-01. */
  ruleLimits: { vibrationRmsG: 0.35, tempRiseC: 15 },

  // A separate optical example, not a fourth input to the trained ML model.
  // Synthetic camera pixels are made here, inside the permitted demo fence.
  // Threshold/window mirror edge/vision_node.py and server/config.js.
  vision: {
    t0: 0, setupEnd: 17, measureEnd: 26, alertEnd: 41, t1: 45,
    bright: 240, passWindowS: 0.6, limit: 0.02,
    frameWidth: 400, frameHeight: 224, bandTop: 32, bandBottom: 192,
    soundArea: 0.004, openArea: 0.05,
    jointId: 'J01',
  },

  /**
   * Three rig sensors plus the separate vision pipeline. Sensor readings
   * retain the gateway's component attribution (server/rules.js).
   */
  sensors: [
    { at: 1.0, key:'vibration', part:'demo_vibration', name: 'ADXL345', role: 'VIBRATION SENSOR',
      note: 'Triaxial accelerometer on the drive-end bearing housing' },
    { at: 2.5, key:'thermal', part:'demo_thermal', name: 'GY-906 (MLX90614)', role: 'TEMPERATURE SENSOR',
      note: 'Non-contact infrared spot on the idler surface' },
    { at: 4.0, key:'speed', part:'demo_speed', name: 'A3144', role: 'SPEED SENSOR',
      note: 'Hall effect pickup, one magnet per belt loop' },
    { at: 5.5, key:'camera', part: 'demo_camera', name: 'CAMERA + BACKLIGHT', role: 'JOINT VISION',
      note: 'Transmitted light through the splice' },
    { at:7.0, key:'tension', part:'demo_tension', name:'TAKE-UP LOAD CELL', role:'LOAD / TENSION',
      planned:true, note:'Simulated take-up force; planned hardware' },
    { at:8.5, key:'alignment', part:'demo_alignment', name:'PAIRED EDGE SWITCHES', role:'BELT ALIGNMENT',
      planned:true, note:'Simulated left/right switch state; planned hardware' },
  ],

  scenes: [
    { id: 'overview', t0: 0, t1: 4 },
    { id: 'sensors', t0: 4, t1: 10 },
    { id: 'vision', t0: 10, t1: 17 },
    { id: 'measurement', t0: 17, t1: 23 },
    { id: 'detection', t0: 23, t1: 31 },
    { id: 'alert', t0: 31, t1: 41 },
    { id: 'end', t0: 41, t1: 45 },
  ],
};

export function sensorFocusAt(t,script=DEMO_SCRIPT) {
  if(t<script.sensors[0].at||t>=10)return null;
  return script.sensors.findLast(s=>t>=s.at);
}

/** The instrument tour introduces the monitored status, four seconds in. */
const COLOUR_FROM = 4;

// ------------------------------------------------------------------ maths

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
/** Smoothstep. Camera moves ease in and out; nothing snaps. */
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Progress of `t` through [t0, t1], clamped. */
const phase = (t, t0, t1) => clamp((t - t0) / (t1 - t0 || 1), 0, 1);

// Same ratio ladder as server/rules.js gauge(). ML's CRITICAL score is a
// separate verdict; it must not invent a critical threshold-rule severity.
const ruleLevel = (ratio) => ratio >= 2 ? 'urgent_inspection'
  : ratio >= 1 ? 'planned_inspection' : null;

/** A deterministic, explicitly synthetic camera frame and its actual mask.
 * The numeric readout is counted from these very pixels, not a disconnected
 * animation counter. Presentation pixels outside the band are never counted.
 */
export function demoVisionAt(t, { operatingState = demoStateAt(t).operatingState, bandConfigured = true,
  passIdentified = true } = {}) {
  const v = DEMO_SCRIPT.vision;
  const active = t >= v.t0 && t < v.t1;
  const stage = t < v.setupEnd ? 'setup' : t < v.measureEnd ? 'measure'
    : t < v.alertEnd ? 'alert' : 'close';
  const damaged = t >= v.measureEnd;
  const width = v.bandBottom - v.bandTop;
  const pixels = Math.round((damaged ? v.openArea : v.soundArea) * width ** 2);
  const rgb = new Uint8ClampedArray(v.frameWidth * v.frameHeight * 4);
  const mask = new Uint8Array(v.frameWidth * v.frameHeight);
  const centre = 204;
  // A frozen peak frame: repeated exposure frames are shown by the separate
  // window trace. Holding the evidence frame lets a jury inspect the mask.
  for (let y = 0; y < v.frameHeight; y++) {
    const inBand = y >= v.bandTop && y < v.bandBottom;
    const row = y - v.bandTop;
    const count = inBand ? Math.floor((row + 1) * pixels / width) - Math.floor(row * pixels / width) : 0;
    const left = centre + Math.round(Math.sin(y * 0.08) * 3) - Math.floor(count / 2);
    for (let x = 0; x < v.frameWidth; x++) {
      const i = y * v.frameWidth + x, k = i * 4;
      const gap = inBand && x >= left && x < left + count;
      const grain = ((x * 17 + y * 31) % 7);
      rgb[k] = gap ? 255 : inBand ? 27 + grain : 11;
      rgb[k + 1] = gap ? 235 : inBand ? 53 + grain : 18;
      rgb[k + 2] = gap ? 169 : inBand ? 46 + grain : 25;
      rgb[k + 3] = 255;
      mask[i] = Number(inBand && Math.max(rgb[k], rgb[k + 1], rgb[k + 2]) > v.bright);
    }
  }
  const litPixels = mask.reduce((a, b) => a + b, 0);
  const area = litPixels / width ** 2;
  const accepted = active && stage !== 'close' && operatingState === 'steady'
    && bandConfigured && passIdentified;
  return { active, stage, damaged, ...v, rgb, mask, width, litPixels, area,
    operatingState, accepted,
    level: accepted ? ruleLevel(area / v.limit) : null,
    progress: ((t - (damaged ? v.measureEnd : v.setupEnd)) % 4 + 4) % 4 / 4,
  };
}

/** Value of a [[t, v], ...] keyframe track at time `t`. */
function track(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const [t0, v0] = points[i - 1];
      const [t1, v1] = points[i];
      return lerp(v0, v1, phase(t, t0, t1));
    }
  }
  return points.at(-1)[1];
}

/**
 * Belt loops completed between 0 and `t`, i.e. the integral of rpm/60. The
 * rpm track is piecewise linear, so this is exact by trapezoid - no stepping,
 * and no dependence on which frames were rendered before this one.
 */
export function loopsUpTo(t, script = DEMO_SCRIPT) {
  const pts = script.fault.hall_rpm;
  const start = pts[0][0];
  let loops = Math.min(t, start) * (script.baseline.hall_rpm / 60);
  for (let i = 1; i < pts.length && t > pts[i - 1][0]; i++) {
    const [ta, va] = pts[i - 1];
    const [tb, vb] = pts[i];
    const end = Math.min(t, tb);
    const vEnd = lerp(va, vb, phase(end, ta, tb));
    loops += ((end - ta) * (va + vEnd)) / 2 / 60;
  }
  return loops;
}

// ------------------------------------------------------- simulated state

/**
 * The complete simulated machine state at time `t`. This is the
 * `demoState` object the brief asks for: one place that holds every value
 * the visualisation reads.
 */
export function demoStateAt(t, script = DEMO_SCRIPT) {
  const { baseline, fault, mlThresholds: mt, ruleLimits } = script;
  const faulting = t >= fault.vibration_rms[0][0];

  const vibration_rms = faulting ? track(fault.vibration_rms, t) : baseline.vibration_rms;
  const temperature = faulting ? track(fault.temperature, t) : baseline.temperature;
  const hall_rpm = faulting ? track(fault.hall_rpm, t) : baseline.hall_rpm;
  const anomaly_score = faulting ? track(fault.anomaly_score, t) : 11.2;
  const ambient = baseline.ambient;
  const delta = temperature - ambient;

  const status = anomaly_score >= mt.critical ? 'CRITICAL'
    : anomaly_score >= mt.warning ? 'WARNING'
      : anomaly_score >= mt.watch ? 'WATCH' : 'NORMAL';

  // Which rules a real gateway would have open on these numbers.
  const vibrationOver = vibration_rms / ruleLimits.vibrationRmsG;
  const thermalOver = delta / ruleLimits.tempRiseC;

  return {
    t,
    operatingState: t >= 23 && t < 27 ? 'transient' : 'steady',
    vibration_rms, temperature, ambient, hall_rpm,
    temperature_delta: delta,
    // Derived from the configured 1.2 m loop, one magnet per loop.
    belt_speed: (hall_rpm / 60) * 1.2,
    anomaly_score,
    health_score: 100 - anomaly_score,
    mlStatus: status,
    // The model reports which sensor drove the score (predict.py `driver_sensor`).
    driverSensor: vibrationOver >= thermalOver ? 'vibration' : 'thermal',
    vibrationLevel: ruleLevel(vibrationOver),
    thermalLevel: ruleLevel(thermalOver),
    planned: {
      takeup_force_n: track(script.planned.takeup_force_n,t),
      alignment_left: script.planned.alignment_left,
      alignment_right: script.planned.alignment_right,
    },
  };
}

/** Component states the 3D model paints, derived from the rule levels. */
function componentStates(state) {
  const out = {};
  if (state.vibrationLevel) out.drive_bearing = state.vibrationLevel;
  if (state.thermalLevel) out.idlers = state.thermalLevel;
  return out;
}

/** Alarm rows in the gateway's own message format (server/rules.js). */
function demoAlarms(state, nowMs, vision) {
  const rows = [];
  const { vibrationRmsG, tempRiseC } = DEMO_SCRIPT.ruleLimits;
  if (state.vibrationLevel) {
    rows.push({ id: 9001, ts: nowMs, conveyor: 'CV-01', joint_id: null,
      level: state.vibrationLevel, family: 'idler_anomaly',
      message: `Vibration ${state.vibration_rms.toFixed(3)} g RMS (limit ${vibrationRmsG.toFixed(2)} g)`,
      evidence: JSON.stringify({ rule: 'vibration_high', component: 'drive_bearing' }), ack_ts: null });
  }
  if (state.thermalLevel) {
    rows.push({ id: 9002, ts: nowMs, conveyor: 'CV-01', joint_id: null,
      level: state.thermalLevel, family: 'idler_anomaly',
      message: `Surface ${state.temperature_delta.toFixed(1)} K above the IR sensor body temperature (limit ${tempRiseC} K)`,
      evidence: JSON.stringify({ rule: 'thermal_delta', component: 'idlers' }), ack_ts: null });
  }
  if (vision?.level) {
    rows.unshift({ id:9003, ts:nowMs, conveyor:'CV-01', joint_id:vision.jointId,
      level:vision.level, family:'joint_degradation',
      message:`Seam open area ${vision.area.toFixed(4)} of belt width² (limit ${vision.limit.toFixed(4)})`,
      evidence:JSON.stringify({rule:'seam_opening',source:'vision',
        measured:{open_area:vision.area,limit:vision.limit}}), ack_ts:null });
  }
  return rows;
}

/**
 * Strip a live snapshot back to "nothing has reported yet".
 *
 * /api/state carries whatever is in the operator's local database - this
 * machine had 23 open alarms and an idler already at planned_inspection from
 * earlier real sessions. Inheriting that would make the demo look different
 * on every laptop and would put unexplained amber parts on screen during the
 * sensor tour. Structure is kept; state is not.
 */
function neutralise(base) {
  const b = structuredClone(base);
  const cv = b.conveyors[0];
  cv.components = (cv.components ?? []).map((c) => ({
    ...c, state: 'unmonitored', causes: [], worstRatio: null, rulesEvaluated: [],
  }));
  cv.alarms = [];
  cv.joints = [];
  for (const key of Object.keys(cv.channels ?? {})) {
    cv.channels[key] = { ...cv.channels[key], value: null, ts: null, node: null, state: 'never' };
  }
  return b;
}

/**
 * Overlay the simulated state onto a real /api/state snapshot, so every
 * structural field (component roster, labels, coverage text, units) stays
 * exactly what the product serves.
 */
function buildSnapshot(base, state, nowMs, vision) {
  const snap = structuredClone(base);
  snap.server.now = nowMs;
  snap.mqtt.connected = true;
  const cv = snap.conveyors[0];

  const set = (key, value) => {
    if (!cv.channels[key]) return;
    cv.channels[key] = { ...cv.channels[key], value, ts: nowMs, node: 'demo', state: 'live' };
  };
  set('vibration_rms', Number(state.vibration_rms.toFixed(3)));
  set('temperature', Number(state.temperature.toFixed(1)));
  set('ambient', Number(state.ambient.toFixed(1)));
  set('temperature_delta', Number(state.temperature_delta.toFixed(1)));
  set('hall_rpm', Number(state.hall_rpm.toFixed(1)));
  set('belt_speed', Number(state.belt_speed.toFixed(3)));

  // Status colour is withheld until the dashboard is actually reporting a
  // condition (scene 4 onward). During the sensor tour the machine stays bare
  // steel and the product's own sensor markers do the labelling - painting
  // half the conveyor bright green before any verdict exists reads as
  // decoration, not information.
  const states = state.t >= COLOUR_FROM ? componentStates(state) : {};
  const monitored = ['drive_bearing', 'idlers', 'drive_pulley'];
  cv.components = (cv.components ?? []).map((c) => {
    if (state.t < COLOUR_FROM) return c;
    const next = states[c.id];
    if (next) return { ...c, state: next, rulesEvaluated: c.rulesEvaluated?.length ? c.rulesEvaluated : ['demo'] };
    if (monitored.includes(c.id)) {
      return { ...c, state: 'healthy', rulesEvaluated: c.rulesEvaluated?.length ? c.rulesEvaluated : ['demo'] };
    }
    return c;
  });

  cv.alarms = demoAlarms(state, nowMs, vision);
  cv.risk = state.vibrationLevel === 'urgent_inspection' || state.thermalLevel === 'urgent_inspection' ? 'urgent_inspection'
    : state.vibrationLevel || state.thermalLevel ? 'planned_inspection' : 'healthy';
  cv.riskSource = 'Simulated demonstration data';
  cv.operating_state = state.operatingState;
  cv.lastMessageTs = nowMs;
  cv.ml = {
    type: 'condition', status: state.mlStatus, data_quality: 'valid',
    anomaly_score: state.anomaly_score, health_score: state.health_score,
    end_ms: nowMs, window_seconds: 10, driver_sensor: state.driverSensor,
    explanation: 'Simulated demonstration data.',
  };
  return snap;
}

// ------------------------------------------------------ presentation

export const sceneAt = (t) => DEMO_SCRIPT.scenes.find(s => t >= s.t0 && t < s.t1)
  ?? DEMO_SCRIPT.scenes.at(-1);

export function captionAt(t) {
  return {
    overview: { kicker: 'CONVEYOR CONDITION + JOINT INSPECTION', title: 'Every joint. Every lap.', sub: 'Condition monitoring with visual joint evidence.' },
    sensors: { kicker: '01 / SENSE', title: 'Six sensing points. One clear view.', sub: 'Vibration · temperature · speed · vision · tension · alignment' },
    vision: { kicker: '02 / INSPECT', title: 'See the opening.', sub: 'Backlight behind the belt. Camera below the return run.' },
    measurement: { kicker: '02 / INSPECT', title: 'Measure what passes through.', sub: 'Bright pixels → open area → peak evidence' },
    detection: { kicker: '03 / MONITOR', title: 'See the condition as it changes.', sub: 'Live channels, signal history and measured limits.' },
    alert: { kicker: '04 / ACT', title: 'One alert. Both screens.', sub: 'The dashboard and connected operator app receive the same event.' },
    end: { kicker: 'PRAVAAH', title: 'From readings to action.', sub: 'Now see the working prototype.' },
  }[sceneAt(t).id];
}

export async function startDemo(api, { capture = false } = {}) {
  document.body.classList.add('demo-mode');
  const split = new URLSearchParams(location.search).get('layout') === 'split';
  document.body.classList.toggle('demo-split', split);
  await new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = '/demo-mode.css';
    link.onload = resolve; link.onerror = resolve;
    document.head.append(link);
  });
  const overlay = createPresentation();
  document.body.append(overlay);
  await document.fonts.ready;
  const res = await fetch('/api/state');
  const raw = res.ok ? await res.json() : null;
  if (!raw?.conveyors?.length) throw new Error('The presentation needs a gateway component roster.');
  const base = neutralise(raw);
  const hardware = inspectionHardware(api.scene, api.geometry);
  const dissolve = createContextDissolve(api.sceneCanvas);
  let frameAnchors=hardware.anchors;
  const anchorParts={vibration:'demo_vibration',thermal:'demo_thermal',speed:'demo_speed',
    camera:'demo_camera',light:'demo_backlight',belt:'belt_carcass',
    tension:'demo_tension',alignment:'demo_alignment'};
  // The demo owns motion in both capture and live playback. A second, normal
  // dashboard animation clock would advance the belt between captured frames.
  api.freezeMotion(true);
  const renderAt = (t) => {
    const state = demoStateAt(t);
    const scene = sceneAt(t);
    const vision = demoVisionAt(t);
    const loops = loopsUpTo(t);
    const focus=sensorFocusAt(t);
    const focusedFaces=highlightHardware(hardware.faces,focus?.part);
    document.body.dataset.demoScene = scene.id;
    Object.assign(api.cam, presentationCamera(t, api.HOME));
    const snapshot=buildSnapshot(base, state, base.server.now + Math.round(t * 1000),vision);
    api.push(snapshot);
    const marks=movingSplice(api.scene, api.geometry, loops, vision);
    dissolve(cutaway=>{
      api.setSceneExtras(focusedFaces,marks,cutaway?inspectionCutaway:null);
      api.drawStatic();api.setMotion(loops);
    },inspectionMix(t));
    frameAnchors=Object.fromEntries(Object.entries(hardware.anchors).map(([name,point])=>[
      name,api.visibleAnchor(anchorParts[name],point),
    ]));
    // Historical traces use this same state function; no separate numbers
    // exist in the drawing code. Vision remains outside the ML input vector.
    const history = Array.from({ length: 41 }, (_, i) => {
      const at = Math.max(0, t - 8 + i / 5);
      return { ...demoStateAt(at), area: at >= 27
        ? DEMO_SCRIPT.vision.openArea : DEMO_SCRIPT.vision.soundArea };
    });
    paintPresentation(overlay, { t, state, scene, vision, history, focus, dashboard:snapshot.conveyors[0],
      caption: captionAt(t), script: DEMO_SCRIPT }, api, frameAnchors);
  };
  if (capture) {
    document.body.classList.add('demo-capture');
    window.__pravaahDemo = {
      fps: DEMO_SCRIPT.fps, duration: DEMO_SCRIPT.duration,
      frames: DEMO_SCRIPT.duration * DEMO_SCRIPT.fps,
      renderFrame: n => renderAt(n / DEMO_SCRIPT.fps), renderAt, ready: true,
      hardware: () => api.extraSceneStats(),
      anchors: () => Object.fromEntries(Object.entries(frameAnchors).map(([name,point])=>[
        name,{point,screen:api.project(point),hit:api.pickWorld(point),expected:anchorParts[name]},
      ])),
      scenes: DEMO_SCRIPT.scenes,
    };
    renderAt(0);
    return window.__pravaahDemo;
  }
  const start = performance.now();
  const tick = now => {
    renderAt(((now - start) / 1000) % DEMO_SCRIPT.duration);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return null;
}
