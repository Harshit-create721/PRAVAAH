// Keep only the newest, short-lived JPEG for each conveyor. Camera pixels are
// never written to the telemetry database or included in WebSocket snapshots.
export class CameraPreviewStore {
  constructor({ maxAgeMs = 3000, maxBytes = 300_000, now = Date.now } = {}) {
    this.maxAgeMs = maxAgeMs;
    this.maxBytes = maxBytes;
    this.now = now;
    this.frames = new Map();
  }

  accept(conveyor, bytes) {
    if (!Buffer.isBuffer(bytes) || bytes.length < 4 || bytes.length > this.maxBytes
        || bytes[0] !== 0xff || bytes[1] !== 0xd8
        || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return false;
    this.frames.set(conveyor, { bytes, receivedAt: this.now() });
    return true;
  }

  get(conveyor) {
    const frame = this.frames.get(conveyor);
    return frame && this.now() - frame.receivedAt <= this.maxAgeMs ? frame : null;
  }
}
