import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_SCRIPT, demoStateAt, loopsUpTo } from '../web/demo-mode.js';

test('the demo opens inside every configured limit and closes outside them', () => {
  const start = demoStateAt(0);
  assert.equal(start.mlStatus, 'NORMAL');
  assert.equal(start.vibrationLevel, null);
  assert.equal(start.thermalLevel, null);
  assert.ok(start.vibration_rms < DEMO_SCRIPT.ruleLimits.vibrationRmsG);

  const end = demoStateAt(45);
  assert.equal(end.mlStatus, 'CRITICAL');
  assert.equal(end.vibrationLevel, 'critical');
  assert.ok(end.vibration_rms > DEMO_SCRIPT.ruleLimits.vibrationRmsG);
  assert.ok(end.temperature_delta > DEMO_SCRIPT.ruleLimits.tempRiseC);
});

test('ML status changes only at the real thresholds in models/thresholds.json', () => {
  const { watch, warning, critical } = DEMO_SCRIPT.mlThresholds;
  assert.deepEqual([watch, warning, critical], [33.9, 62.2, 93.7]);
  for (let t = 0; t <= 60; t += 0.1) {
    const s = demoStateAt(t);
    const expected = s.anomaly_score >= critical ? 'CRITICAL'
      : s.anomaly_score >= warning ? 'WARNING'
        : s.anomaly_score >= watch ? 'WATCH' : 'NORMAL';
    assert.equal(s.mlStatus, expected, `at t=${t.toFixed(1)}`);
  }
});

test('the fault develops monotonically - no value jumps backwards mid-story', () => {
  let prevVib = -Infinity, prevTemp = -Infinity, prevRpm = Infinity, prevScore = -Infinity;
  for (let t = 27; t <= 38; t += 0.1) {
    const s = demoStateAt(t);
    assert.ok(s.vibration_rms >= prevVib - 1e-9, `vibration dipped at ${t.toFixed(1)}`);
    assert.ok(s.temperature >= prevTemp - 1e-9, `temperature dipped at ${t.toFixed(1)}`);
    assert.ok(s.hall_rpm <= prevRpm + 1e-9, `rpm rose at ${t.toFixed(1)}`);
    assert.ok(s.anomaly_score >= prevScore - 1e-9, `score dipped at ${t.toFixed(1)}`);
    ({ vibration_rms: prevVib, temperature: prevTemp, hall_rpm: prevRpm, anomaly_score: prevScore } = s);
  }
});

test('belt speed is derived from rpm, never stated independently', () => {
  for (const t of [0, 15, 30, 36, 59]) {
    const s = demoStateAt(t);
    assert.ok(Math.abs(s.belt_speed - (s.hall_rpm / 60) * 1.2) < 1e-9,
      `belt_speed and hall_rpm disagree at t=${t}`);
  }
});

test('belt position is a pure function of time, so any frame can be re-rendered alone', () => {
  // loopsUpTo() must not depend on call order - this is what makes the
  // recorder deterministic after advanceMotion()'s accumulator was dropped.
  const direct = loopsUpTo(42);
  loopsUpTo(7); loopsUpTo(59); loopsUpTo(0);
  assert.equal(loopsUpTo(42), direct);

  // Monotonic, and never runs backwards while the belt is moving.
  let prev = -Infinity;
  for (let t = 0; t <= 60; t += 0.25) {
    const loops = loopsUpTo(t);
    assert.ok(loops >= prev, `belt travel went backwards at ${t}`);
    prev = loops;
  }

  // Against a hand-computed integral: 27 s at a constant 124 rpm.
  assert.ok(Math.abs(loopsUpTo(27) - (27 * 124) / 60) < 1e-9);
  // The slowing belt must cover less ground than it would at baseline.
  assert.ok(loopsUpTo(38) < (38 * 124) / 60);
});

test('the script never claims a capability the system does not have', () => {
  // Guards the wording in ML/SIH-2026/AGENTS.md section 2. If someone adds a
  // caption promising RUL or a named fault mode, this fails.
  const text = JSON.stringify(DEMO_SCRIPT).toLowerCase();
  for (const banned of ['remaining useful', 'days until', 'probability of failure',
    'confidence', 'bearing failure', 'splice tear', 'rpm deviation', '% accurate']) {
    assert.ok(!text.includes(banned), `demo script must not claim "${banned}"`);
  }
  // Belt speed is a corroborating signal; no rule level is ever derived from it.
  for (const t of [0, 30, 36, 50]) {
    assert.deepEqual(Object.keys(demoStateAt(t)).filter((k) => k.endsWith('Level')).sort(),
      ['thermalLevel', 'vibrationLevel']);
  }
});

test('scene timings tile the whole runtime with no gap or overlap', () => {
  const { scenes, duration } = DEMO_SCRIPT;
  assert.equal(scenes[0].t0, 0);
  assert.equal(scenes.at(-1).t1, duration);
  for (let i = 1; i < scenes.length; i++) {
    assert.equal(scenes[i].t0, scenes[i - 1].t1, `gap before scene ${scenes[i].id}`);
  }
  assert.ok(duration >= 45 && duration <= 60, 'brief requires 45-60 s');
});
