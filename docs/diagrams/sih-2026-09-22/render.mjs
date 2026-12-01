/** Slide-ready diagrams, drawn as editable SVG objects. No live data or image generation. */
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { chromium } from 'playwright';

const root = dirname(fileURLToPath(import.meta.url));
const themeIndex = process.argv.indexOf('--theme');
const theme = themeIndex < 0 ? 'dark' : process.argv[themeIndex + 1];
if (!['dark', 'white'].includes(theme)) throw new Error('Use --theme dark or --theme white');
const out = theme === 'white' ? join(root, 'white') : root;
const C = theme === 'white'
  ? { bg:'#ffffff', panel:'#f6faf9', ink:'#17252c', mute:'#455966', faint:'#748b97', line:'#ccd8dd', teal:'#087d72', amber:'#94600c', led:'#f8d991', belt:'#566670', camera:'#d1ede7', lens:'#234f48' }
  : { bg:'#0b151c', panel:'#10222c', ink:'#edf5f7', mute:'#b3c9d3', faint:'#6e8997', line:'#34515f', teal:'#58dfca', amber:'#f1c27b', led:'#e0bb76', belt:'#263640', camera:'#18463f', lens:'#234f48' };
const xml = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let parts=[];
function text(x,y,value,size=28,color=C.ink,weight=400,anchor='start') {
  parts.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${xml(value)}</text>`);
}
function lines(x,y,values,size=26,color=C.mute,gap=37,weight=400) { values.forEach((s,i)=>text(x,y+i*gap,s,size,color,weight)); }
function rect(x,y,w,h,{stroke=C.line,fill=C.panel,dashed=false,r=5}={}) {
  parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2" ${dashed?'stroke-dasharray="10 8"':''}/>`);
}
function path(d,{color=C.teal,dashed=false,arrow=true,width=3}={}) {
  const marker=color===C.amber?'amber':color===C.faint?'muted':'teal';
  parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" ${dashed?'stroke-dasharray="10 8"':''} ${arrow?`marker-end="url(#${marker})"`:''}/>`);
}
function dot(x,y,color=C.teal,r=5){ parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`); }
function label(x,y,value,color=C.teal){text(x,y,value,22,color,700);}
function block(x,y,w,h,title,body=[],{color=C.teal,dashed=false,titleSize=30}={}) {
  rect(x,y,w,h,{stroke:color,dashed});
  text(x+26,y+46,title,titleSize,C.ink,700);
  lines(x+26,y+86,body,25,C.mute,35);
}
function start(number,title,subtitle,description){
  parts=[`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="title desc"><title id="title">${xml(title)}</title><desc id="desc">${xml(description)}</desc><defs>${[['teal',C.teal],['amber',C.amber],['muted',C.faint]].map(([id,c])=>`<marker id="${id}" markerWidth="10" markerHeight="10" refX="9" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L10 5 L0 10 Z" fill="${c}"/></marker>`).join('')}</defs><g font-family="Arial, Helvetica, sans-serif"><rect width="1920" height="1080" fill="${C.bg}"/>`];
  text(72,66,'PRAVAAH',28,C.ink,700);text(255,66,'/  CONVEYOR INTELLIGENCE',20,C.mute);
  text(1848,66,`SIH26008  /  ${number}`,20,C.mute,400,'end');
  text(72,151,title,54,C.ink,700);text(72,201,subtitle,28,C.mute);
}
function footer(primary,secondary=''){
  path('M72 995 H1848',{color:C.faint,arrow:false,width:1});
  text(72,1031,primary,22,C.mute);
  if(secondary)text(1848,1031,secondary,21,C.mute,400,'end');
  parts.push('</g></svg>'); return parts.join('\n');
}

function architecture(){
  start('01','PRAVAAH system architecture','Local sensing, on-site analysis and operator visibility',
    'Installed vibration, infrared temperature and Hall sensors feed ESP32 USB serial nodes and an MQTT bridge. A local gateway validates data, evaluates rules and separate sensor ML, stores records and serves a dashboard. Vision integration and extra sensors are pending. An optional relay supports the connected Android app.');
  label(72,280,'01 / SENSING'); label(730,280,'02 / ON-SITE GATEWAY');label(1440,280,'03 / OPERATORS');
  block(72,324,510,198,'Installed pilot sensors',['Vibration · ADXL345','IR temperature · MLX90614','Belt speed · Hall sensor']);
  text(98,557,'ESP32 nodes → USB serial → MQTT',25,C.mute);
  block(72,610,510,139,'Backlit joint inspection',['Camera + LED · vision node'],{color:C.amber,dashed:true});
  text(98,727,'Pilot pass integration pending',22,C.amber);
  block(72,806,510,124,'Planned sensing',['Take-up load cell · belt alignment'],{color:C.amber,dashed:true});
  rect(730,324,540,606,{stroke:C.teal});
  label(760,368,'LOCAL PROCESSING');
  text(760,418,'MQTT intake + validation',31,C.ink,700);
  lines(760,459,['Accept valid measurements','Reject invalid data with a reason'],25,C.mute,36);
  path('M760 528 H1240',{color:C.faint,arrow:false,width:1});
  text(760,572,'Threshold rules',28,C.ink,700);
  text(760,608,'Measured limits + joint trends',24,C.mute);
  text(760,665,'Sensor ML',28,C.ink,700);
  text(760,701,'Baseline deviation, shown separately',24,C.mute);
  path('M760 737 H1240',{color:C.faint,arrow:false,width:1});
  text(760,783,'SQLite + HTTP / WebSocket',29,C.ink,700);
  lines(760,824,['History · alarms · operator actions','Local dashboard works without internet'],23,C.mute,36);
  path('M582 423 H730');
  text(651,398,'MQTT',21,C.mute,400,'middle');
  path('M582 678 H650 V467 H730',{color:C.amber,dashed:true});
  path('M582 867 H691 V495 H730',{color:C.amber,dashed:true});
  block(1440,324,408,198,'Dashboard + 3D twin',['Live readings + trends','Measured alarm evidence','Plant LAN'],{titleSize:29});
  path('M1270 423 H1440');text(1355,394,'WebSocket',20,C.mute,400,'middle');
  block(1440,610,408,139,'Optional relay',['Remote link · off by default'],{color:C.amber,dashed:true,titleSize:29});
  path('M1270 678 H1440',{color:C.amber,dashed:true});text(1355,650,'Outbound',20,C.amber,400,'middle');
  block(1440,806,408,124,'Android operator app',['Connected alarm monitoring'],{titleSize:28});
  path('M1644 749 V806',{color:C.amber,dashed:true});
  return footer('Solid: current local path    ·    Dashed: planned, pending or optional','Pilot rig data · mining-conveyor twin');
}

function vision(){
  start('02','Backlit joint inspection','Light through the splice becomes a measurable open area',
    'Schematic of an LED above the return belt and camera below. A configured belt band limits bright pixel counting, normalised by image belt width squared. The peak over the pass window is measured. Joint identity and steady operation gate gateway rules. Logic was evaluated on saved frames; automatic pilot pass integration is pending.');
  label(72,281,'INSPECTION GEOMETRY');label(855,281,'VISION PROCESSING');
  // Physical relationships only: this is an editable schematic, not a fabricated camera image.
  rect(290,349,350,32,{stroke:C.amber,fill:C.led,r:2});
  text(290,330,'LED backlight',27,C.ink,700);
  path('M330 394 L458 513',{color:C.amber,arrow:false,width:2});
  path('M600 394 L486 513',{color:C.amber,arrow:false,width:2});
  rect(135,510,323,40,{stroke:C.faint,fill:C.belt,r:0});
  rect(486,510,229,40,{stroke:C.faint,fill:C.belt,r:0});
  text(135,590,'Return belt',27,C.ink,700);
  path('M161 609 H337',{width:2});text(355,617,'travel',23,C.mute);
  text(570,466,'Joint opening',25,C.amber);
  path('M590 476 L477 517',{color:C.amber,arrow:false,width:2});
  path('M472 387 V720',{color:C.amber,dashed:true});
  rect(420,749,104,80,{stroke:C.teal,fill:C.camera,r:6});
  rect(448,728,48,21,{stroke:C.teal,fill:C.lens,r:3});
  dot(472,774,C.bg,14);text(472,866,'Camera below the belt',27,C.ink,700,'middle');
  text(88,720,'Transmitted light',25,C.amber);path('M315 711 L458 650',{color:C.amber,arrow:false,width:2});

  const ys=[314,454,594,734];
  const steps=[
    ['1  Configure the belt band','Use the calibrated image region'],
    ['2  Count bright pixels','Backlit threshold within that band'],
    ['3  Normalise the open area','Bright pixel count / (belt width in pixels)²'],
    ['4  Retain the pass peak','Maximum area over the 0.6-second window']
  ];
  steps.forEach(([a,b],i)=>{block(855,ys[i],993,112,a,[b]);if(i<3)path(`M1351 ${ys[i]+112} V${ys[i+1]}`);});
  text(855,899,'Identified joint + steady belt',25,C.amber,700);
  path('M1240 891 H1320',{color:C.amber});
  text(1344,899,'Configured joint rules',25,C.ink,700);
  text(855,948,'Mount-specific limit · joint trend · measured alarm evidence',24,C.mute);
  return footer('Vision logic evaluated on saved frames · automatic pilot pass integration pending');
}

function alerts(){
  start('03','Alert delivery and operator response','The gateway sends the same alarm event to the dashboard and connected app',
    'Valid measurements go to configured rules, which raise or escalate a gateway alarm with measured evidence. The local dashboard receives WebSocket updates. An optional relay forwards the same event to the connected Android app, which can notify with monitoring enabled. Operators review and acknowledge; the gateway records actions.');
  label(72,283,'DETECT + RECORD');
  block(72,328,456,156,'Configured rules',['Valid measurements','Limits + persistence, where required'],{titleSize:30});
  path('M300 484 V570');text(326,538,'Breach / escalation',24,C.mute);
  block(72,570,456,240,'Gateway alarm',['Conveyor + joint, where known','Severity + measured evidence','Value + configured limit','Stored with the event time'],{titleSize:32});

  label(760,283,'DELIVER');
  block(760,328,478,156,'Control-room dashboard',['Live WebSocket update','Alarm + readings + history']);
  block(760,646,478,164,'Optional remote relay',['Same alarm event','Gateway publishes outbound'],{color:C.amber,dashed:true});
  path('M528 684 H636 V406 H760');
  path('M636 684 V728 H760',{color:C.amber,dashed:true});dot(636,684);
  text(660,561,'Same',23,C.mute);text(660,593,'event',23,C.mute);

  label(1390,283,'HUMAN RESPONSE');
  block(1390,328,458,156,'Review the evidence',['Inspect the named component','Acknowledge the alarm']);
  path('M1238 406 H1390');
  block(1390,646,458,164,'Android operator app',['Connected alarm notification','Monitoring must be enabled']);
  path('M1238 728 H1390',{color:C.amber,dashed:true});
  path('M1619 646 V484');text(1650,565,'Open alert',24,C.mute);

  // Operator commands return to the same gateway record. This is human action, not automatic shutdown.
  path('M1848 406 H1875 V920 H300 V810',{color:C.faint,width:2});
  text(1120,898,'Operator action → gateway record',27,C.mute,700,'middle');
  text(1120,957,'Acknowledgement / closure uses operator access; closure can include a maintenance note',23,C.mute,400,'middle');
  return footer('The local dashboard operates without the remote relay','Remote notifications require connectivity');
}

await mkdir(out,{recursive:true});
const items=[['01-system-architecture',architecture()],['02-vision-workflow',vision()],['03-alert-delivery',alerts()]];
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
  for(const [name,svg] of items){
    await writeFile(join(out,name+'.svg'),svg+'\n');
    await page.setContent(`<style>html,body{margin:0;width:1920px;height:1080px;overflow:hidden}</style>${svg}`);
    await page.evaluate(()=>document.fonts.ready);
    const issues=await page.evaluate(()=>Array.from(document.querySelectorAll('text')).flatMap(el=>{
      const b=el.getBBox();return b.x<60 || b.y<20 || b.x+b.width>1860 || b.y+b.height>1055?[{text:el.textContent,bounds:{x:b.x,y:b.y,w:b.width,h:b.height}}]:[];
    }));
    if(issues.length) throw new Error(name+' text outside safe area: '+JSON.stringify(issues));
    await page.screenshot({path:join(out,name+'.png')});
    console.log(name+': SVG + 3840×2160 PNG');
  }
} finally {await browser.close();}
