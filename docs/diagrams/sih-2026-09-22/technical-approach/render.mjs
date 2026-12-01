/** One combined diagram for the user's single TECHNICAL APPROACH slide. */
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const out=dirname(fileURLToPath(import.meta.url));
const C={bg:'#ffffff',panel:'#f6faf9',ink:'#17252c',body:'#455966',teal:'#087d72',amber:'#94600c',line:'#bacdd2'};
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
let p=[];
function text(x,y,s,size=32,color=C.ink,bold=false,anchor='start'){
  p.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold?700:400}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`);
}
function line(d,color=C.teal,dashed=false,arrow=true,width=3){
  p.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" ${dashed?'stroke-dasharray="10 8"':''} ${arrow?`marker-end="url(#${color===C.amber?'gold':'teal'})"`:''}/>`);
}
function box(x,y,w,h,color=C.teal,dashed=false){
  p.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${C.panel}" stroke="${color}" stroke-width="2.5" ${dashed?'stroke-dasharray="10 8"':''}/>`);
}
p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="title desc"><title id="title">PRAVAAH technical approach</title><desc id="desc">A single-slide overview: vibration, temperature and Hall speed sensors feed the local gateway. Backlit camera inspection measures bright area and peak per pass, with live pass integration pending. The gateway validates and stores readings, runs configured threshold rules and separate sensor ML, and serves a live dashboard. An optional relay sends alerts to a connected operator app. Take-up load-cell and belt-alignment sensing are planned.</desc><defs><marker id="teal" markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L12 6 L0 12 Z" fill="${C.teal}"/></marker><marker id="gold" markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L12 6 L0 12 Z" fill="${C.amber}"/></marker></defs><g font-family="Arial, Helvetica, sans-serif"><rect width="1920" height="1080" fill="white"/>`);

text(76,111,'TECHNICAL APPROACH',58,C.ink,true);
text(1844,109,'PRAVAAH / SIH26008',25,C.body,false,'end');
text(76,170,'Conveyor condition monitoring with backlit joint inspection',34,C.body);

text(76,263,'SENSE',27,C.teal,true);
text(720,263,'ANALYSE ON SITE',27,C.teal,true);
text(1448,263,'MONITOR + ACT',27,C.teal,true);

box(76,307,480,196);
text(106,360,'Current sensors',36,C.ink,true);
text(106,413,'Vibration · IR temperature',31,C.body);
text(106,460,'Hall belt speed',31,C.body);
text(76,548,'ESP32 → USB serial → MQTT',28,C.body);
line('M556 403 H720');

box(76,615,480,196,C.amber,true);
text(106,668,'Camera + LED backlight',33,C.ink,true);
text(106,717,'Bright area / belt width²',31,C.body);
text(106,761,'Peak per joint pass',31,C.body);
text(76,854,'Live pass integration pending',26,C.amber);
line('M556 713 H635 V515 H720',C.amber,true);

box(720,307,560,504);
text(750,360,'Local gateway',38,C.ink,true);
text(750,411,'Validate readings · store history',30,C.body);
line('M750 447 H1250',C.line,false,false,1.5);
text(750,507,'Threshold rules',34,C.ink,true);
text(750,552,'Configured limits + joint trends',28,C.body);
text(750,637,'Sensor ML',34,C.ink,true);
text(750,682,'Baseline deviation',30,C.body);
line('M750 720 H1250',C.line,false,false,1.5);
text(750,771,'Node.js · MQTT · Python · SQLite',27,C.body);

box(1448,307,396,196);
text(1478,360,'Live dashboard',35,C.ink,true);
text(1478,413,'3D twin + trends',31,C.body);
text(1478,460,'Alarm evidence',31,C.body);
line('M1280 403 H1448');
text(1364,378,'Plant LAN',23,C.body,false,'middle');

box(1448,615,396,196);
text(1478,668,'Operator app',35,C.ink,true);
text(1478,717,'Connected alerts',31,C.body);
text(1478,764,'Review + acknowledge',28,C.body);
line('M1280 713 H1448',C.amber,true);
text(1364,685,'Optional relay',22,C.amber,false,'middle');

line('M76 900 H1844',C.line,false,false,1.5);
text(76,952,'PLANNED',25,C.amber,true);
text(247,952,'Take-up load cell for tension · Belt alignment sensing',31,C.body);
text(76,1030,'Vision logic evaluated on saved frames',24,C.body);
text(1844,1030,'Local monitoring works without internet',24,C.body,false,'end');
p.push('</g></svg>');
const svg=p.join('\n');
await writeFile(join(out,'pravaah-technical-approach.svg'),svg+'\n');
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
  await page.setContent(`<style>html,body{margin:0;width:1920px;height:1080px;overflow:hidden}</style>${svg}`);
  await page.evaluate(()=>document.fonts.ready);
  const issues=await page.evaluate(()=>Array.from(document.querySelectorAll('text')).flatMap(el=>{
    const b=el.getBBox();return b.x<65||b.y<30||b.x+b.width>1860||b.y+b.height>1055?[el.textContent]:[];
  }));
  if(issues.length)throw Error('Text outside slide safe area: '+JSON.stringify(issues));
  await page.screenshot({path:join(out,'pravaah-technical-approach.png')});
  console.log('Single technical approach diagram: SVG + 3840×2160 PNG; safe-area check passed');
}finally{await browser.close();}
