/** Browser QA for the 45-second film, against an isolated offline gateway. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { demoStateAt, sensorFocusAt } from '../web/demo-mode.js';
function visuallyIdentical(a,b) {
  if(a.equals(b)) return true;
  const rgba=png=>{
    const result=spawnSync('ffmpeg',['-v','error','-i','pipe:0','-f','rawvideo','-pix_fmt','rgba','pipe:1'],
      {input:png,maxBuffer:16*1024*1024});
    if(result.status!==0) throw new Error(result.stderr.toString());
    return result.stdout;
  };
  const x=rgba(a),y=rgba(b);if(x.length!==y.length) return false;
  let changed=0;
  // Chrome can round a few blended text-edge channels differently by one
  // 8-bit level. The light palette produced 48 changed channels in 29 pixels.
  // Reject any larger change or more than 64 changed channels
  // across 8,294,400: this cannot hide movement, a missing label, or a fade.
  for(let i=0;i<x.length;i++) if(x[i]!==y[i]) {
    if(Math.abs(x[i]-y[i])>1 || ++changed>64) return false;
  }
  return true;
}
const base=process.argv[2] ?? 'http://localhost:8811';
const out=resolve(process.argv[3]??resolve(import.meta.dirname,'../demo-output/jury-review'));
await mkdir(out,{recursive:true});
const before=await (await fetch(base+'/api/state')).json();
const browser=await chromium.launch({channel:'chrome',args:['--force-color-profile=srgb','--disable-lcd-text']});
const errors=[];
try {
  for(const layout of ['full','split']) {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/?demo=1&capture=1&layout='+layout,{waitUntil:'networkidle'});
    await page.waitForFunction(()=>window.__pravaahDemo?.ready===true);
    assert.equal(await page.evaluate(()=>window.__pravaahDemo.duration),45);
    assert.equal(await page.evaluate(()=>window.__pravaahDemo.frames),1350);
    const render=async t=>{
      await page.evaluate(s=>window.__pravaahDemo.renderAt(s),t);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    };
    assert.equal(await page.locator('.film-evidence').count(),0,'removed failure chapter must not exist');
    for(const t of [0,1,1.8,2,2.5,3.2,4,4.7,5.5,6.3,7,7.8,8.5,9.3,9.9,10,10.7,11,11.2,11.5,11.6,12,13,16,20,22.6,23,23.7,24,25,26.5,28,29.5,31.45,32,33.4,34.5,35.3,36.5,38,40.7,43,44.9666667]) {
      await render(t);
      await page.screenshot({path:resolve(out,layout+'-'+t+'.png')});
      const hardware=await page.evaluate(()=>window.__pravaahDemo.hardware());
      for(const component of ['demo_camera','demo_camera_mount','demo_backlight','demo_tension','demo_alignment']) {
        assert.ok(hardware.components.includes(component),component+' missing at '+t);
      }
      assert.ok(hardware.movingFaces>0,'moving splice missing');
      assert.equal(await page.locator('.demo-chip').isVisible(),true);
      const anchors=await page.evaluate(()=>window.__pravaahDemo.anchors());
      const visibleNames=await page.locator('.film-tag').evaluateAll(nodes=>nodes.map(n=>n.dataset.part));
      const focus=sensorFocusAt(t);
      assert.equal(await page.locator('.film-reading[data-active="true"]').count(),focus?1:0);
      assert.equal(await page.locator('.sensor-halo').count(),focus?1:0);
      if(focus) {
        assert.equal(await page.locator('.sensor-active').getAttribute('data-part'),focus.key);
        assert.equal(await page.locator('.film-reading[data-active="true"]').getAttribute('data-sensor'),focus.key);
        const halo=await page.locator('.sensor-halo').evaluate(n=>[+n.getAttribute('cx'),+n.getAttribute('cy')]);
        halo.forEach((v,i)=>assert.ok(Math.abs(v-anchors[focus.key].screen[i])<.1,'sensor spotlight detached'));
        const card=await page.locator(`.film-reading[data-sensor="${focus.key}"] strong`).textContent();
        assert.ok((await page.locator('.sensor-active strong').textContent()).includes(card),'label/card values disagree');
        if(focus.planned)assert.match(await page.locator('.sensor-active em').textContent(),/simulated reading/);
      }
      if(t<10) {
        assert.equal(await page.locator('.film-reading:visible').count(),6);
        const state=demoStateAt(t);
        assert.equal(await page.locator('[data-sensor="tension"] strong').textContent(),state.planned.takeup_force_n.toFixed(1));
        assert.equal(await page.locator('[data-sensor="alignment"] strong').textContent(),'CENTRED');
        assert.match(await page.locator('[data-sensor="alignment"] .reading-foot').textContent(),/L\/R: 0 \/ 0/);
        for(const key of ['tension','alignment'])assert.equal(await page.locator(`[data-sensor="${key}"] .reading-head small`).textContent(),'SIMULATED');
      } else {
        assert.equal(await page.locator('[data-sensor="tension"]').isVisible(),false);
        assert.equal(await page.locator('[data-sensor="alignment"]').isVisible(),false);
      }
      for(const name of visibleNames) assert.equal(anchors[name].hit,anchors[name].expected,
        layout+'/'+t+': '+name+' callout is occluded or points into empty space');
      const boxes=await page.locator('.film-heading,.film-optics,.film-action,.film-reading,.film-tag,.film-fusion,.phone-notification,.notification-response,.phone-caption,.gateway-caption,.monitor-screen,.monitor-alarm-content,.monitor-caption,.monitor-channels .chan-row').evaluateAll(nodes=>nodes
        .filter(n=>getComputedStyle(n).visibility!=='hidden' && +getComputedStyle(n).opacity>0)
        .map(n=>{
          const r=n.getBoundingClientRect();return {cls:n.className,x:r.x,y:r.y,right:r.right,bottom:r.bottom,scroll:n.scrollHeight,height:n.clientHeight};
        }));
      for(const r of boxes) {
        assert.ok(r.x>=0 && r.y>=0 && r.right<=1921 && r.bottom<=1081,'offscreen '+layout+'/'+t+': '+JSON.stringify(r));
        assert.ok(r.scroll<=r.height+2,'overflow '+layout+'/'+t+': '+JSON.stringify(r));
      }
      const collisions=await page.evaluate(()=>{
        const labels=[...document.querySelectorAll('.film-tag')];
        const others=[...document.querySelectorAll('.film-optics,.film-action,.film-fusion,.film-cutaway,.film-reading')]
          .filter(n=>getComputedStyle(n).visibility!=='hidden' && +getComputedStyle(n).opacity>0);
        const overlaps=(a,b)=>a.left<b.right-2&&a.right>b.left+2&&a.top<b.bottom-2&&a.bottom>b.top+2;
        return labels.flatMap((label,i)=>[...labels.slice(i+1),...others]
          .filter(other=>overlaps(label.getBoundingClientRect(),other.getBoundingClientRect()))
          .map(other=>label.dataset.part+' overlaps '+(other.dataset.part??other.className)));
      });
      assert.deepEqual(collisions,[],layout+'/'+t+' crowded callouts');
      if(t===26.5) assert.equal(await page.locator('[data-sensor="camera"] .reading-head small').textContent(),'HELD');
      if(t===28) assert.equal(await page.locator('[data-sensor="camera"] .reading-head small').textContent(),'ABOVE LIMIT');
      if(t>=23 && t<41) {
        assert.equal(await page.locator('.film-dashboard').isVisible(),true);
        const state=demoStateAt(t);
        for(const [key,tolerance] of [['vibration_rms',.00051],['temperature',.051],['belt_speed',.0051]]) {
          const value=parseFloat(await page.locator(`.monitor-channels [data-channel="${key}"] .chan-value`).textContent());
          assert.ok(Math.abs(value-state[key])<=tolerance,'dashboard value disagrees with machine: '+key+'/'+t);
        }
        assert.equal(await page.locator('#alarmList [data-ack="9003"]').count(),t>=27?1:0,'vision alarm gate');
        if(t<34.5) assert.equal(await page.locator('.monitor-alarm').isVisible(),false);
        if(t>=35.3) {
          assert.equal(await page.locator('.monitor-alarm').isVisible(),true);
          assert.match(await page.locator('.monitor-alarm .alarm-msg').textContent(),/URGENT INSPECTION:.*joint J01/);
          assert.match(await page.locator('.monitor-alarm .alarm-meta').first().textContent(),/0\.0500.*0\.0200/);
          assert.equal(await page.locator('.monitor-alarm [data-ack],.monitor-alarm [data-close],.film-dashboard [id]').count(),0);
        }
      } else assert.equal(await page.locator('.film-dashboard').isVisible(),false);
      if(t===29.5) {
        assert.equal(await page.locator('.phone-notification').isVisible(),false);
      }
      if(t===38) {
        assert.equal(await page.locator('.phone-notification').isVisible(),true);
        assert.equal(await page.locator('.notification-message').textContent(),'CV-01 · Inspect J01');
        assert.match(await page.locator('.notification-metric').textContent(),/0\.0500 W²\nLimit 0\.0200 W²/);
        assert.match(await page.locator('.notification-response').textContent(),/^Awaiting/);
        const gap=await page.evaluate(()=>document.querySelector('.notification-response').getBoundingClientRect().top-
          document.querySelector('.phone-notification').getBoundingClientRect().bottom);
        assert.ok(gap>=10,'notification crowds acknowledgement at '+t);
        assert.match(await page.locator('.phone-device').evaluate(n=>getComputedStyle(n).transform),/^matrix3d/);
        const source=await page.locator('.alert-source').evaluate(n=>[parseFloat(n.style.left),parseFloat(n.style.top)]);
        source.forEach((v,i)=>assert.ok(Math.abs(v-anchors.camera.screen[i])<.1,'alert detached from station'));
      }
      if(t<31 || t>=41) assert.equal(await page.locator('.phone-notification').isVisible(),false);
    }
    // Review the whole moving handoff, not just the final reading hold. Device
    // perspective and the old chart/alarm crossfade caused actual overlaps.
    for(let frame=930;frame<1230;frame+=6) {
      await render(frame/30);
      const conflicts=await page.evaluate(()=>{
        const visible=n=>{
          for(let p=n;p;p=p.parentElement) {
            const s=getComputedStyle(p);
            if(s.visibility==='hidden'||s.display==='none'||+s.opacity<=.001)return false;
          }
          return true;
        };
        const nodes=[...document.querySelectorAll('.gateway-front,.monitor-front,.phone-front,.gateway-caption,.monitor-caption,.phone-caption')].filter(visible);
        const problems=[];
        for(let i=0;i<nodes.length;i++) for(const b of nodes.slice(i+1)) {
          const a=nodes[i],ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();
          if(ar.left<br.right+12&&ar.right>br.left-12&&ar.top<br.bottom+12&&ar.bottom>br.top-12)
            problems.push(a.className+' crowds '+b.className);
        }
        if(visible(document.querySelector('.monitor-history'))&&visible(document.querySelector('.monitor-alarm')))
          problems.push('history and alert text overlap');
        return problems;
      });
      assert.deepEqual(conflicts,[],layout+'/'+frame+' crowded delivery composition');
    }
    await render(33.4);const angled=await page.locator('.phone-device').evaluate(n=>getComputedStyle(n).transform);
    await render(38);assert.notEqual(await page.locator('.phone-device').evaluate(n=>getComputedStyle(n).transform),angled,
      'phone must rotate in 3D before settling for reading');
    // The same rendered scene must survive both a forward and backward seek.
    for(const t of [1.8,3.2,4.7,6.3,7.8,9.3,11.2,13,23,25,31.45,34.5,38]) {
      await render(t);const first=await page.screenshot();
      await render(2);await render(43);await render(t);const second=await page.screenshot();
      const same=visuallyIdentical(first,second);
      if(!same) {
        await writeFile(resolve(out,layout+'-seek-'+t+'-a.png'),first);
        await writeFile(resolve(out,layout+'-seek-'+t+'-b.png'),second);
      }
      assert.ok(same,layout+' frame '+t+' differs after seeking');
    }
    await page.close();
    console.log(layout+': 45 seconds, visible callout targets, clear labels, matched dissolves and deterministic seeking passed');
  }
  const normal=await browser.newPage();
  await normal.goto(base,{waitUntil:'networkidle'});
  assert.equal(await normal.locator('#demoOverlay').count(),0);
  assert.equal(await normal.locator('body.demo-mode').count(),0);
  const after=await (await fetch(base+'/api/state')).json();
  assert.deepEqual(after.conveyors.map(c=>c.counters),before.conveyors.map(c=>c.counters));
  assert.deepEqual(after.conveyors.map(c=>c.stored),before.conveyors.map(c=>c.stored));
  assert.deepEqual(errors,[]);
  console.log('Normal dashboard isolated; no gateway samples or passes written; no browser errors.');
} finally {await browser.close();}
