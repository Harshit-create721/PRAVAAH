import test from 'node:test';
import assert from 'node:assert/strict';
import { CameraPreviewStore } from './camera-preview.js';

test('camera preview accepts bounded JPEGs, selects conveyor and expires stale frames', () => {
  let now = 1000;
  const previews = new CameraPreviewStore({ maxAgeMs: 3000, maxBytes: 8, now: () => now });
  const jpeg = Buffer.from([0xff, 0xd8, 1, 2, 0xff, 0xd9]);
  assert.equal(previews.accept('CV-01', jpeg), true);
  assert.equal(previews.get('CV-01')?.bytes, jpeg);
  assert.equal(previews.get('CV-02'), null);
  assert.equal(previews.accept('CV-01', Buffer.from('not a jpeg')), false);
  assert.equal(previews.accept('CV-01', Buffer.from([0xff, 0xd8, 1, 2, 3, 4, 5, 6, 0xff, 0xd9])), false);
  assert.equal(previews.get('CV-01')?.bytes, jpeg); // bad data cannot replace a good frame
  now += 3001;
  assert.equal(previews.get('CV-01'), null);
});
