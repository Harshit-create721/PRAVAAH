/** Shot-based film renderer. Uses the existing deterministic WebGL scene.
 * --out DIR --url URL [--shot vision,measurement] [--fps 30] [--scale 1]
 * --assemble-only reassembles matching completed shots without rendering.
 * --fps 12 --scale 0.5 makes a fast 960x540 rough cut. Use a separate --out.
 * Each shot retains PNG source frames, its clip and a source-hash manifest.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DEMO_SCRIPT } from '../web/demo-mode.js';

const args=process.argv.slice(2);
function flag(name,fallback) {
  const i=args.indexOf('--'+name);
  if(i<0) return fallback;
  if(!args[i+1] || args[i+1].startsWith('--')) throw new Error('--'+name+' requires a value');
  return args[i+1];
}
const base=flag('url','http://localhost:8811');
const out=resolve(flag('out','demo-output/film'));
const fps=Number(flag('fps','30')), scale=Number(flag('scale','1'));
if(!Number.isInteger(fps)||fps<1||fps>60||![.5,1,1.5,2].includes(scale)) throw new Error('Use integer fps 1–60; scale 0.5, 1, 1.5 or 2');
const selected=flag('shot','').split(',').filter(Boolean);
const shots=DEMO_SCRIPT.scenes;
for(const id of selected) if(!shots.some(s=>s.id===id)) throw new Error('Unknown shot '+id);
const sources=['web/app.js','web/scene3d.js','web/webgl3d.js','web/belt-motion.js','web/demo-mode.js',
  'web/demo-mode.css','web/demo-presentation.js','web/demo-hardware.js','web/demo-compositor.js','web/demo-alert.js','web/demo-dashboard.js','web/style.css'];
const hash=createHash('sha256');
for(const name of sources) hash.update(name).update(await readFile(name));
const sourceHash=hash.digest('hex');
const signature={sourceHash,fps,width:1920*scale,height:1080*scale};
const directory=s=>resolve(out,'shots',String(shots.indexOf(s)+1).padStart(2,'0')+'-'+s.id);
const run=(command,argv)=>new Promise((ok,fail)=>{
  const child=spawn(command,argv,{stdio:['ignore','ignore','inherit']});
  child.on('error',fail);child.on('close',code=>code===0?ok():fail(new Error(command+' exited '+code)));
});
await mkdir(out,{recursive:true});

if(!args.includes('--assemble-only')) {
  const browser=await chromium.launch({channel:'chrome',args:['--force-color-profile=srgb','--disable-lcd-text','--hide-scrollbars']});
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:scale});
    let pageError=null;page.on('pageerror',error=>pageError=error);
    await page.goto(base+'/?demo=1&capture=1',{waitUntil:'networkidle'});
    await page.waitForFunction(()=>window.__pravaahDemo?.ready===true);
    for(const shot of shots.filter(s=>!selected.length||selected.includes(s.id))) {
      const dir=directory(shot);await mkdir(dir,{recursive:true});
      const frames=await mkdtemp(resolve(dir,'frames-'));
      const total=Math.round((shot.t1-shot.t0)*fps);
      console.log('['+shot.id+'] '+total+' frames at '+signature.width+'x'+signature.height);
      for(let n=0;n<total;n++) {
        await page.evaluate(t=>window.__pravaahDemo.renderAt(t),shot.t0+n/fps);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        await page.screenshot({path:resolve(frames,'f'+String(n).padStart(5,'0')+'.png'),animations:'disabled'});
        if(pageError) throw pageError;
        if(n%60===0 || n===total-1) process.stdout.write('\r  '+(n+1)+'/'+total);
      }
      process.stdout.write('\n');
      const staging=resolve(frames,'encoded.mp4');
      await run('ffmpeg',['-y','-v','error','-framerate',String(fps),'-i',resolve(frames,'f%05d.png'),
        '-c:v','libx264','-preset','slow','-crf','17','-pix_fmt','yuv420p','-r',String(fps),
        '-video_track_timescale','90000','-movflags','+faststart',staging]);
      await rename(staging,resolve(dir,'shot.mp4'));
      await writeFile(resolve(dir,'manifest.json'),JSON.stringify({...signature,shot,frames,total},null,2)+'\n');
      console.log('['+shot.id+'] complete');
    }
  } finally {await browser.close();}
}

// Refuse to silently mix frames from two source revisions or resolutions.
const manifests=[];
for(const shot of shots) {
  let manifest;
  try {manifest=JSON.parse(await readFile(resolve(directory(shot),'manifest.json'),'utf8'));}
  catch(error) {
    if(selected.length && error.code==='ENOENT') {console.log('Selected shots complete; remaining shots needed before assembly.');process.exit(0);}
    throw error;
  }
  for(const [key,value] of Object.entries(signature)) if(manifest[key]!==value) throw new Error('Stale '+shot.id+' ('+key+'); rerender this shot before assembly');
  if(manifest.total!==Math.round((shot.t1-shot.t0)*fps)) throw new Error('Wrong frame count for '+shot.id);
  manifests.push(manifest);
}
const concat=resolve(out,'shots.ffconcat');
const quote=p=>p.replaceAll("'","'\\''");
await writeFile(concat,'ffconcat version 1.0\n'+shots.map(s=>"file '"+quote(resolve(directory(s),'shot.mp4'))+"'\n").join(''));
const staging=resolve(out,'.assembled.mp4'), final=resolve(out,'pravaah-45s-refined.mp4');
await run('ffmpeg',['-y','-v','error','-f','concat','-safe','0','-i',concat,'-c','copy','-movflags','+faststart',staging]);
await rename(staging,final);
await writeFile(resolve(out,'render-manifest.json'),JSON.stringify({...signature,duration:DEMO_SCRIPT.duration,
  totalFrames:manifests.reduce((sum,m)=>sum+m.total,0),sources,shots:manifests},null,2)+'\n');
console.log('Master: '+final);
