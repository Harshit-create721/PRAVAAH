import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateJointPass, MIN_TREND_SAMPLES } from './rules.js';

const conveyor = (thresholds = {}) => ({
  id: 'CV-T', baselineLaps: 5,
  thresholds: {
    markerAsymmetryPct: 1.5, markerDriftPct: 2, impactRmsRisePct: 40, beltOffsetMm: 15,
    crackGrowthMmPerLap: 0.05, seamOpenAreaLimit: 0.009, ...thresholds,
  },
});
// No baselines, and whatever history the test hands over.
const fakeStore = (history = []) => ({ baseline: () => null, jointHistory: () => history });
const pass = (values, lap = 1) => ({ joint_id: 'J01', lap, values });
const rule = (ev, name) => ev.findings.find((f) => f.rule === name);
const why = (ev, name) => ev.skipped.find((s) => s.rule === name)?.why ?? '';

test('seam opening: a sound splice is healthy, a separated one alarms with the measurement', () => {
  const sound = evaluateJointPass(fakeStore(), conveyor(), pass({ seam_open_area: 0.001 }));
  assert.equal(rule(sound, 'seam_opening'), undefined);
  assert.equal(sound.metrics.find((m) => m.rule === 'seam_opening').level, 'healthy');

  const opening = evaluateJointPass(fakeStore(), conveyor(), pass({ seam_open_area: 0.012 }));
  assert.equal(rule(opening, 'seam_opening').level, 'planned_inspection');

  // 0.021 is what the damaged bench joint actually measured while running.
  const open = evaluateJointPass(fakeStore(), conveyor(), pass({ seam_open_area: 0.021 }));
  const f = rule(open, 'seam_opening');
  assert.equal(f.level, 'urgent_inspection');
  assert.equal(f.measured.open_area, 0.021);
  assert.equal(f.measured.limit, 0.009);
  assert.match(f.message, /0\.0210/);
  assert.equal(open.risk, 'urgent_inspection');
});

test('seam opening is "not configured", never guessed, without a measured limit', () => {
  for (const limit of [null, undefined, 0]) {
    const ev = evaluateJointPass(fakeStore(), conveyor({ seamOpenAreaLimit: limit }), pass({ seam_open_area: 0.5 }));
    assert.equal(rule(ev, 'seam_opening'), undefined, `limit ${limit}`);
    assert.match(why(ev, 'seam_opening'), /seamOpenAreaLimit in config/);
  }
});

test('seam growth needs enough passes, ignores noise and closing, and flags widening as urgent', () => {
  const hist = (fn, n = MIN_TREND_SAMPLES + 2) =>
    Array.from({ length: n }, (_, i) => ({ lap: i + 1, seam_open_area: fn(i + 1) }));

  const few = evaluateJointPass(fakeStore(hist((l) => 0.001, 4)), conveyor(), pass({ seam_open_area: 0.001 }, 5));
  assert.match(why(few, 'seam_growth'), new RegExp(`needs ${MIN_TREND_SAMPLES} measured passes`));

  const noisy = evaluateJointPass(fakeStore(hist((l) => (l % 2 ? 0.0010 : 0.0012))), conveyor(), pass({ seam_open_area: 0.0011 }, 13));
  assert.equal(rule(noisy, 'seam_growth'), undefined);
  assert.match(why(noisy, 'seam_growth'), /noise|not widening/);

  const closing = evaluateJointPass(fakeStore(hist((l) => 0.02 - 0.001 * l)), conveyor(), pass({ seam_open_area: 0.007 }, 13));
  assert.equal(rule(closing, 'seam_growth'), undefined);
  assert.match(why(closing, 'seam_growth'), /not widening/);

  const widening = evaluateJointPass(
    fakeStore(hist((l) => 0.001 + 0.0005 * l + (l % 3) * 0.00002)),
    conveyor(), pass({ seam_open_area: 0.0075 }, 13));
  const f = rule(widening, 'seam_growth');
  assert.ok(f, 'widening seam should be a finding');
  assert.equal(f.level, 'urgent_inspection');
  assert.ok(Math.abs(f.measured.growth_per_lap - 0.0005) < 0.0001, `slope ${f.measured.growth_per_lap}`);
  assert.equal(f.measured.samples, MIN_TREND_SAMPLES + 2);
  assert.equal(widening.risk, 'urgent_inspection');
});

test('without the vision channel both seam rules say what they need', () => {
  const ev = evaluateJointPass(fakeStore(), conveyor(), pass({ event_vibration_rms: 0.3 }));
  assert.match(why(ev, 'seam_opening'), /seam_open_area from the vision node/);
  assert.match(why(ev, 'seam_growth'), /seam_open_area from the vision node/);
  assert.equal(ev.findings.length, 0);
});
