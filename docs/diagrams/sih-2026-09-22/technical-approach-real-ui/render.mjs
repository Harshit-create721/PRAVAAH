/** One white slide with project renders and unchanged production UI captures. */
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const out=dirname(fileURLToPath(import.meta.url));
const prior=join(out,'../technical-approach-visual/assets');
for(const n of ['conveyor.png','inspection.png','gateway.png','anchors.json']) await copyFile(join(prior,n),join(out,'assets',n));
const C={ink:'#17252c',body:'#455966',teal:'#087d72',gold:'#94600c',line:'#d3dfe2'};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const names=['conveyor','inspection','gateway','dashboard-readings','app-overview'];
const assets=Object.fromEntries(await Promise.all(names.map(async n=>[n,(await readFile(join(out,'assets',n+'.png'))).toString('base64')])));
const {anchors,crop}=JSON.parse(await readFile(join(out,'assets/anchors.json'),'utf8'));
let p=[];
function text(x,y,s,size=30,color=C.ink,bold=false,anchor='start'){
 p.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold?700:400}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`);
}
function image(name,x,y,w,h){p.push(`<image data-asset="${name}" x="${x}" y="${y}" width="${w}" height="${h}" href="data:image/png;base64,${assets[name]}"/>`);}
function imageCrop(name,x,y,w,h,vb,sw,sh){p.push(`<svg data-asset="${name}" x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${vb}" overflow="hidden"><image width="${sw}" height="${sh}" href="data:image/png;base64,${assets[name]}"/></svg>`);}
function line(d,color=C.teal,width=3,arrow=false,dashed=false){p.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dashed?'stroke-dasharray="8 8"':''} ${arrow?`marker-end="url(#${color===C.gold?'gold':'teal'})"`:''}/>`);}
function circle(x,y,r=5,color=C.teal,fill='white'){p.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="2.5"/>`);}
function pt(name){const [x,y]=anchors[name].screen;return [40+(x-crop.x)*660/crop.width,345+(y-crop.y)*660/crop.width];}
function sensor(name,x,y,label,model,route){
 if(anchors[name].hit!==anchors[name].expected)throw Error('Sensor anchor does not meet housing: '+name);
 const [sx,sy]=pt(name);line(`M${sx} ${sy} ${route}`,C.teal,2);circle(sx,sy,6);circle(sx,sy,13,C.teal,'none');text(x,y,label,24,C.teal,true);text(x,y+30,`(${model})`,23,C.body);
}
p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-labelledby="title desc"><title id="title">PRAVAAH technical approach with actual dashboard and Android app</title><desc id="desc">The conveyor model identifies vibration, IR temperature, Hall belt speed, take-up load cells and paired belt-alignment switches, with a separate USB camera and LED backlight. Separate threshold rules and sensor ML support the dashboard and operator app. Production dashboard and native APK screenshots use recorded pilot segment S005, not live rig data. Concept conveyor and gateway renders are retained. The user reports that vision integration testing is complete. Sensor part numbers are included where documented, with sensor types for tension and alignment. The technology labels match this checkout: ESP32 sensor nodes, Python and OpenCV vision, Node.js HTTP API with WebSocket updates, IsolationForest sensor ML, SQLite storage, HTML/CSS/JavaScript dashboard, and React Native with Expo for Android.</desc><defs><marker id="teal" markerWidth="13" markerHeight="13" refX="12" refY="6.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L13 6.5 L0 13Z" fill="${C.teal}"/></marker><marker id="gold" markerWidth="13" markerHeight="13" refX="12" refY="6.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L13 6.5 L0 13Z" fill="${C.gold}"/></marker></defs><g font-family="Arial, Helvetica, sans-serif"><rect width="1920" height="1080" fill="white"/>`);
text(76,105,'TECHNICAL APPROACH',58,C.ink,true);
text(1844,103,'PRAVAAH / SIH26008',25,C.body,false,'end');
text(76,220,'01  SENSE + INSPECT',27,C.teal,true);
text(76,263,'ESP32 sensor nodes',24,C.body);
text(755,220,'02  ANALYSE',27,C.teal,true);
text(857,323,'Node.js HTTP API',25,C.ink,true,'middle');
text(857,359,'WebSocket updates',23,C.body,false,'middle');
text(1085,220,'03  MONITOR + ALERT',27,C.teal,true);
image('conveyor',40,345,660,348.6792452830189);
sensor('tension',76,350,'TENSION','Load cell','L120 407 H76');
sensor('thermal',305,320,'IR TEMPERATURE','MLX90614','L285 375 H430');
sensor('vibration',531,414,'VIBRATION','ADXL345','L552 475 H650');
sensor('speed',76,719,'BELT SPEED','A3144 Hall sensor','L204 566 V681 H76');
sensor('alignment',464,719,'BELT ALIGNMENT','Paired edge switches','L482 572 V681 H650');
const [cx,cy]=pt('camera');circle(cx,cy,11,C.gold,'none');
line(`M${cx} ${cy+13} V735 Q${cx} 750 390 758 L330 796`,C.gold,2,false,true);
image('inspection',76,770,282,176.67469879518072);
text(384,839,'Backlit vision',31,C.ink,true);
text(384,872,'(USB camera + LED)',23,C.body);
text(384,906,'Python + OpenCV',23,C.body);
text(384,948,'Open area + pass peak',25,C.body);
imageCrop('gateway',757,478,200,145.26315789473685,'233 134 475 345',960,660);
line('M675 548 H739',C.teal,4,true);
text(716,591,'USB /',22,C.body,false,'middle');text(716,618,'MQTT',22,C.body,false,'middle');
text(857,672,'On-site gateway',28,C.ink,true,'middle');
text(857,717,'Threshold rules',25,C.body,false,'middle');
text(857,758,'Sensor ML',25,C.body,false,'middle');
text(857,791,'IsolationForest',23,C.body,false,'middle');
text(857,842,'SQLite storage',24,C.body,false,'middle');
line('M963 548 H1008',C.teal,4,true);text(984,513,'LAN',21,C.body,false,'middle');
circle(981,548,4,C.teal,C.teal);
line('M981 553 V976 Q981 989 995 989 H1713 Q1728 989 1728 975 V901',C.gold,2.5,true,true);
text(1374,980,'Optional relay to operator',22,C.gold,false,'middle');
text(1010,300,'Web dashboard',29,C.ink,true);
text(1010,335,'HTML / CSS / JavaScript',23,C.body);
text(1608,300,'Android app',29,C.ink,true);
text(1608,335,'React Native + Expo',23,C.body);
// Honest crop of the unchanged screenshot: first two dashboard columns.
// No UI elements, readings or plot traces are rewritten.
imageCrop('dashboard-readings',1010,355,560,589.4736842105264,'0 0 2052 2160',2880,2160);
image('app-overview',1608,355,240,533.3333333333334);
p.push('</g></svg>');
const svg=p.join('\n');
await writeFile(join(out,'pravaah-technical-approach-real-ui.svg'),svg+'\n');
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
 await page.setContent(`<style>html,body{margin:0;width:1920px;height:1080px;overflow:hidden}</style>${svg}`);
 await page.evaluate(()=>document.fonts.ready);
 const boxes=await page.evaluate(()=>Array.from(document.querySelectorAll('text')).map(el=>{const b=el.getBBox();return {text:el.textContent,x:b.x,y:b.y,w:b.width,h:b.height};}));
 const issues=boxes.filter(b=>b.x<65||b.y<25||b.x+b.w>1860||b.y+b.h>1060);
 if(issues.length)throw Error('Text outside safe area: '+JSON.stringify(issues));
 const overlaps=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y)overlaps.push([a.text,b.text]);}
 if(overlaps.length)throw Error('Text overlaps: '+JSON.stringify(overlaps));
 await page.screenshot({path:join(out,'pravaah-technical-approach-real-ui.png')});
 await writeFile(join(out,'layout-check.json'),JSON.stringify({canvas:[1920,1080],export:[3840,2160],textSafeArea:true,textOverlaps:overlaps,sensorAnchors:['speed','thermal','vibration','tension','alignment'].map(n=>({name:n,hit:anchors[n].hit,expected:anchors[n].expected})),screens:{dashboard:{file:'assets/dashboard-readings.png',crop:[0,0,2052,2160]},android:{file:'assets/app-overview.png',crop:null}}},null,2));
 console.log('Rendered 4K slide; sensor-anchor, text bounds and text overlap checks passed.');
}finally{await browser.close();}
