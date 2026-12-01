/** Picture-led one-slide diagram using the project's rendered conveyor/devices. */
import {readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const out=dirname(fileURLToPath(import.meta.url));
const C={ink:'#17252c',body:'#455966',teal:'#087d72',gold:'#94600c',line:'#d3dfe2'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const assets=Object.fromEntries(await Promise.all(['conveyor','inspection','gateway','monitor','phone'].map(async n=>[n,(await readFile(join(out,'assets',n+'.png'))).toString('base64')])));
const {anchors,crop}=JSON.parse(await readFile(join(out,'assets/anchors.json'),'utf8'));
let p=[];
function text(x,y,s,size=30,color=C.ink,bold=false,anchor='start'){
  p.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold?700:400}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`);
}
function image(name,x,y,w,h){p.push(`<image data-asset="${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="data:image/png;base64,${assets[name]}"/>`);}
function line(d,color=C.teal,width=3,arrow=false,dashed=false){p.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dashed?'stroke-dasharray="8 8"':''} ${arrow?`marker-end="url(#${color===C.gold?'gold':'teal'})"`:''}/>`);}
function circle(x,y,r=5,color=C.teal,fill='white'){p.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="2.5"/>`);}
function sensor(name,x,y,label,route){
  const [ax,ay]=anchors[name].screen;
  if(anchors[name].hit!==anchors[name].expected)throw Error('Sensor anchor is not on its housing: '+name);
  const sx=40+(ax-crop.x)*860/crop.width,sy=300+(ay-crop.y)*454.3396226415094/crop.height;
  line(`M${sx} ${sy} ${route}`,C.teal,2);
  circle(sx,sy,7);circle(sx,sy,15,C.teal,'none');
  text(x,y,label,25,C.teal,true);
}
p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="title desc"><title id="title">PRAVAAH technical approach — visual overview</title><desc id="desc">Actual project renders show the conveyor with attached sensor callouts, a camera and LED cutaway, the on-site gateway, the dashboard and an operator phone. Threshold rules and sensor ML run separately. Camera pass integration is pending and load-cell and alignment sensing remain planned. Screens use simulated demonstration data.</desc><defs><marker id="teal" markerWidth="13" markerHeight="13" refX="12" refY="6.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L13 6.5 L0 13Z" fill="${C.teal}"/></marker><marker id="gold" markerWidth="13" markerHeight="13" refX="12" refY="6.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L13 6.5 L0 13Z" fill="${C.gold}"/></marker></defs><g font-family="Arial, Helvetica, sans-serif"><rect width="1920" height="1080" fill="white"/>`);
text(76,105,'TECHNICAL APPROACH',58,C.ink,true);
text(1844,103,'PRAVAAH / SIH26008',25,C.body,false,'end');
text(76,163,'Sensor monitoring + backlit joint inspection + measured alerts',31,C.body);
text(76,253,'01  SENSE + INSPECT',27,C.teal,true);
text(969,253,'02  ANALYSE',27,C.teal,true);
text(1390,253,'03  MONITOR + ALERT',27,C.teal,true);

image('conveyor',40,300,860,454.3396226415094);
image('inspection',110,750,340,213.0120481927711);
image('gateway',883,352,400,275);
image('monitor',1310,310,585,422.8217821782178);
image('phone',1620,635,240,348.2352941176471);

sensor('speed',76,403,'BELT SPEED','L205 427 H148');
sensor('thermal',422,354,'IR TEMPERATURE','L388 382 H420');
sensor('vibration',710,403,'VIBRATION','L710 431 H790');

// Camera zoom leader is projected from the same physical housing as the film.
const ca=anchors.camera.screen;
const cx=40+(ca[0]-crop.x)*860/crop.width,cy=300+(ca[1]-crop.y)*860/crop.width;
circle(cx,cy,11,C.gold,'none');
line(`M${cx} ${cy+13} C${cx+20} 705 463 742 408 785`,C.gold,2,false,true);
text(457,815,'Backlit vision',32,C.ink,true);
text(457,857,'Open area + pass peak',28,C.body);
text(457,898,'Live pass integration pending',23,C.gold);

line('M841 563 C905 563 904 498 975 498',C.teal,4,true);
text(910,602,'USB / MQTT',23,C.body,false,'middle');
text(1080,653,'On-site gateway',32,C.ink,true,'middle');
text(1080,703,'Threshold rules',28,C.body,false,'middle');
text(1080,745,'Sensor ML',28,C.body,false,'middle');
text(1080,799,'Validate · analyse · store',23,C.body,false,'middle');

line('M1186 498 H1252 V445 H1350',C.teal,4,true);
text(1275,399,'LAN',23,C.body,false,'middle');
circle(1252,498,5,C.teal,C.teal);
line('M1252 502 V807 Q1252 839 1284 839 H1638',C.gold,3,true,true);
text(1406,819,'Optional relay',23,C.gold,false,'middle');
text(1440,729,'Live dashboard',31,C.ink,true,'middle');
text(1440,771,'Readings + alarms',25,C.body,false,'middle');
text(1387,901,'Operator alert',29,C.ink,true);
line('M1590 892 H1650',C.gold,2);

line('M76 989 H1844',C.line,1.5);
text(76,1034,'Planned: tension load cell · belt alignment',24,C.body);
text(1844,1034,'Conveyor concept · simulated demo UI',23,C.body,false,'end');
p.push('</g></svg>');
const svg=p.join('\n');
await writeFile(join(out,'pravaah-technical-approach-visual.svg'),svg+'\n');
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
  await page.setContent(`<style>html,body{margin:0;width:1920px;height:1080px;overflow:hidden}</style>${svg}`);
  await page.evaluate(()=>document.fonts.ready);
  const issues=await page.evaluate(()=>Array.from(document.querySelectorAll('text')).flatMap(el=>{
    const b=el.getBBox();return b.x<65||b.y<25||b.x+b.width>1860||b.y+b.height>1055?[el.textContent]:[];
  }));
  if(issues.length)throw Error('Text outside safe area: '+JSON.stringify(issues));
  await page.screenshot({path:join(out,'pravaah-technical-approach-visual.png')});
  console.log('Visual slide rendered: five actual project images; physical sensor anchors verified; safe-area checks passed');
}finally{await browser.close();}
