import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_SCRIPT, demoStateAt, demoVisionAt, captionAt, loopsUpTo } from '../web/demo-mode.js';
import { gauge } from '../server/rules.js';
import config from '../server/config.js';
import { inspectionHardware, highlightHardware, movingSplice, inspectionCutaway } from '../web/demo-hardware.js';
import { presentationCamera, inspectionMix } from '../web/demo-presentation.js';
import '../web/scene3d.js';

test('the demo opens inside every configured limit and closes outside them', () => {
  const start = demoStateAt(0);
  assert.equal(start.mlStatus, 'NORMAL');
  assert.equal(start.vibrationLevel, null);
  assert.equal(start.thermalLevel, null);
  assert.ok(start.vibration_rms < DEMO_SCRIPT.ruleLimits.vibrationRmsG);

  const end = demoStateAt(45);
  assert.equal(end.mlStatus, 'CRITICAL');
  assert.equal(end.vibrationLevel, 'urgent_inspection');
  assert.ok(end.vibration_rms > DEMO_SCRIPT.ruleLimits.vibrationRmsG);
  assert.ok(end.temperature_delta > DEMO_SCRIPT.ruleLimits.tempRiseC);
});

test('ML status changes only at the real thresholds in models/thresholds.json', () => {
  const { watch, warning, critical } = DEMO_SCRIPT.mlThresholds;
  assert.deepEqual([watch, warning, critical], [33.9, 62.2, 93.7]);
  for (let t = 0; t <= DEMO_SCRIPT.duration; t += 0.1) {
    const s = demoStateAt(t);
    const expected = s.anomaly_score >= critical ? 'CRITICAL'
      : s.anomaly_score >= warning ? 'WARNING'
        : s.anomaly_score >= watch ? 'WATCH' : 'NORMAL';
    assert.equal(s.mlStatus, expected, `at t=${t.toFixed(1)}`);
  }
});

test('the fault develops monotonically - no value jumps backwards mid-story', () => {
  let prevVib = -Infinity, prevTemp = -Infinity, prevRpm = Infinity, prevScore = -Infinity;
  for (let t = 23; t <= 29; t += 0.1) {
    const s = demoStateAt(t);
    assert.ok(s.vibration_rms >= prevVib - 1e-9, `vibration dipped at ${t.toFixed(1)}`);
    assert.ok(s.temperature >= prevTemp - 1e-9, `temperature dipped at ${t.toFixed(1)}`);
    assert.ok(s.hall_rpm <= prevRpm + 1e-9, `rpm rose at ${t.toFixed(1)}`);
    assert.ok(s.anomaly_score >= prevScore - 1e-9, `score dipped at ${t.toFixed(1)}`);
    ({ vibration_rms: prevVib, temperature: prevTemp, hall_rpm: prevRpm, anomaly_score: prevScore } = s);
  }
});

test('belt speed is derived from rpm, never stated independently', () => {
  for (const t of [0, 15, 24, 30, 44]) {
    const s = demoStateAt(t);
    assert.ok(Math.abs(s.belt_speed - (s.hall_rpm / 60) * 1.2) < 1e-9,
      `belt_speed and hall_rpm disagree at t=${t}`);
  }
});

test('belt position is a pure function of time, so any frame can be re-rendered alone', () => {
  // loopsUpTo() must not depend on call order - this is what makes the
  // recorder deterministic after advanceMotion()'s accumulator was dropped.
  const direct = loopsUpTo(42);
  loopsUpTo(7); loopsUpTo(44); loopsUpTo(0);
  assert.equal(loopsUpTo(42), direct);

  // Monotonic, and never runs backwards while the belt is moving.
  let prev = -Infinity;
  for (let t = 0; t <= DEMO_SCRIPT.duration; t += 0.25) {
    const loops = loopsUpTo(t);
    assert.ok(loops >= prev, `belt travel went backwards at ${t}`);
    prev = loops;
  }

  // Against a hand-computed integral: 23 s at a constant 20.7 rpm.
  assert.ok(Math.abs(loopsUpTo(23) - (23 * 20.7) / 60) < 1e-9);
  // The slowing belt must cover less ground than it would at baseline.
  assert.ok(loopsUpTo(38) < (38 * 20.7) / 60);
});

test('the script never claims a capability the system does not have', () => {
  // Guards the wording in ML/SIH-2026/AGENTS.md section 2. If someone adds a
  // caption promising RUL or a named fault mode, this fails.
  const text = (JSON.stringify(DEMO_SCRIPT) + DEMO_SCRIPT.scenes.map(s =>
    JSON.stringify(captionAt((s.t0 + s.t1) / 2, demoStateAt((s.t0 + s.t1) / 2)))).join(' ')).toLowerCase();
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
  assert.equal(duration, 45, 'jury film fits the 45-second narration slot');
  assert.equal(duration * DEMO_SCRIPT.fps, 1350);
  assert.ok(!scenes.some(s=>s.id==='evidence'),'the real-failure chapter was removed');
  assert.deepEqual(scenes.find(s=>s.id==='detection'),{id:'detection',t0:23,t1:31});
  assert.deepEqual(scenes.find(s=>s.id==='alert'),{id:'alert',t0:31,t1:41});
});

test('demo rule severity agrees with the real gateway, independently of ML status', () => {
  for(let t=0;t<=DEMO_SCRIPT.duration;t+=0.5) {
    const s=demoStateAt(t);
    for(const [value,limit,level] of [
      [s.vibration_rms,config.conveyors[0].thresholds.vibrationRmsG,s.vibrationLevel],
      [s.temperature_delta,config.conveyors[0].thresholds.tempRiseC,s.thermalLevel],
    ]) {
      const actual=gauge({value,limit});
      assert.equal(level,actual.ratio>=1 ? actual.level : null);
    }
  }
});

test('the vision readout counts the displayed pixels with the deployed threshold and units', () => {
  for(const t of [20,32]) {
    const v=demoVisionAt(t);
    let count=0;
    for(let y=0;y<v.frameHeight;y++) for(let x=0;x<v.frameWidth;x++) {
      const i=y*v.frameWidth+x, k=i*4;
      const expected=Number(y>=v.bandTop && y<v.bandBottom &&
        Math.max(v.rgb[k],v.rgb[k+1],v.rgb[k+2])>240);
      assert.equal(v.mask[i],expected);
      count+=expected;
    }
    assert.equal(count,v.litPixels);
    assert.equal(v.area,count/(v.bandBottom-v.bandTop)**2);
    assert.equal(v.limit,config.conveyors[0].thresholds.seamOpenAreaLimit);
    const actual=gauge({value:v.area,limit:v.limit});
    assert.equal(v.level,actual.ratio>=1 ? actual.level : null);
  }
  assert.equal(demoVisionAt(20).level,null);
  assert.equal(demoVisionAt(32).level,'urgent_inspection');
});

test('vision example cannot report a valid opening alarm without the acquisition gates', () => {
  for(const operatingState of ['stopped','transient','unknown']) {
    const v=demoVisionAt(32,{operatingState});
    assert.equal(v.accepted,false);
    assert.equal(v.level,null);
  }
  for(const opts of [{bandConfigured:false},{passIdentified:false}]) {
    assert.equal(demoVisionAt(32,opts).accepted,false);
    assert.equal(demoVisionAt(32,opts).level,null);
  }
  assert.equal(demoVisionAt(38).accepted,true, 'the alert remains available through both-screen delivery');
  assert.equal(demoVisionAt(42).accepted,false, 'closing hero is not an alarm input');
  assert.equal(demoVisionAt(26).accepted,false, 'the camera comparison pauses while speed changes');
  assert.equal(demoVisionAt(27).accepted,true);
});

test('vision frames are repeatable out of order and do not change the ML model inputs', () => {
  const v=demoVisionAt(32);
  demoVisionAt(20);demoVisionAt(38);
  assert.deepEqual(demoVisionAt(32),v);
  assert.equal(demoStateAt(32).anomaly_score,demoStateAt(38).anomaly_score);
  assert.ok(!Object.hasOwn(demoStateAt(32),'seam_open_area'));
  assert.ok(loopsUpTo(44)>loopsUpTo(32),'belt keeps moving through the closing scene');
});

test('the camera sees the return strand with the light on its opposite side', () => {
  const M={x0:-215,x1:215,cy:0,r:25,width:80,hw:40,face:94,rail:56,railY:-41,trough:.42,flat:.34,taper:82};
  const { faces,anchors }=inspectionHardware(globalThis.Scene3D,M);
  assert.ok(anchors.camera[1]<M.cy-M.r);
  assert.ok(anchors.light[1]>M.cy-M.r);
  assert.equal(anchors.camera[0],anchors.light[0]);
  for(const t of [0,13,20,32,44]) {
    const splice=movingSplice(globalThis.Scene3D,M,loopsUpTo(t),demoVisionAt(t));
    for(const face of [...faces,...splice]) for(const point of face.pts) {
      assert.ok(point.every(Number.isFinite));
    }
  }
  assert.ok(faces.filter(inspectionCutaway).some(f=>f.comp==='demo_camera'));
  assert.ok(!faces.filter(inspectionCutaway).some(f=>f.comp==='demo_vibration'));
});

test('camera moves remain continuous at every edit and deterministic on seeking', () => {
  const home={yaw:-.66,pitch:.36,dist:1420,focal:1420,cx:389,cy:194,tx:0,ty:0,tz:0};
  for(const t of [4,10,13,16,19,21.8,24.5,31,33.9,40.3,41,43]) {
    const before=presentationCamera(t-1e-6,home), after=presentationCamera(t+1e-6,home);
    for(const key of Object.keys(home)) assert.ok(Math.abs(after[key]-before[key])<.01,key+' jumped at '+t);
  }
  const first=presentationCamera(13,home);
  presentationCamera(43,home);presentationCamera(2,home);
  assert.deepEqual(presentationCamera(13,home),first);
});

test('inspection context dissolves across multiple frames, with no hard removal at 11.2', () => {
  assert.equal(inspectionMix(10.7),0);
  assert.equal(inspectionMix(11.6),1);
  assert.equal(inspectionMix(22.6),1);
  assert.equal(inspectionMix(23.7),0);
  let prior=inspectionMix(10.7);
  for(let t=10.7;t<=11.6;t+=1/30) {
    const next=inspectionMix(t);assert.ok(next>=prior);assert.ok(next-prior<.06);prior=next;
  }
  assert.ok(inspectionMix(11.2)>0 && inspectionMix(11.2)<1);
});

test('studio lighting is opt-in and keeps material highlights restrained', () => {
  const S=globalThis.Scene3D,n=S.norm([-.2,.7,-.7]);
  const before=S.shade('#8a8a8a',n);
  const metal=S.shade('#8a8a8a',n,{studio:true,material:'steel'});
  const rubber=S.shade('#8a8a8a',n,{studio:true,material:'rubber'});
  assert.notEqual(metal,rubber);
  assert.equal(S.shade('#8a8a8a',n),before);
  for(const value of [metal,rubber]) assert.match(value,/^#[0-9a-f]{6}$/);
});

test('sensor spotlight changes only the selected hardware and restores on seek', () => {
  const M={x0:-215,x1:215,cy:0,r:25,width:80,hw:40,face:94,rail:56,railY:-41,trough:.42,flat:.34,taper:82};
  const {faces}=inspectionHardware(globalThis.Scene3D,M),original=structuredClone(faces);
  for(const part of ['demo_vibration','demo_thermal','demo_speed','demo_camera','demo_tension','demo_alignment']) {
    const lit=highlightHardware(faces,part);
    assert.ok(lit.some((f,i)=>f.color!==faces[i].color));
    lit.forEach((f,i)=>{if(f.comp!==part)assert.equal(f,faces[i]);});
  }
  assert.deepEqual(faces,original,'spotlighting must not mutate base materials');
  assert.equal(highlightHardware(faces,null),faces);
});
