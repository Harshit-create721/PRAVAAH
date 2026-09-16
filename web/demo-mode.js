/**
 * PRAVAAH demonstration mode.
 *
 * ============================ READ THIS FIRST ============================
 * EVERY SENSOR VALUE THIS FILE PRODUCES IS SIMULATED. Nothing here reaches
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
 * (ML/SIH-2026/models/thresholds.json). What it invents: the numbers, and
 * only the numbers.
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

/**
 * The whole demonstration, as data. Change timings and values here; no
 * scene, camera or caption logic is hardcoded anywhere else.
 */
export const DEMO_SCRIPT = {
  fps: 30,
  duration: 60,

  /** Steady-state readings before the simulated fault begins. */
  baseline: { vibration_rms: 0.28, temperature: 38.4, ambient: 32.0, hall_rpm: 124 },

  /**
   * Simulated degradation. Keyframes are [t_seconds, value] and interpolate
   * linearly. Belt speed is derived from hall_rpm and the configured
   * beltLengthM so the two can never disagree on screen.
   */
  fault: {
    vibration_rms: [[27, 0.28], [30, 0.65], [34, 1.20], [60, 1.20]],
    temperature: [[27, 38.4], [30, 45.0], [34, 53.0], [60, 53.0]],
    hall_rpm: [[27, 124], [30, 118], [34, 108], [60, 108]],
    anomaly_score: [[27, 11.2], [30, 41.5], [33, 71.8], [36, 96.4], [60, 96.4]],
  },

  /**
   * Real thresholds, copied from ML/SIH-2026/models/thresholds.json.
   * Prototype values derived from one unlabelled recording - not safety limits.
   */
  mlThresholds: { watch: 33.9, warning: 62.2, critical: 93.7 },

  /** Rule limits, mirroring server/config.js thresholds for CV-01. */
  ruleLimits: { vibrationRmsG: 0.35, tempRiseC: 15 },

  /**
   * The three sensors on the rig, each tied to the component the gateway
   * actually attributes its readings to (server/rules.js `component:`).
   */
  sensors: [
    { at: 5.0, part: 'drive_bearing', name: 'ADXL345', role: 'VIBRATION SENSOR',
      note: 'Triaxial accelerometer on the drive-end bearing housing' },
    { at: 8.5, part: 'idlers', name: 'GY-906 (MLX90614)', role: 'TEMPERATURE SENSOR',
      note: 'Non-contact infrared spot on the idler surface' },
    { at: 11.5, part: 'drive_pulley', name: 'A3144', role: 'SPEED SENSOR',
      note: 'Hall effect pickup, one magnet per belt loop' },
  ],

  scenes: [
    { id: 'overview', t0: 0, t1: 5 },
    { id: 'sensors', t0: 5, t1: 14 },
    { id: 'acquisition', t0: 14, t1: 21 },
    { id: 'normal', t0: 21, t1: 27 },
    { id: 'fault', t0: 27, t1: 38 },
    { id: 'fusion', t0: 38, t1: 47 },
    { id: 'maintenance', t0: 47, t1: 55 },
    { id: 'end', t0: 55, t1: 60 },
  ],
};

/** Scene 4 ("Normal operation") is where a status verdict first exists. */
const COLOUR_FROM = 21;

// ------------------------------------------------------------------ maths

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
/** Smoothstep. Camera moves ease in and out; nothing snaps. */
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Progress of `t` through [t0, t1], clamped. */
const phase = (t, t0, t1) => clamp((t - t0) / (t1 - t0 || 1), 0, 1);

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
  const ruleLevel = (ratio) => (ratio < 1 ? null : ratio >= 2 ? 'critical'
    : ratio >= 1.5 ? 'urgent_inspection' : 'planned_inspection');

  return {
    t,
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
function demoAlarms(state, nowMs) {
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
function buildSnapshot(base, state, nowMs) {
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
  set('hall_rpm', Math.round(state.hall_rpm));
  set('belt_speed', Number(state.belt_speed.toFixed(2)));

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

  cv.alarms = demoAlarms(state, nowMs);
  cv.risk = state.vibrationLevel === 'critical' || state.thermalLevel === 'critical' ? 'critical'
    : state.vibrationLevel || state.thermalLevel ? 'planned_inspection' : 'healthy';
  cv.riskSource = 'Simulated demonstration data';
  cv.operating_state = 'running';
  cv.lastMessageTs = nowMs;
  cv.ml = {
    type: 'condition', status: state.mlStatus, data_quality: 'valid',
    anomaly_score: state.anomaly_score, health_score: state.health_score,
    end_ms: nowMs, window_seconds: 10, driver_sensor: state.driverSensor,
    explanation: 'Simulated demonstration data.',
  };
  return snap;
}

// ------------------------------------------------------------- captions

/** Caption for each scene. Short lines only - these go on a projector. */
function captionAt(t, state) {
  const s = DEMO_SCRIPT.scenes.find((x) => t >= x.t0 && t < x.t1) ?? DEMO_SCRIPT.scenes.at(-1);
  switch (s.id) {
    case 'overview':
      return { kicker: '', title: 'PRAVAAH', sub: 'Predictive maintenance for conveyor systems' };
    case 'sensors': {
      const sensor = [...DEMO_SCRIPT.sensors].reverse().find((x) => t >= x.at);
      return sensor
        ? { kicker: sensor.role, title: sensor.name, sub: sensor.note }
        : { kicker: '', title: 'Sensor placement', sub: '' };
    }
    case 'acquisition':
      return { kicker: 'DATA ACQUISITION', title: 'Continuous real-time monitoring',
        sub: 'Three sensors → ESP32 → PRAVAAH gateway' };
    case 'normal':
      return { kicker: 'SYSTEM STATUS', title: 'Normal operation',
        sub: 'All readings within the learned baseline' };
    case 'fault': {
      if (t < 30) return { kicker: 'DEVELOPING FAULT', title: 'Abnormal vibration', sub: 'Vibration rising at the drive-end bearing' };
      if (t < 34) return { kicker: 'DEVELOPING FAULT', title: 'Temperature rising', sub: 'Surface temperature climbing above the sensor body' };
      return { kicker: 'DEVELOPING FAULT', title: 'Belt speed deviating', sub: 'Three signals moving together' };
    }
    case 'fusion':
      return { kicker: 'SENSOR FUSION', title: 'Anomaly detected',
        sub: `Baseline deviation score ${state.anomaly_score.toFixed(1)} / 100 · ${state.mlStatus}` };
    case 'maintenance':
      return { kicker: 'EARLY MAINTENANCE ALERT', title: 'Inspect drive-end bearing',
        sub: 'Detected before breakdown — intervene during planned downtime' };
    default:
      return { kicker: '', title: 'PRAVAAH', sub: 'From reactive maintenance to predictive maintenance' };
  }
}

// -------------------------------------------------------------- overlay

const OVERLAY_HTML = `
<div class="demo-chip">SIMULATED DEMONSTRATION DATA</div>
<div class="demo-top">
  <div class="demo-kicker"></div>
  <div class="demo-title"></div>
  <div class="demo-sub"></div>
</div>
<div class="demo-flow">
  <div class="flow-col">
    <span data-sensor="vibration">ADXL345</span>
    <span data-sensor="thermal">GY-906</span>
    <span data-sensor="speed">A3144</span>
  </div>
  <div class="flow-arrow">&rarr;</div>
  <div class="flow-node">ESP32</div>
  <div class="flow-arrow">&rarr;</div>
  <div class="flow-node flow-brand">PRAVAAH</div>
</div>
<div class="demo-readouts">
  <div class="ro" data-k="vib"><span class="ro-l">VIBRATION</span><strong class="ro-v"></strong><span class="ro-u">g RMS</span></div>
  <div class="ro" data-k="temp"><span class="ro-l">TEMPERATURE</span><strong class="ro-v"></strong><span class="ro-u">&deg;C</span></div>
  <div class="ro" data-k="rpm"><span class="ro-l">BELT SPEED</span><strong class="ro-v"></strong><span class="ro-u">rpm</span></div>
</div>
<div class="demo-score"><span class="sc-l">BASELINE DEVIATION</span><strong class="sc-v"></strong><span class="sc-s"></span></div>
<div class="demo-alert">
  <div class="al-head">EARLY MAINTENANCE ALERT</div>
  <div class="al-body"></div>
  <div class="al-foot">Rules and ML baseline both indicate a problem</div>
</div>
<div class="demo-end">
  <div class="end-brand">PRAVAAH</div>
  <div class="end-line">From reactive maintenance<br>to predictive maintenance</div>
  <div class="end-sub">Monitor &middot; Detect &middot; Predict &middot; Prevent</div>
</div>`;

function buildOverlay() {
  const el = document.createElement('div');
  el.id = 'demoOverlay';
  el.className = 'demo-overlay';
  el.innerHTML = OVERLAY_HTML;
  document.body.append(el);
  return el;
}

/** Drive every overlay element from the state at time `t`. */
function paintOverlay(el, t, state) {
  const scene = DEMO_SCRIPT.scenes.find((x) => t >= x.t0 && t < x.t1) ?? DEMO_SCRIPT.scenes.at(-1);
  const cap = captionAt(t, state);
  const q = (sel) => el.querySelector(sel);

  q('.demo-kicker').textContent = cap.kicker;
  q('.demo-title').textContent = cap.title;
  q('.demo-sub').textContent = cap.sub;

  // Title block fades in at the start of each scene and holds.
  const inFade = ease(phase(t, scene.t0, scene.t0 + 0.45));
  const outFade = scene.id === 'end' ? 1 - ease(phase(t, DEMO_SCRIPT.duration - 1.2, DEMO_SCRIPT.duration)) : 1;
  q('.demo-top').style.opacity = String(inFade * outFade);

  const show = (sel, on, opacity = 1) => {
    const node = q(sel);
    node.style.opacity = String(on ? opacity : 0);
  };

  show('.demo-flow', scene.id === 'acquisition', ease(phase(t, 14.3, 15.2)));
  show('.demo-readouts', ['acquisition', 'normal', 'fault', 'fusion'].includes(scene.id),
    ease(phase(t, 15.4, 16.2)));
  show('.demo-score', scene.id === 'fusion', ease(phase(t, 38.2, 39.0)));
  show('.demo-alert', scene.id === 'maintenance', ease(phase(t, 47.2, 48.0)));
  show('.demo-end', scene.id === 'end', ease(phase(t, 55.2, 56.2)) * outFade);

  // Readouts, with a rising/falling state class that drives colour.
  const ro = (k, value, rising) => {
    const node = el.querySelector(`.ro[data-k="${k}"]`);
    node.querySelector('.ro-v').textContent = value;
    node.dataset.trend = rising ?? '';
  };
  const vibTrend = state.vibrationLevel ? 'bad' : t > 27.6 ? 'warn' : '';
  const tempTrend = state.thermalLevel ? 'bad' : t > 30.5 ? 'warn' : '';
  ro('vib', state.vibration_rms.toFixed(2), vibTrend);
  ro('temp', state.temperature.toFixed(1), tempTrend);
  ro('rpm', String(Math.round(state.hall_rpm)), t > 30 ? 'warn' : '');

  q('.sc-v').textContent = state.anomaly_score.toFixed(1);
  q('.sc-s').textContent = state.mlStatus;
  q('.demo-score').dataset.status = state.mlStatus;

  q('.al-body').textContent = state.vibrationLevel
    ? `Abnormal vibration and temperature at the drive-end bearing. Vibration ${state.vibration_rms.toFixed(2)} g RMS against a ${DEMO_SCRIPT.ruleLimits.vibrationRmsG} g limit.`
    : 'Abnormal conveyor behaviour detected.';
  // The score moves into the alert once the score panel steps aside.
  q('.al-foot').textContent =
    `Rules and ML baseline agree · baseline deviation ${state.anomaly_score.toFixed(1)} / 100 (${state.mlStatus})`;

  // Highlight the sensor currently being introduced.
  const active = [...DEMO_SCRIPT.sensors].reverse().find((x) => t >= x.at && scene.id === 'sensors');
  for (const node of el.querySelectorAll('[data-sensor]')) {
    node.classList.toggle('on', scene.id === 'acquisition');
  }
  el.dataset.sensor = active?.part ?? '';
}

// --------------------------------------------------------------- camera

/**
 * Camera pose at time `t`. Component close-ups reuse the same framing maths
 * as clicking a part in the real dashboard (`api.focusTarget`), so the demo
 * cannot drift away from what the product actually does.
 */
function cameraAt(t, api) {
  const HOME = api.HOME;
  const wide = { ...HOME, dist: HOME.dist * 1.16, focal: HOME.focal * 0.92 };
  const near = { ...HOME, dist: HOME.dist * 0.95, focal: HOME.focal * 1.06 };

  /**
   * Frame a part the way clicking it does, but backed off. The dashboard
   * zooms hard because an operator is inspecting one component; a demo needs
   * the part read *in context*, so the machine around it stays on screen.
   */
  const focus = (id, tightness = 0.5) => {
    const target = api.focusTarget(id);
    if (!target) return null;
    return { ...target, focal: HOME.focal + (target.focal - HOME.focal) * tightness };
  };

  // 0-5 s  slow push in from a wide iso view.
  if (t < 5) return blend(wide, near, ease(phase(t, 0, 5)));

  // 5-14 s  visit each sensor's component in turn.
  if (t < 14) {
    const list = DEMO_SCRIPT.sensors;
    const idx = Math.max(0, list.findLastIndex((s) => t >= s.at));
    const from = idx === 0 ? near : (focus(list[idx - 1].part, 0.3) ?? near);
    const to = focus(list[idx].part, 0.3) ?? near;
    return blend(from, to, ease(phase(t, list[idx].at, list[idx].at + 1.1)));
  }

  // 14-27 s  pull back out to the whole machine and hold.
  if (t < 27) {
    const from = focus(DEMO_SCRIPT.sensors.at(-1).part, 0.3) ?? near;
    return blend(from, wide, ease(phase(t, 14, 16)));
  }

  // 27-38 s  push slowly in to the drive-end bearing as the fault develops.
  if (t < 38) {
    const to = focus('drive_bearing', 0.46) ?? near;
    return blend(wide, to, ease(phase(t, 28, 34)));
  }

  // 38-47 s  hold on the affected part while fusion resolves.
  if (t < 47) return focus('drive_bearing', 0.46) ?? near;

  // 47-55 s  ease back so the alert is read against the whole machine.
  if (t < 55) {
    const from = focus('drive_bearing', 0.46) ?? near;
    return blend(from, near, ease(phase(t, 47, 50)));
  }

  // 55-60 s  settle on the wide closing view.
  return blend(near, wide, ease(phase(t, 55, 58)));
}

function blend(a, b, k) {
  const out = {};
  for (const key of ['yaw', 'pitch', 'dist', 'focal', 'cx', 'cy', 'tx', 'ty', 'tz']) {
    out[key] = lerp(a[key] ?? 0, b[key] ?? 0, k);
  }
  return out;
}

/**
 * Sub-pixel camera tremor while the close-up holds on the degrading bearing.
 * Amplitude is deliberately tiny - this reads as machine vibration, not as a
 * cinematic shake, which the brief rules out.
 */
function tremor(t, state) {
  if (t < 30 || t > 47) return { x: 0, y: 0 };
  const amp = clamp((state.vibration_rms - 0.35) / 0.85, 0, 1) * 1.6;
  return { x: Math.sin(t * 41.3) * amp, y: Math.cos(t * 37.1) * amp * 0.7 };
}

// ----------------------------------------------------------------- run

/**
 * Start demonstration mode.
 *
 * `api` is the small surface app.js hands over: it owns the scene, so the
 * demo never reaches into the dashboard's internals.
 */
export async function startDemo(api, { capture = false } = {}) {
  document.body.classList.add('demo-mode');
  if (new URLSearchParams(location.search).get('layout') === 'split') {
    document.body.classList.add('demo-split');
  }
  // Loaded here, not from index.html, so the normal dashboard never fetches it.
  await new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/demo-mode.css';
    link.onload = resolve;
    link.onerror = resolve;
    document.head.append(link);
  });
  const overlay = buildOverlay();

  // Structure comes from the real product; only the numbers are simulated.
  let base = null;
  try {
    const res = await fetch('/api/state');
    if (res.ok) base = await res.json();
  } catch { /* gateway not running - fall through */ }
  base = base && base.conveyors?.length ? neutralise(base) : base;
  if (!base?.conveyors?.length) {
    overlay.querySelector('.demo-sub').textContent =
      'Start the gateway (npm start) so the demo can load the real component roster.';
    return null;
  }

  const t0ms = base.server.now;
  /** Render exactly the state at demo time `t` seconds. Pure in `t`. */
  const renderAt = (t) => {
    const state = demoStateAt(t);
    const nowMs = t0ms + Math.round(t * 1000);
    api.push(buildSnapshot(base, state, nowMs));

    const pose = cameraAt(t, api);
    const shake = tremor(t, state);
    Object.assign(api.cam, pose);
    api.cam.cx += shake.x;
    api.cam.cy += shake.y;

    api.drawStatic();
    api.setMotion(loopsUpTo(t));
    paintOverlay(overlay, t, state);
  };

  if (capture) {
    // Deterministic path: no rAF, no wall clock. The recorder steps frames.
    document.body.classList.add('demo-capture');
    api.freezeMotion(true);
    window.__pravaahDemo = {
      fps: DEMO_SCRIPT.fps,
      frames: Math.round(DEMO_SCRIPT.duration * DEMO_SCRIPT.fps),
      renderFrame: (n) => renderAt(n / DEMO_SCRIPT.fps),
      ready: true,
    };
    renderAt(0);
    return window.__pravaahDemo;
  }

  // Live path: real time, loops so it can run unattended in front of a jury.
  const started = performance.now();
  const loop = (now) => {
    renderAt(((now - started) / 1000) % DEMO_SCRIPT.duration);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return null;
}
