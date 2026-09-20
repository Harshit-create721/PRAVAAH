import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from './store.js';

test('an existing database gains new joint channels without losing its passes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pravaah-store-'));
  const file = join(dir, 'old.db');
  // The joint_pass table exactly as it existed before seam_open_area.
  const legacy = new DatabaseSync(file);
  legacy.exec(`CREATE TABLE joint_pass (
    id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, conveyor TEXT NOT NULL, joint_id TEXT NOT NULL,
    lap INTEGER, belt_speed REAL, image_quality REAL, cv_confidence REAL, evidence_frame TEXT, source TEXT,
    joint_marker_dt_left REAL, joint_marker_dt_right REAL, marker_distance_left REAL, marker_distance_right REAL,
    event_vibration_rms REAL, event_vibration_peak REAL, event_kurtosis REAL, crack_length REAL,
    opening REAL, edge_separation REAL, belt_offset REAL)`);
  legacy.exec(`INSERT INTO joint_pass (ts, conveyor, joint_id, lap, crack_length) VALUES (1, 'CV-01', 'J01', 1, 3.5)`);
  legacy.close();

  const store = new Store(file);
  try {
    const cols = store.db.prepare('PRAGMA table_info(joint_pass)').all().map((c) => c.name);
    assert.ok(cols.includes('seam_open_area'), cols.join(','));

    const old = store.jointHistory('CV-01', 'J01');
    assert.equal(old.length, 1);
    assert.equal(old[0].crack_length, 3.5);
    assert.equal(old[0].seam_open_area, null);

    const row = store.jointPass({ ts: 2, conveyor: 'CV-01', joint_id: 'J01', lap: 2, source: 'vision', values: { seam_open_area: 0.0123 } });
    assert.equal(row.seam_open_area, 0.0123);
    assert.equal(store.countPasses('CV-01', 'J01'), 2);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
