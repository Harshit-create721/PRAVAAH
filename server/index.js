// PRAVAAH gateway.
//
//   sensor nodes --MQTT--> [embedded broker] --> validate --> store --> WebSocket --> dashboard
//
// One process. Start it with `npm start` and point the ESP32 at this machine.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createServer as createNetServer } from 'node:net';
import { WebSocketServer } from 'ws';
import mqtt from 'mqtt';
import Aedes from 'aedes';

import config from './config.js';
import { Store } from './store.js';
import { CHANNELS, JOINT_CHANNELS, validate, normaliseHealth, TOPICS } from './schema.js';
import { evaluateJointPass, evaluateTelemetry, inferOperatingState, worse } from './rules.js';
import { componentStatus } from './components.js';
import { createRelayPublisher } from './relay-publisher.js';
import { applySensorHealth } from './sensor-health.js';
import { createMLWorker } from './ml-worker.js';
import { CameraPreviewStore } from './camera-preview.js';

const ROOT = resolve(import.meta.dirname, '..');
const WEB = join(ROOT, 'web');
const EVIDENCE = join(ROOT, 'data', 'evidence');
const DOCS = join(ROOT, 'docs');
const store = new Store(join(ROOT, config.storage.file));
const started = Date.now();

// ---------------------------------------------------------------- live state

/** Per-conveyor in-memory view. Nothing here is seeded with a value. */
const live = new Map();
for (const c of config.conveyors) {
  live.set(c.id, {
    id: c.id,
    label: c.label,
    config: c,
    // channel -> { v, ts, node }. Absent key === never received.
    channels: {},
    derived: {},
    operating_state: 'unknown',
    prevSpeed: null,
    joints: {},           // joint_id -> { last pass, deviations, risk }
    analysis: null,       // last message on the analysis topic, if any
    risk: 'unknown',      // 'unknown' until at least one rule has been evaluated
    riskSource: 'no packet received yet',
    telemetryMetrics: [],
    lastMessageTs: null,
    counters: { telemetry: 0, joints: 0, vision: 0, rejects: 0 },
  });
  for (const j of c.joints ?? []) {
    live.get(c.id).joints[j.id] = { id: j.id, label: j.label ?? j.id, type: j.type ?? null, passes: 0 };
  }
  // Re-hydrate joints that have history from previous runs.
  for (const j of store.knownJoints(c.id)) {
    live.get(c.id).joints[j.joint_id] ??= { id: j.joint_id, label: j.joint_id, type: null };
    Object.assign(live.get(c.id).joints[j.joint_id], {
      passes: j.passes, last_ts: j.last_ts, first_ts: j.first_ts,
    });
  }
}

// Mirror what the local dashboard already receives up to the public relay, and
// execute commands the relay routes back down. Reads and writes both arrive
// here and are executed by `executeCommand`, which is the SAME function the
// local HTTP routes call - there is genuinely no second code path for remote
// clients.
const relayPublisher = config.relay?.enabled
  ? createRelayPublisher({
      url: config.relay.url,
      secret: config.relay.publishSecret,
      log: (line) => console.log(line),
      onCommand: executeCommand,
    })
  : null;

// The relay is an addition to the local dashboard, never a precondition for it.
// A malformed `config.relay.url` must cost the operator remote access, not the
// display at the belt.
try {
  relayPublisher?.start();
} catch (err) {
  console.error(`[relay] disabled after start-up failure: ${err?.message ?? err}`);
}

const nodeSeen = new Map(); // nodeId -> { ts, conveyor, meta }
const cameraPreviews = new CameraPreviewStore({ maxAgeMs: config.freshness.liveMs });
const mlWorkers = new Map(config.conveyors.map(c => [c.id,
  createMLWorker({ root: ROOT, conveyor: c.id })]));
for (const worker of mlWorkers.values()) worker.start();

function freshness(ts) {
  if (!Number.isFinite(ts)) return 'never';
  const age = Date.now() - ts;
  if (age <= config.freshness.liveMs) return 'live';
  if (age <= config.freshness.staleMs) return 'stale';
  if (age <= config.freshness.offlineMs) return 'late';
  return 'offline';
}

// ------------------------------------------------------------------- ingest

function topicParts(topic) {
  const p = topic.split('/');
  if (p[0] !== 'beltguard') return null;
  return { site: p[1], conveyor: p[2], kind: p[3], rest: p.slice(4) };
}

/**
 * The current value of every channel that is still fresh, merged across nodes.
 *
 * With one ESP32 carrying every sensor, a telemetry frame WAS the machine
 * state and rules could be evaluated straight off it. With one node per sensor
 * each frame is a fragment: the thermal node's packet has no vibration in it.
 * Evaluating per-frame would leave every cross-sensor rule permanently listed
 * as "not connected", and would make the skipped list flap depending on which
 * node published last.
 *
 * Stale channels are excluded rather than carried forward - a rule that fires
 * on a reading from a node that went silent minutes ago is worse than a rule
 * that admits it cannot see.
 */
function liveValues(cv) {
  const now = Date.now();
  const out = {};
  for (const [k, c] of Object.entries(cv.channels)) {
    if (!c || !Number.isFinite(c.v) || !Number.isFinite(c.ts)) continue;
    if (now - c.ts > config.freshness.staleMs) continue;
    out[k] = c.v;
  }
  return out;
}

function onTelemetry(cv, payload, raw) {
  // Preserve raw health/diagnostics for model validation, including bad frames
  // that must clear its window. Do not feed a merged or forward-filled snapshot.
  mlWorkers.get(cv.id)?.push(payload);
  const r = validate(payload, CHANNELS);
  for (const rej of r.rejected) {
    store.reject('telemetry', `${rej.key}=${rej.val}: ${rej.why}`, raw);
    cv.counters.rejects++;
  }
  const node = typeof payload.node === 'string' ? payload.node : null;
  if (node && Number.isFinite(payload.diagnostics?.pulses)) {
    const d = payload.diagnostics;
    cv.hallDiagnostics = { node, ts: r.ts };
    for (const key of ['pulses', 'raw_edges', 'period_ms', 'last_pulse_age_ms', 'pin_level']) {
      if (Number.isFinite(d[key]) && d[key] >= 0) cv.hallDiagnostics[key] = d[key];
    }
  }
  if (payload.sensor_health) applySensorHealth(cv, node, payload.sensor_health, r.values);
  if (node) touchNode(node, cv.id, payload);
  if (!r.ok && !payload.sensor_health) return;
  const playback = payload.playback;
  cv.playback = Number.isFinite(playback?.recorded_at_ms) && Number.isFinite(playback?.rate) && playback.rate > 0
    ? { recorded_at_ms: playback.recorded_at_ms, rate: playback.rate, loop: playback.loop === true,
      cycle: Number.isSafeInteger(playback.cycle) && playback.cycle > 0 ? playback.cycle : null } : null;
  if (r.ok) store.telemetry(r.ts, cv.id, node, payload.seq, r.values);
  cv.counters.telemetry++;
  cv.lastMessageTs = Date.now();

  for (const [k, v] of Object.entries(r.values)) {
    cv.channels[k] = { v, ts: r.ts, node };
  }

  // Everything below reasons about the machine, so it reads the merged state
  // rather than this one packet.
  const merged = liveValues(cv);

  const state = inferOperatingState(merged, { state: cv.operating_state, speed: cv.prevSpeed });
  cv.operating_state = state;
  cv.prevSpeed = merged.belt_speed ?? cv.prevSpeed;

  const ev = evaluateTelemetry(cv.config, merged);
  cv.derived = ev.derived;
  cv.telemetrySkipped = ev.skipped;
  // Kept so the schematic can show headroom, not just breaches.
  cv.telemetryMetrics = ev.metrics;
  if (Number.isFinite(ev.derived.expected_belt_speed) && Number.isFinite(merged.belt_speed)
      && ev.derived.expected_belt_speed > 0.05) {
    const slip = ((ev.derived.expected_belt_speed - merged.belt_speed) / ev.derived.expected_belt_speed) * 100;
    cv.channels.slip_ratio = { v: slip, ts: r.ts, node: 'derived' };
  }
  if (Number.isFinite(merged.temperature) && Number.isFinite(merged.ambient)) {
    cv.channels.temperature_delta = { v: merged.temperature - merged.ambient,
      ts: Math.min(cv.channels.temperature.ts, cv.channels.ambient.ts), node: 'derived' };
  } else delete cv.channels.temperature_delta;

  applyFindings(cv, null, persistentFindings(cv, ev), 'telemetry');
}

// The channel whose NEW sample decides each telemetry rule. Merged state is
// re-evaluated on every node's frame, so counting evaluations would let one
// vibration frame "persist" merely because the thermal node published twice.
const RULE_SAMPLE = {
  vibration_high: 'vibration_rms', vibration_impulsive: 'vibration_crest',
  thermal_delta: 'temperature', motor_overcurrent: 'motor_current_rms',
  slip_ratio: 'belt_speed', speed_deviation: 'motor_rpm',
};

/**
 * Drop planned-inspection findings that have not held for `persistSamples`
 * consecutive new samples. Urgent/critical pass at once, and rules without a
 * sample channel are not delayed. Metrics (component colours) are untouched:
 * they keep showing the instantaneous measurement.
 */
function persistentFindings(cv, ev) {
  const need = Math.max(1, Math.round(cv.config.thresholds?.persistSamples ?? 1));
  cv.persist ??= {};
  for (const m of ev.metrics) {
    const channel = RULE_SAMPLE[m.rule];
    const ts = channel ? cv.channels[channel]?.ts : undefined;
    const p = (cv.persist[m.rule] ??= { ts: null, count: 0 });
    if (!Number.isFinite(ts) || ts === p.ts) continue;
    p.ts = ts;
    p.count = Number.isFinite(m.ratio) && m.ratio >= 1 ? p.count + 1 : 0;
  }
  return ev.findings.filter((f) => f.level === 'urgent_inspection' || f.level === 'critical'
    || !RULE_SAMPLE[f.rule] || (cv.persist[f.rule]?.count ?? 0) >= need);
}

function onJointPass(cv, payload, raw, source) {
  const jointId = typeof payload.joint_id === 'string' ? payload.joint_id.trim() : '';
  if (!jointId) {
    store.reject('joint', 'missing joint_id', raw);
    cv.counters.rejects++;
    return;
  }
  const r = validate(payload, JOINT_CHANNELS);
  for (const rej of r.rejected) {
    store.reject('joint', `${rej.key}=${rej.val}: ${rej.why}`, raw);
    cv.counters.rejects++;
  }

  // Seam open area is only comparable between passes at ONE operating state:
  // the same open joint measured 0.052 stopped and 0.020 running, because
  // motion blur lightens the gap. The limit and the trend assume steady speed,
  // so at any other state - including 'unknown', which means no belt_speed
  // sensor - the value is logged as a reject and never stored or baselined.
  if (source === 'vision' && Number.isFinite(r.values.seam_open_area) && cv.operating_state !== 'steady') {
    store.reject('vision', `seam_open_area=${r.values.seam_open_area} discarded: belt ${cv.operating_state}, only comparable at steady speed`, raw);
    cv.counters.rejects++;
    delete r.values.seam_open_area;
  }

  const rec = {
    ts: r.ts, conveyor: cv.id, joint_id: jointId,
    lap: Number.isFinite(payload.lap) ? payload.lap : null,
    belt_speed: Number.isFinite(payload.belt_speed) ? payload.belt_speed : null,
    image_quality: Number.isFinite(payload.image_quality) ? payload.image_quality : null,
    cv_confidence: Number.isFinite(payload.cv_confidence) ? payload.cv_confidence : null,
    evidence_frame: typeof payload.evidence_frame === 'string' ? payload.evidence_frame : null,
    source, values: r.values,
  };
  // Merged with the other source's report of the same lap, if there was one.
  const merged = store.jointPass(rec);
  cv.counters[source === 'vision' ? 'vision' : 'joints']++;
  cv.lastMessageTs = Date.now();

  // Everything downstream evaluates the MERGED passage, so a rule that needs
  // a timing channel and a vision channel together can actually fire.
  const mergedValues = {};
  for (const k of Object.keys(JOINT_CHANNELS)) {
    if (merged[k] !== null && merged[k] !== undefined) mergedValues[k] = merged[k];
  }

  const j = (cv.joints[jointId] ??= { id: jointId, label: jointId, type: null, passes: 0 });
  j.passes = store.countPasses(cv.id, jointId);
  j.last_ts = r.ts;
  j.first_ts ??= r.ts;
  j.lap = merged.lap;
  j.last = mergedValues;
  if (merged.evidence_frame) j.evidence_frame = merged.evidence_frame;
  if (merged.image_quality !== null) j.image_quality = merged.image_quality;
  // A later ESP32 pass can update `j.last`; keep the last camera inspection
  // separate so the dashboard never presents merged sensor data as a new
  // crack measurement.
  if (source === 'vision' && (r.ok || rec.evidence_frame)) {
    j.lastVision = {
      ts: r.ts, receivedAt: Date.now(), values: { ...r.values },
      image_quality: rec.image_quality, cv_confidence: rec.cv_confidence,
      evidence_frame: rec.evidence_frame,
    };
  }

  // Evaluate BEFORE folding this pass into the baseline, so a bad pass is
  // judged against clean history rather than partly against itself.
  const ev = evaluateJointPass(store, cv.config, { ...rec, values: mergedValues });
  j.risk = ev.risk;
  j.findings = ev.findings;
  j.metrics = ev.metrics;
  j.skipped = ev.skipped;

  for (const [ch, val] of Object.entries(r.values)) {
    store.updateBaseline(cv.id, jointId, ch, val, r.ts, cv.config.baselineLaps);
  }
  j.baseline = store.allBaselines(cv.id, jointId);
  j.baselineReady = Object.values(j.baseline).some((b) => b.n >= cv.config.baselineLaps);

  applyFindings(cv, jointId, ev.findings, source);
  if (typeof payload.node === 'string') touchNode(payload.node, cv.id, payload);
}

function onAnalysis(cv, payload) {
  // Output of YOUR model, if you run one. Stored and displayed verbatim.
  const ts = Number.isFinite(payload.ts) ? payload.ts : Date.now();
  cv.analysis = { ...payload, ts, received: Date.now() };
  store.analysis(ts, cv.id, payload);
  cv.lastMessageTs = Date.now();
  if (typeof payload.risk === 'string') {
    cv.risk = payload.risk;
    cv.riskSource = `model ${payload.model_version ?? ''}`.trim();
  }
}

function touchNode(node, conveyorId, payload) {
  const meta = {
    firmware: payload.fw ?? payload.firmware ?? null,
    rssi: Number.isFinite(payload.rssi) ? payload.rssi : null,
    uptime_s: Number.isFinite(payload.uptime_s) ? payload.uptime_s : null,
    health: payload.sensor_health ? normaliseHealth(payload.sensor_health) : null,
    ip: typeof payload.ip === 'string' ? payload.ip : null,
  };
  nodeSeen.set(node, { ts: Date.now(), conveyor: conveyorId, meta });
  store.nodeStatus(node, conveyorId, true, meta);
}

/**
 * Raise alarms for new findings, de-duplicated per (joint, rule).
 *
 * A repeat of an OPEN alarm is not silent: if the same fault comes back at a
 * worse level or a larger ratio of its limit, the open alarm is escalated in
 * place, so the card shows the peak rather than the first, smaller breach.
 */
const openKeys = new Map(); // `${cv}|${joint}|${rule}` -> { id, level, ratio }
// Re-arm de-duplication from the database, so a restart does not raise a
// second copy of every alarm that is still open.
for (const c of config.conveyors) {
  for (const a of store.openAlarms(c.id)) {
    let ev = null;
    try { ev = JSON.parse(a.evidence ?? 'null'); } catch { /* legacy row */ }
    if (!ev?.rule) continue;
    const key = `${c.id}|${a.joint_id ?? '-'}|${ev.rule}`;
    if (!openKeys.has(key)) openKeys.set(key, { id: a.id, level: a.level, ratio: ev.ratio ?? null });
  }
}
function applyFindings(cv, jointId, findings, source) {
  for (const f of findings) {
    const key = `${cv.id}|${jointId ?? '-'}|${f.rule}`;
    const evidence = { rule: f.rule, component: f.component ?? null, source, measured: f.measured, ratio: f.ratio ?? null };
    const open = openKeys.get(key);
    if (open) {
      const level = worse(f.level, open.level);
      const larger = Number.isFinite(f.ratio) && (!Number.isFinite(open.ratio) || f.ratio > open.ratio);
      if (level === open.level && !larger) continue;
      store.updateAlarm(open.id, level, f.message, evidence);
      openKeys.set(key, { id: open.id, level, ratio: larger ? f.ratio : open.ratio });
      broadcast({ type: 'alarm', alarm: { id: open.id, ts: Date.now(), conveyor: cv.id, joint_id: jointId, level, family: f.family, message: f.message, evidence: JSON.stringify(evidence), escalated: true } });
      continue;
    }
    const id = store.alarm(Date.now(), cv.id, jointId, f.level, f.family, f.message, evidence);
    openKeys.set(key, { id, level: f.level, ratio: f.ratio ?? null });
    broadcast({ type: 'alarm', alarm: { id, ts: Date.now(), conveyor: cv.id, joint_id: jointId, level: f.level, family: f.family, message: f.message, evidence: JSON.stringify(evidence) } });
  }
  recomputeRisk(cv);
}

function recomputeRisk(cv) {
  if (cv.analysis?.risk) return; // a real model outranks the rule layer
  let r = null;
  for (const a of store.openAlarms(cv.id)) r = r === null ? a.level : worse(r, a.level);
  if (r === null) {
    // No alarms. Only claim "healthy" once we have actually measured something.
    const any = Object.keys(cv.channels).length > 0 || Object.keys(cv.joints).length > 0;
    cv.risk = any ? 'healthy' : 'unknown';
    cv.riskSource = any ? 'rules: no rule triggered' : 'no data received yet';
  } else {
    cv.risk = r;
    cv.riskSource = 'rules';
  }
}

function handleMessage(topic, buf) {
  const parts = topicParts(topic);
  if (!parts || parts.site !== config.site) return;
  const cv = live.get(parts.conveyor);
  if (!cv) { store.reject(topic, `unknown conveyor "${parts.conveyor}"`, ''); return; }

  // The preview topic is binary, ephemeral, and local to this gateway. Never
  // parse/log it as JSON or forward pixels over the optional public relay.
  if (parts.kind === 'camera') {
    if (parts.rest.length !== 1 || parts.rest[0] !== 'frame' || !cameraPreviews.accept(cv.id, buf)) {
      cv.counters.rejects++;
      store.reject(topic, 'invalid camera JPEG or topic', '');
    }
    return;
  }

  const raw = buf.toString('utf8');

  let payload;
  try { payload = JSON.parse(raw); }
  catch { store.reject(topic, 'payload is not valid JSON', raw); cv.counters.rejects++; return; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    store.reject(topic, 'payload must be a JSON object', raw);
    cv.counters.rejects++;
    if (parts.kind === 'telemetry') mlWorkers.get(cv.id)?.invalidate('Invalid telemetry payload');
    return;
  }

  switch (parts.kind) {
    case 'telemetry': onTelemetry(cv, payload, raw); break;
    case 'joint':     onJointPass(cv, payload, raw, 'esp32'); break;
    case 'vision':    onJointPass(cv, payload, raw, 'vision'); break;
    case 'analysis':  onAnalysis(cv, payload); break;
    case 'node': {
      const nodeId = parts.rest[0];
      if (parts.rest[1] === 'status' && nodeId) {
        const online = payload.online !== false && payload.status !== 'offline';
        if (online) touchNode(nodeId, cv.id, payload);
        else {
          nodeSeen.delete(nodeId); store.nodeStatus(nodeId, cv.id, false, {});
          if (['esp32-vibration-01', 'esp32-thermal-01', 'esp32-marker-01'].includes(nodeId)) {
            mlWorkers.get(cv.id)?.invalidate(`Sensor disconnected: ${nodeId}`);
          }
        }
      }
      break;
    }
    default: store.reject(topic, `unknown topic kind "${parts.kind}"`, raw);
  }
  pushSnapshot();
}

// ------------------------------------------------------------------- broker

let broker = null;
if (config.mqtt.embedded) {
  const aedes = new Aedes();
  if (config.mqtt.username) {
    aedes.authenticate = (client, u, p, done) => {
      const ok = u === config.mqtt.username && p?.toString() === config.mqtt.password;
      done(ok ? null : Object.assign(new Error('bad credentials'), { returnCode: 4 }), ok);
    };
  }
  aedes.on('client', (c) => console.log(`[broker] connect   ${c.id}`));
  aedes.on('clientDisconnect', (c) => console.log(`[broker] disconnect ${c.id}`));
  aedes.on('clientError', (c, e) => console.log(`[broker] error ${c?.id}: ${e.message}`));
  broker = createNetServer(aedes.handle);
  broker.listen(config.mqtt.port, config.mqtt.host, () => {
    console.log(`[broker] mqtt://${config.mqtt.host}:${config.mqtt.port}`);
  });
  broker.on('error', (e) => {
    console.error(`[broker] cannot listen on ${config.mqtt.port}: ${e.message}`);
    console.error('         Another broker already running? Set mqtt.embedded=false in server/config.js.');
  });
}

const client = mqtt.connect(config.mqtt.url, {
  clientId: `beltguard-gateway-${process.pid}`,
  username: config.mqtt.username ?? undefined,
  password: config.mqtt.password ?? undefined,
  reconnectPeriod: 2000,
});
client.on('connect', () => {
  const t = TOPICS.subscribeAll(config.site);
  client.subscribe(t, { qos: 1 }, (e) => {
    console.log(e ? `[mqtt] subscribe failed: ${e.message}` : `[mqtt] subscribed ${t}`);
  });
});
client.on('error', (e) => console.error(`[mqtt] ${e.message}`));
client.on('message', (topic, buf) => {
  try { handleMessage(topic, buf); }
  catch (e) { console.error(`[ingest] ${topic}: ${e.message}`); store.reject(topic, e.message, buf.toString('utf8')); }
});

// --------------------------------------------------------------- snapshot

function snapshot() {
  return {
    type: 'snapshot',
    server: { now: Date.now(), uptime_s: Math.round((Date.now() - started) / 1000), site: config.site,
      siteLabel: config.siteLabel ?? config.site, timeZone: config.timeZone ?? null },
    mqtt: { connected: client.connected, broker: config.mqtt.embedded ? 'embedded' : config.mqtt.url, port: config.mqtt.port },
    conveyors: config.conveyors.map((c) => {
      const cv = live.get(c.id);
      const channels = {};
      for (const [k, spec] of Object.entries(CHANNELS)) {
        const s = cv.channels[k];
        channels[k] = s
          ? { value: s.v, ts: s.ts, node: s.node, state: freshness(s.ts), unit: spec.unit, label: spec.label, group: spec.group }
          : { value: null, ts: null, node: null, state: 'never', unit: spec.unit, label: spec.label, group: spec.group };
      }
      const alarms = store.openAlarms(c.id);
      const joints = Object.values(cv.joints).sort((a, b) => a.id.localeCompare(b.id));
      return {
        id: c.id, label: c.label,
        components: componentStatus({
          channels, alarms, joints, model: c.model ?? 'mining',
          // Joint rules also speak about shared parts (marker asymmetry and
          // lateral offset are evidence about belt tracking), so their metrics
          // have to reach the component fold too - not just the drive rules.
          metrics: [
            ...(cv.telemetryMetrics ?? []),
            ...joints.flatMap((j) => j.metrics ?? []),
          ],
        }),
        geometry: {
          model: c.model ?? 'mining',
          beltLengthM: c.beltLengthM, beltWidthMm: c.beltWidthMm,
          driveRatedCurrentA: c.driveRatedCurrentA, pulleyDiameterMm: c.pulleyDiameterMm,
          gearRatio: c.gearRatio,
          configured: [c.beltLengthM, c.pulleyDiameterMm, c.gearRatio].every((x) => x !== null),
        },
        thresholds: c.thresholds,
        baselineLaps: c.baselineLaps,
        channels,
        operating_state: cv.operating_state,
        risk: cv.risk, riskSource: cv.riskSource,
        analysis: cv.analysis,
        ml: mlWorkers.get(cv.id)?.snapshot() ?? null,
        playback: cv.playback ?? null,
        sensorHealth: cv.sensorHealth ?? null,
        hallDiagnostics: cv.hallDiagnostics ?? null,
        telemetrySkipped: cv.telemetrySkipped ?? [],
        joints,
        alarms,
        counters: cv.counters,
        stored: store.counts(c.id),
        lastMessageTs: cv.lastMessageTs,
      };
    }),
    nodes: store.nodes().map((n) => ({
      ...n,
      health: n.health ? JSON.parse(n.health) : null,
      state: nodeSeen.has(n.node) ? freshness(nodeSeen.get(n.node).ts) : 'offline',
    })),
    rejects: store.recentRejects(20),
  };
}

// -------------------------------------------------------------- http + ws

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function json(res, code, body) {
  const s = JSON.stringify(body);
  res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(s) });
  res.end(s);
}

async function serveStatic(res, base, relPath, fallback) {
  const clean = normalize(relPath).replace(/^([.][.][/\\])+/, '');
  const file = join(base, clean);
  if (!resolve(file).startsWith(resolve(base) + sep) && resolve(file) !== resolve(base)) {
    return json(res, 403, { error: 'forbidden' });
  }
  try {
    const st = await stat(file);
    if (st.isDirectory()) throw new Error('dir');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    if (fallback) return serveStatic(res, base, fallback, null);
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return {}; }
}

/**
 * Every gateway action a client can ask for, local or remote, in one place.
 *
 * The relay routes `history`, `ack` and `close` down to `onCommand`, and the
 * dashboard reaches the same three through HTTP. Both call THIS function, so
 * there is exactly one implementation of what an ack means, one place where
 * closing an alarm reopens the risk calculation, and no way for the two paths
 * to drift apart.
 */
async function executeCommand({ action, payload = {} }) {
  if (action === 'history') {
    const cid = payload.conveyor ?? config.conveyors[0].id;
    const channel = payload.channel;
    if (!channel || !CHANNELS[channel]) throw new Error(`unknown channel: ${channel}`);
    const minutes = Number(payload.minutes ?? 15);
    return {
      channel,
      unit: CHANNELS[channel].unit,
      points: store.history(cid, channel, Date.now() - minutes * 60000),
    };
  }

  if (action === 'ack') {
    const id = Number(payload.alarmId);
    if (!Number.isFinite(id)) throw new Error('alarmId required');
    store.ackAlarm(id, payload.by ?? 'mobile');
    pushSnapshot();
    return { acked: id };
  }

  if (action === 'close') {
    const id = Number(payload.alarmId);
    if (!Number.isFinite(id)) throw new Error('alarmId required');
    store.closeAlarm(id, payload.outcome, payload.technician, payload.notes);
    // Closing the alarm must also clear the key that suppressed re-raising it,
    // or the same fault stays invisible until the process restarts.
    for (const [key, value] of openKeys) if (value.id === id) openKeys.delete(key);
    for (const cv of live.values()) recomputeRisk(cv);
    pushSnapshot();
    return { closed: id };
  }

  throw new Error(`unknown action: ${action}`);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
  const p = url.pathname;

  if (p === '/api/state') return json(res, 200, snapshot());

  if (p === '/api/camera/frame' && req.method === 'GET') {
    const conveyor = url.searchParams.get('conveyor') ?? config.conveyors[0].id;
    if (!live.has(conveyor)) return json(res, 404, { error: 'unknown conveyor' });
    const frame = cameraPreviews.get(conveyor);
    if (!frame) return json(res, 503, { error: 'live camera frame unavailable' });
    res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': frame.bytes.length,
      'cache-control': 'no-store', 'x-frame-received-at': String(frame.receivedAt) });
    return res.end(frame.bytes);
  }

  if (p === '/api/history') {
    try {
      return json(res, 200, await executeCommand({
        action: 'history',
        payload: {
          conveyor: url.searchParams.get('conveyor') ?? undefined,
          channel: url.searchParams.get('channel'),
          minutes: url.searchParams.get('minutes') ?? undefined,
        },
      }));
    } catch (err) {
      return json(res, 400, { error: err.message });
    }
  }

  if (p.startsWith('/api/joint/')) {
    const jointId = decodeURIComponent(p.slice('/api/joint/'.length));
    const cid = url.searchParams.get('conveyor') ?? config.conveyors[0].id;
    return json(res, 200, {
      joint_id: jointId,
      passes: store.jointHistory(cid, jointId, Number(url.searchParams.get('limit') ?? 300)),
      baseline: store.allBaselines(cid, jointId),
    });
  }

  if (p === '/api/alarms') {
    const cid = url.searchParams.get('conveyor') ?? config.conveyors[0].id;
    return json(res, 200, { alarms: store.recentAlarms(cid, 200) });
  }

  const ack = p.match(/^\/api\/alarms\/(\d+)\/ack$/);
  if (ack && req.method === 'POST') {
    const b = await readBody(req);
    try {
      return json(res, 200, { ok: true, ...await executeCommand({
        // A local dashboard click is an operator at the machine; a relayed
        // ack defaults to 'mobile' inside executeCommand.
        action: 'ack', payload: { alarmId: ack[1], by: b.by ?? 'operator' },
      }) });
    } catch (err) {
      return json(res, 400, { error: err.message });
    }
  }

  const close = p.match(/^\/api\/alarms\/(\d+)\/close$/);
  if (close && req.method === 'POST') {
    const b = await readBody(req);
    try {
      return json(res, 200, { ok: true, ...await executeCommand({
        action: 'close',
        payload: { alarmId: close[1], outcome: b.outcome, technician: b.technician, notes: b.notes },
      }) });
    } catch (err) {
      return json(res, 400, { error: err.message });
    }
  }

  if (p === '/api/contract') {
    return json(res, 200, {
      site: config.site,
      topics: {
        telemetry: TOPICS.telemetry(config.site, '<conveyor_id>'),
        joint: TOPICS.jointEvent(config.site, '<conveyor_id>'),
        vision: TOPICS.vision(config.site, '<conveyor_id>'),
        cameraFrame: TOPICS.cameraFrame(config.site, '<conveyor_id>'),
        analysis: TOPICS.analysis(config.site, '<conveyor_id>'),
        nodeStatus: TOPICS.nodeStatus(config.site, '<conveyor_id>'),
      },
      channels: CHANNELS, jointChannels: JOINT_CHANNELS,
      conveyors: config.conveyors.map((c) => c.id),
    });
  }

  if (p.startsWith('/evidence/')) return serveStatic(res, EVIDENCE, p.slice('/evidence/'.length), null);
  // The bring-up guide, so anyone on the plant WiFi can read it at the belt.
  if (p.startsWith('/docs/')) return serveStatic(res, DOCS, p.slice('/docs/'.length), null);
  return serveStatic(res, WEB, p === '/' ? 'index.html' : p, 'index.html');
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  ws.send(JSON.stringify(snapshot()));
  ws.on('error', () => {});
});
// ws re-emits the HTTP server's listen errors on itself; without this handler
// an occupied port surfaces as a raw stack trace instead of the message below.
wss.on('error', () => {});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n[http]   Port ${config.http.port} is already in use.`);
    console.error('         A BeltGuard gateway is most likely already running.');
    console.error(`         Open http://localhost:${config.http.port} before starting a second one,`);
    console.error('         or change http.port in server/config.js.\n');
  } else if (e.code === 'EACCES') {
    console.error(`\n[http]   Not permitted to listen on port ${config.http.port}.\n`);
  } else {
    console.error(`\n[http]   ${e.message}\n`);
  }
  process.exit(1);
});

function broadcast(msg) {
  const s = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(s);
  // Same payload, second sink. Anything the dashboard sees, the phone sees.
  relayPublisher?.send(msg);
}

// Coalesce pushes: telemetry can arrive faster than a browser needs redrawing.
let pushPending = false;
function pushSnapshot() {
  if (pushPending) return;
  pushPending = true;
  setTimeout(() => { pushPending = false; broadcast(snapshot()); }, 250);
}
// Heartbeat so freshness badges decay to OFFLINE even when nothing arrives.
setInterval(() => broadcast(snapshot()), 2000);
setInterval(() => store.prune(config.storage.rawDays), 3600_000);

server.listen(config.http.port, config.http.host, () => {
  console.log(`[http]   dashboard on http://localhost:${config.http.port}`);
  console.log(`[state]  waiting for the first packet - nothing is displayed until a node publishes`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log('\nshutting down');
    for (const worker of mlWorkers.values()) worker.stop();
    try { client.end(true); } catch {}
    try { broker?.close(); } catch {}
    try { store.close(); } catch {}
    process.exit(0);
  });
}
