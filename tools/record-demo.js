/**
 * Render the PRAVAAH demonstration to an MP4.
 *
 * This is a deterministic renderer, not a screen recording. It drives the
 * real dashboard in a headless Chrome at exactly 1920x1080, asks the demo
 * controller for one frame at a time (`__pravaahDemo.renderFrame(n)`), and
 * writes a PNG per frame. Nothing is timed against the wall clock, so the
 * output is identical on every run and no frame is ever dropped.
 *
 * The gateway must be running (`npm start`) - the demo reads the real
 * component roster from /api/state.
 *
 *   node tools/record-demo.js                  # 1920x1080 cut
 *   node tools/record-demo.js --layout split   # half-width-safe cut
 *   node tools/record-demo.js --both           # both, one browser launch
 *   node tools/record-demo.js --fps 30 --keep-frames
 *   node tools/record-demo.js --both --out demo-output/vision
 */

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, readdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WIDTH = 1920;
const HEIGHT = 1080;

const argv = process.argv.slice(2);
/** `--flag value`, or true when the next token is another flag or absent. */
function flag(name, fallback = null) {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = argv[i + 1];
  return next === undefined || next.startsWith('--') ? true : next;
}

const BASE = String(flag('url', 'http://localhost:8811'));
const FPS = Number(flag('fps', 30));
const OUT = resolve(ROOT, String(flag('out', 'demo-output')));
const KEEP = argv.includes('--keep-frames');
const LAYOUTS = argv.includes('--both') ? ['full', 'split']
  : [String(flag('layout', 'full'))];

if (!Number.isFinite(FPS) || FPS <= 0 || flag('fps') === true) {
  console.error('--fps must be a positive number');
  process.exit(1);
}
if (flag('url') === true || flag('out') === true || LAYOUTS.some(x => !['full','split'].includes(x))) {
  console.error('--url and --out need values; --layout must be full or split');
  process.exit(1);
}

/** Run a command, inheriting stdio, and resolve on a clean exit. */
const run = (cmd, args) => new Promise((ok, fail) => {
  const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
  child.on('error', fail);
  child.on('close', (code) => (code === 0 ? ok() : fail(new Error(`${cmd} exited ${code}`))));
});

async function gatewayUp() {
  try {
    const res = await fetch(`${BASE}/api/state`, { signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch { return false; }
}

async function capture(browser, layout) {
  const frameDir = await mkdtemp(resolve(OUT, `.frames-${layout}-`));

  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    // A jury laptop will not have reduced motion on; neither should the render.
    reducedMotion: 'no-preference',
  });
  let pageError = null;
  page.on('pageerror', (err) => { pageError = err; });

  const url = `${BASE}/?demo=1&capture=1&layout=${layout}`;
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__pravaahDemo?.ready === true, { timeout: 30000 });

  const duration = await page.evaluate(() => window.__pravaahDemo.duration);
  const total = Math.round(duration * FPS);
  console.log(`[${layout}] ${total} frames at ${WIDTH}x${HEIGHT}`);

  for (let n = 0; n < total; n++) {
    await page.evaluate((seconds) => window.__pravaahDemo.renderAt(seconds), n / FPS);
    // Let the browser settle the paint before the screenshot is taken.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({
      path: resolve(frameDir, `f${String(n).padStart(5, '0')}.png`),
      animations: 'disabled',
    });
    if (pageError) throw pageError;
    if (n % 60 === 0 || n === total - 1) {
      process.stdout.write(`\r  frame ${n + 1}/${total}`);
    }
  }
  process.stdout.write('\n');
  await page.close();

  const written = (await readdir(frameDir)).filter((f) => f.endsWith('.png')).length;
  if (written !== total) throw new Error(`expected ${total} frames, wrote ${written}`);
  return { frameDir, total };
}

async function encode(frameDir, layout) {
  const file = resolve(OUT, layout === 'split'
    ? 'pravaah-3d-demo-split.mp4' : 'pravaah-3d-demo.mp4');
  const staging = resolve(frameDir, 'encoded.mp4');
  await run('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-framerate', String(FPS),
    '-i', resolve(frameDir, 'f%05d.png'),
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', '18',
    // yuv420p + even dimensions: required by QuickTime, PowerPoint and Keynote.
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-r', String(FPS),
    staging,
  ]);
  // Only replace the deliverable after a complete, successful encode.
  await rename(staging, file);
  return file;
}

async function main() {
  if (!existsSync(OUT)) await mkdir(OUT, { recursive: true });

  if (!(await gatewayUp())) {
    console.error(`No gateway at ${BASE}. Start it first:\n\n  npm start\n`);
    process.exit(1);
  }

  // Use the installed Google Chrome rather than downloading a browser.
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--force-color-profile=srgb', '--disable-lcd-text', '--hide-scrollbars'],
  });

  try {
    for (const layout of LAYOUTS) {
      const { frameDir, total } = await capture(browser, layout);
      const file = await encode(frameDir, layout);
      if (!KEEP) await rm(frameDir, { recursive: true, force: true });
      console.log(`[${layout}] ${total} frames -> ${file}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
