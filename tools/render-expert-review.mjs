/** Real dashboard capture + supplied portrait review. No simulated readings.
 * node tools/render-expert-review.mjs --url http://127.0.0.1:8813 --recorded
 * --preview creates stills only. Omit --recorded for an actual live gateway.
 * A recorded gateway must use tools/replay-recording.js at 1x on separate ports.
 */
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (key, fallback) => args.includes(`--${key}`) ? args[args.indexOf(`--${key}`) + 1] : fallback;
const base = flag('url', 'http://127.0.0.1:8811');
const source = resolve(root, flag('source', 'docs/WhatsApp Video 2026-09-25 at 00.36.23.mp4'));
const out = resolve(root, flag('out', 'demo-output/expert-review-2026-09-29'));
const recorded = args.includes('--recorded');
const preview = args.includes('--preview');
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', source]));
const duration = Number(probe.format.duration);
const W = 1280, H = 936;
await mkdir(out, { recursive: true });
const run = (cmd, argv) => new Promise((resolve, reject) => {
  const child = spawn(cmd, argv, { stdio: ['ignore', 'ignore', 'inherit'] });
  child.once('error', reject);
  child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${cmd}: ${code}`)));
});
const snapshot = async () => {
  const response = await fetch(`${base}/api/state`);
  if (!response.ok) throw new Error('Gateway unavailable');
  return response.json();
};
const initial = await snapshot();
const cv = initial.conveyors[0];
if (recorded !== Boolean(cv.playback)) throw new Error('Capture label does not match gateway playback state');
if (recorded && cv.playback.rate !== 1) throw new Error('Recorded telemetry must run at original speed');
if (Object.values(cv.channels).filter(c => c.state === 'live').length < 3) throw new Error('Need at least three fresh sensor channels');

const browser = await chromium.launch({ channel: 'chrome', args: ['--force-color-profile=srgb', '--hide-scrollbars'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
try {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#summaryChannels')?.textContent.match(/^[1-9]/));
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const stage = document.createElement('div'); stage.id = 'reviewStage';
    for (const ids of [['machine', 'trends'], ['channels', 'alarms']]) {
      const col = document.createElement('div'); col.className = 'review-column';
      ids.forEach(id => col.append(document.getElementById(id))); stage.append(col);
    }
    document.querySelector('.workspace').append(stage);
  });
  await page.locator('#trendChannel').selectOption('vibration_rms');
  await page.locator('#trendWindow').selectOption('5');
  await page.addStyleTag({ path: resolve(root, 'tools/expert-review-layout.css') });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(out, 'dashboard-preview.png') });

  // Header/background is a separate editorial layer, outside the dashboard.
  const titlePage = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await titlePage.goto(base, { waitUntil: 'domcontentloaded' });
  await titlePage.setContent(`<!doctype html><html><head><link rel="stylesheet" href="${base}/fonts/fonts.css"><style>
    *{box-sizing:border-box}body{margin:0;background:#09121a;color:#e7eef1;font-family:'IBM Plex Sans',sans-serif}
    .brand{position:absolute;left:36px;top:25px;font-size:24px;font-weight:700;letter-spacing:2px}
    .brand span{font-size:12px;letter-spacing:2px;font-weight:500;color:#87a4b4;margin-left:22px}
    .label{position:absolute;top:66px;color:#94b7c7;font-size:13px;letter-spacing:1.5px}
    .left{left:36px}.right{left:604px}.line{position:absolute;left:36px;right:36px;top:100px;height:1px;background:#2a414c}
    .footer{position:absolute;bottom:9px;left:604px;font-size:13px;color:#93a9b5}
    .leftfooter{position:absolute;left:36px;bottom:9px;font-size:13px;color:#93a9b5}
    .accent{position:absolute;left:581px;top:112px;bottom:32px;width:2px;background:#315a62}</style></head><body>
    <div class="brand">PRAVAAH<span>CONVEYOR INTELLIGENCE</span></div>
    <div class="label left">INDUSTRY SPECIALIST REVIEW</div><div class="label right">WORKING DASHBOARD</div><div class="line"></div><div class="accent"></div>
    <div class="leftfooter">Industry feedback</div><div class="footer">${recorded ? 'Real pilot measurements · recorded playback at original speed' : 'Real pilot measurements · live dashboard capture'}</div></body></html>`);
  await titlePage.evaluate(() => document.fonts.ready);
  await titlePage.screenshot({ path: resolve(out, 'layout.png') });
  await titlePage.close();
  // Fixed geometry: portrait 526×936, dashboard 1280×936, both at y=112.
  const filter = '[0:v]scale=526:936:flags=lanczos,setsar=1[person];[2:v][person]overlay=36:112[base];[base][1:v]overlay=604:112,format=yuv420p[out]';
  await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '4', '-i', source,
    '-i', resolve(out, 'dashboard-preview.png'), '-i', resolve(out, 'layout.png'),
    '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', resolve(out, 'composition-preview.png')]);
  if (preview) {
    console.log(`Preview: ${out}/composition-preview.png`);
  } else {
    await page.bringToFront();
    if (recorded) {
      // Avoid a recording boundary: the real replay deliberately marks nodes
      // offline between segments. Do not hide that state or splice a gap out.
      const segments = JSON.parse(await readFile(resolve(root,
        'BeltData/2026-09-06T17-29-57.647Z-a70e3e55-cleaned-v1/segments.json'), 'utf8'));
      for (let attempt = 0; attempt < 90; attempt++) {
        const s = await snapshot(), playback = s.conveyors[0].playback;
        const segment = segments.find(x => playback?.recorded_at_ms >= x.start_ms && playback.recorded_at_ms <= x.end_ms);
        if (segment && segment.end_ms - playback.recorded_at_ms > (duration + 5) * 1000) break;
        if (attempt === 0) console.log('Waiting for a continuous recorded interval...');
        if (attempt === 89) throw new Error('No sufficiently long recorded interval');
        await page.waitForTimeout(1000);
      }
    }
    await page.waitForFunction(() => document.querySelector('#motionReadout')?.dataset.state === 'moving', null, { timeout: 15000 });
    console.log(`Recording ${duration}s of the working dashboard...`);
    const frames = resolve(out, 'dashboard-frames'); await mkdir(frames, { recursive: true });
    const cdp = await page.context().newCDPSession(page);
    const captured = [], pending = [], samples = [];
    let accepting = true;
    cdp.on('Page.screencastFrame', ev => {
      cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
      if (!accepting) return;
      const file = `frame-${String(captured.length).padStart(5, '0')}.jpg`;
      captured.push({ file, timestamp: ev.metadata.timestamp });
      pending.push(writeFile(resolve(frames, file), Buffer.from(ev.data, 'base64')));
    });
    const sample = setInterval(async () => { try {
      const state = await snapshot();
      state.capture = await page.evaluate(() => ({ motion: document.querySelector('#motionReadout').dataset.state,
        phase: document.querySelector('#schematic').dataset.motionPhase }));
      samples.push(state);
    } catch (e) { errors.push(e.message); } }, 1000);
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
    const started = performance.now();
    while (performance.now() - started < (duration + .3) * 1000) await page.waitForTimeout(200);
    accepting = false; clearInterval(sample);
    await cdp.send('Page.stopScreencast'); await Promise.all(pending);
    if (captured.length < duration * 12) throw new Error(`Only ${captured.length} frames captured`);
    const t0 = captured[0].timestamp;
    const usable = captured.filter(f => f.timestamp - t0 < duration);
    let concat = 'ffconcat version 1.0\n';
    usable.forEach((f, i) => {
      const next = usable[i + 1]?.timestamp ?? t0 + duration;
      concat += `file 'dashboard-frames/${f.file}'\nduration ${Math.max(.001, next - f.timestamp).toFixed(6)}\n`;
    });
    concat += `file 'dashboard-frames/${usable.at(-1).file}'\n`;
    await writeFile(resolve(out, 'dashboard.ffconcat'), concat);
    await writeFile(resolve(out, 'capture-provenance.json'), JSON.stringify({ source, duration, capturedAt: new Date().toISOString(), gateway: base,
      data: recorded ? 'Unmodified recorded pilot measurements at 1x' : 'Live gateway measurements', viewport: { width: W, height: H },
      frames: usable.length, pageErrors: errors, snapshots: samples }, null, 2));
    if (errors.length) throw new Error(errors.join('\n'));
    if (samples.some(s => Object.values(s.conveyors[0].channels).filter(c => c.state === 'live').length < 3))
      throw new Error('Sensor feed dropped during capture');
    if (new Set(samples.map(s => s.capture.phase)).size < 5) throw new Error('Conveyor animation did not advance');
    await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', resolve(out, 'dashboard.ffconcat'),
      '-t', String(duration), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', resolve(out, 'dashboard-capture.mp4')]);
    await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', source, '-i', resolve(out, 'dashboard-capture.mp4'),
      '-loop', '1', '-i', resolve(out, 'layout.png'), '-filter_complex', filter,
      '-map', '[out]', '-map', '0:a:0', '-t', String(duration), '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
      '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', resolve(out, 'PRAVAAH-industry-review-dashboard.mp4')]);
    console.log(`Finished: ${out}/PRAVAAH-industry-review-dashboard.mp4 (${usable.length} browser frames)`);
  }
} finally { await browser.close(); }
