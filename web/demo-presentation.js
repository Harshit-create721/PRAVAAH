// The 45-second film's presentation layer. All numbers come from demo-mode;
// this file controls composition, camera moves and drawings only.
import { alertMarkup, paintAlert, deliveryTime } from './demo-alert.js';
import { dashboardMarkup, paintDashboard } from './demo-dashboard.js';
const clamp = v => Math.max(0, Math.min(1, v));
const phase = (t,a,b) => clamp((t-a)/(b-a));
const ease = v => v*v*(3-2*v);
const mix = (a,b,t) => a+(b-a)*t;
const C = { teal:'#58dfca', gold:'#f1c27b', ink:'#edf4f6', muted:'#9db5c2',
  orange:'#ffab62', grid:'#29404d' };

export function presentationCamera(t, home) {
  const wide = { ...home, yaw:-.62, pitch:.25, dist:1530, focal:home.focal*1.20,
    cx:416, cy:220, tx:15, ty:-17, tz:18 };
  const sensed={...wide,yaw:-.43,pitch:.20,dist:1470};
  const detail={...wide,yaw:-.38,pitch:-.16,dist:840,focal:home.focal*1.35,
    cx:295,cy:202,tx:72,ty:-40,tz:-8};
  const measured={...detail,yaw:-.32,pitch:.10,dist:815,cy:210,ty:-43};
  const alert={...wide,yaw:-.49,pitch:.19,dist:1960,focal:home.focal*1.11,cx:130};
  const delivery={...alert,yaw:-.40,pitch:.24,dist:2350,cx:50,cy:205};
  // Real dolly/slider movement: distance and target change in world space.
  // Only a modest focal-length change is used for the inspection insert.
  const keys=[
    [0,wide],[4,{...wide,yaw:-.57,dist:1490}],[10,sensed],
    [13,detail],[16,{...detail,yaw:-.30,pitch:-.10,dist:825}],
    [19,measured],[21.8,{...measured,yaw:-.36,dist:805}],
    [24.5,alert],[31,{...alert,yaw:-.474,dist:1952}],
    [33.9,delivery],[40.3,{...delivery,yaw:-.34,dist:2310}],[41,{...delivery,yaw:-.34,dist:2310}],
    [43,wide],[45,{...wide,yaw:-.60,dist:1490}],
  ];
  const i=keys.findIndex(([time])=>time>=t);
  if(i<=0) return {...keys[i===0?0:keys.length-1][1]};
  const [ta,a]=keys[i-1],[tb,b]=keys[i],k=ease(phase(t,ta,tb));
  return Object.fromEntries(Object.keys(wide).map(key=>[key,mix(a[key],b[key],k)]));
}

export const inspectionMix = t => ease(phase(t,10.7,11.6))*(1-ease(phase(t,22.6,23.7)));

export function createPresentation() {
  const el=document.createElement('div');
  el.id='demoOverlay'; el.className='film';
  el.innerHTML=`
    <header class="film-brand"><strong>PRAVAAH<span> / </span></strong><span>CONVEYOR INTELLIGENCE</span></header>
    <div class="demo-chip">SIMULATED DEMONSTRATION DATA</div>
    <div class="film-heading"><div class="film-kicker"></div><h1></h1><p></p></div>
    <svg class="film-leaders" viewBox="0 0 1920 1080" aria-hidden="true"></svg>
    <div class="film-labels"></div>
    <div class="film-cutaway">RETURN-BELT STATION · FRAME HIDDEN FOR CLARITY</div>
    <aside class="film-optics">
      <div class="optics-top"><span>JOINT VISION</span><span class="optics-tag">J01 / PEAK FRAME</span></div>
      <canvas class="optics-frame" width="464" height="260"></canvas>
      <div class="optics-stage"></div>
      <div class="optics-number"><strong></strong><span>W²</span></div>
      <div class="optics-formula"></div>
      <div class="optics-window"><div></div></div>
      <div class="optics-foot"></div>
    </aside>
    ${alertMarkup()}
    ${dashboardMarkup()}
    <div class="film-fusion"><span>ML BASELINE DEVIATION</span><strong></strong><small></small></div>
    <div class="film-flow"></div>
    <div class="film-readouts">${[
      ['vibration','VIBRATION','g RMS'],['thermal','TEMPERATURE','°C'],
      ['speed','BELT SPEED','m/s'],['camera','SEAM OPEN AREA','W²'],
      ['tension','LOAD / TENSION','N'],['alignment','BELT ALIGNMENT',''],
    ].map(([key,title,unit])=>`<div class="film-reading" data-sensor="${key}">
      <div class="reading-head"><i></i><span>${title}</span><small></small></div>
      <div class="reading-main"><strong></strong><span>${unit}</span><svg viewBox="0 0 136 45"></svg></div>
      <div class="reading-foot"></div></div>`).join('')}</div>
    <div class="film-close"><span>PRAVAAH</span><h2>From readings<br>to action.</h2><p>Now see the working prototype.</p></div>
    <footer class="film-footer"><span class="film-disclosure"></span><div><span>SENSE</span><span>INSPECT</span><span>DETECT</span><span>ACT</span></div></footer>
    <div class="film-progress"></div>`;
  return el;
}

function drawFrame(canvas,v,maskFraction=0) {
  const ctx=canvas.getContext('2d');
  const raw=canvas._raw ??= document.createElement('canvas');
  raw.width=v.frameWidth; raw.height=v.frameHeight;
  raw.getContext('2d').putImageData(new ImageData(v.rgb,v.frameWidth,v.frameHeight),0,0);
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(raw,0,0,canvas.width,canvas.height);
  if(maskFraction>0) {
    const mask=canvas._mask ??= document.createElement('canvas');
    mask.width=v.frameWidth; mask.height=v.frameHeight;
    const rgb=new Uint8ClampedArray(v.rgb.length);
    for(let i=0;i<v.mask.length;i++) {
      rgb[i*4]=v.mask[i]?88:8; rgb[i*4+1]=v.mask[i]?223:17;
      rgb[i*4+2]=v.mask[i]?202:23; rgb[i*4+3]=255;
    }
    mask.getContext('2d').putImageData(new ImageData(rgb,v.frameWidth,v.frameHeight),0,0);
    ctx.save();ctx.beginPath();ctx.rect(0,0,canvas.width*maskFraction,canvas.height);ctx.clip();
    ctx.drawImage(mask,0,0,canvas.width,canvas.height);ctx.restore();
  }
  ctx.strokeStyle='#58dfca'; ctx.lineWidth=1;ctx.setLineDash([6,5]);
  for(const y of [v.bandTop,v.bandBottom]) {
    ctx.beginPath();ctx.moveTo(0,y/v.frameHeight*canvas.height);
    ctx.lineTo(canvas.width,y/v.frameHeight*canvas.height);ctx.stroke();
  }
  ctx.setLineDash([]);
  if(maskFraction>0 && maskFraction<1) {
    ctx.strokeStyle=C.gold;ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(canvas.width*maskFraction,0);ctx.lineTo(canvas.width*maskFraction,canvas.height);ctx.stroke();
  }
}

function sparkline(values,lo,hi,limit,color) {
  const y=v=>42-clamp((v-lo)/(hi-lo))*37;
  const points=values.map((v,i)=>[3+i/(values.length-1)*130,y(v)]);
  return (limit==null?'':`<path d="M3 ${y(limit)}H133" stroke="#5c707d" stroke-dasharray="3 4" fill="none"/>`)
    +`<path d="${points.map(([x,yy],i)=>(i?'L':'M')+x.toFixed(1)+' '+yy.toFixed(1)).join(' ')}" stroke="${color}" fill="none" stroke-width="2.5"/>
    <circle cx="133" cy="${points.at(-1)[1]}" r="3" fill="${color}"/>`;
}

function readingsFor(data) {
  const {t,state:s,vision:v,history:h}=data;
  const currentArea=t>=27?v.area:data.script.vision.soundArea;
  return {
    vibration: [s.vibration_rms.toFixed(2),s.vibrationLevel?'ABOVE LIMIT':'WITHIN LIMIT',
      'Drive bearing · limit 0.35 g',h.map(x=>x.vibration_rms),0,1,.35,!!s.vibrationLevel],
    thermal: [s.temperature.toFixed(1),s.thermalLevel?'ABOVE LIMIT':'WITHIN LIMIT',
      '+'+s.temperature_delta.toFixed(1)+' °C over sensor body',h.map(x=>x.temperature),30,56,47,!!s.thermalLevel],
    speed: [s.belt_speed.toFixed(3),s.operatingState==='steady'?'STEADY':'CHANGING',
      s.hall_rpm.toFixed(1)+' belt cycles / min',h.map(x=>x.belt_speed),.30,.46,null,false],
    camera: [currentArea.toFixed(4),s.operatingState!=='steady'?'HELD':v.level?'ABOVE LIMIT':'LAST PASS',
      'Joint J01 · limit 0.0200 W²',h.map(x=>x.area),0,.06,.02,t>=27],
    tension: [s.planned.takeup_force_n.toFixed(1),'SIMULATED','Planned · take-up load',
      h.map(x=>x.planned.takeup_force_n),110,135,null,false],
    alignment: [s.planned.alignment_left||s.planned.alignment_right?'OFF-CENTRE':'CENTRED',
      'SIMULATED',`Planned · L/R: ${s.planned.alignment_left} / ${s.planned.alignment_right}`,
      [],0,1,null,false],
  };
}

function paintReadouts(el,data) {
  const values=readingsFor(data);
  el.querySelector('.film-readouts').dataset.expanded=String(data.t<10);
  for(const [key,[value,status,foot,trace,lo,hi,limit,bad]] of Object.entries(values)) {
    const node=el.querySelector('.film-reading[data-sensor="'+key+'"]');
    node.querySelector('strong').textContent=value;
    node.querySelector('.reading-head small').textContent=status;
    node.querySelector('.reading-foot').textContent=foot;
    node.querySelector('svg').innerHTML=trace.length?sparkline(trace,lo,hi,limit,bad?C.orange:C.teal):'';
    node.dataset.bad=String(bad);
    const active=data.focus?.key===key;
    node.dataset.active=String(active);
  }
}

function paintLeaders(el,data,api,anchors) {
  // Positions are projected from actual mesh coordinates after every camera
  // move. The labels cannot detach from the physical camera when orbiting.
  const labels=el.querySelector('.film-labels'), svg=el.querySelector('.film-leaders');
  const {t,scene,focus}=data;
  const detailed=t>=10 && t<24;
  const descriptions={vibration:'VIBRATION',thermal:'IR TEMPERATURE',speed:'HALL SPEED',camera:'VISION CAMERA',light:'LED BACKLIGHT',belt:'RETURN BELT',tension:'TAKE-UP LOAD CELL',alignment:'BELT ALIGNMENT'};
  const offsets=detailed ? {camera:[-170,55],light:[-160,-40],belt:[65,-5]} : {
    vibration:[110,-145],thermal:[-75,-100],speed:[-150,45],camera:[135,65],light:[10,-80],
    tension:[-65,105],alignment:[100,-130],
  };
  const names=['detection','alert','end'].includes(scene.id)?[]:focus
    ? focus.key==='camera'?['camera','light']:[focus.key]
    :detailed?['camera','light','belt']:['vibration','thermal','speed','camera','light'];
  const readings=readingsFor(data);
  const units={vibration:'g RMS',thermal:'°C',speed:'m/s',camera:'W²',tension:'N',alignment:''};
  const lines=[],tags=[];
  for(const name of names) {
    const [x,y]=api.project(anchors[name]);
    const [dx,dy]=offsets[name];
    const tx=x+dx,ty=y+dy;
    const active=focus?.key===name, color=name==='light'?C.gold:C.teal;
    if(active) {
      const p=phase(t,focus.at,focus.at+.65),radius=mix(22,45,ease(p));
      lines.push(`<circle class="sensor-halo" data-part="${name}" cx="${x}" cy="${y}" r="${radius}" fill="${color}" fill-opacity=".08" stroke="${color}" stroke-opacity="${mix(.9,.45,p)}" stroke-width="2"/>
        <circle cx="${x}" cy="${y}" r="22" fill="none" stroke="${color}" stroke-width="3"/>`);
    }
    lines.push(`<path d="M${x} ${y}L${tx} ${ty}h${dx<0?-22:22}" fill="none" stroke="${color}" stroke-width="${active?3:1.4}" opacity="${active?1:.75}"/>
      <circle cx="${x}" cy="${y}" r="4" fill="${color}"/>`);
    tags.push(`<span class="film-tag${active?' sensor-active':''}" data-part="${name}" style="left:${tx+(dx<0?-27:27)}px;top:${ty}px;transform:translate(${dx<0?'-100%':'0'},-50%);--tag-color:${color}">${descriptions[name]}
      ${active?`<strong>${readings[name][0]} <small>${units[name]}</small></strong>${focus.planned?'<em>Planned sensor · simulated reading</em>':''}`:''}</span>`);
  }
  labels.innerHTML=tags.join('');svg.innerHTML=lines.join('');
}

export function paintPresentation(el,data,api,anchors) {
  const {t,state:s,scene,vision:v,caption,script}=data;
  const q=sel=>el.querySelector(sel);
  el.dataset.scene=scene.id;
  q('.film-kicker').textContent=caption.kicker;
  q('h1').textContent=caption.title;
  q('.film-heading p').textContent=caption.sub;
  const fade=ease(phase(t,scene.t0,scene.t0+.32));
  q('.film-heading').style.opacity=scene.id==='end'?'0':String(fade);
  const show=(sel,on)=>{q(sel).style.opacity=String(on?1:0);q(sel).style.visibility=on?'visible':'hidden';};
  const optics=['vision','measurement'].includes(scene.id);
  show('.film-optics',optics);show('.film-action',scene.id==='alert');
  show('.film-readouts',t<23.5);
  show('.film-fusion',t>=25 && deliveryTime(t,script)<29.5);
  q('.film-readouts').style.opacity=String(1-ease(phase(t,23,23.5)));
  q('.film-fusion').style.opacity=String(1-ease(phase(deliveryTime(t,script),29,29.5)));
  show('.film-close',scene.id==='end');
  show('.film-cutaway',inspectionMix(t)>0);
  q('.film-cutaway').style.opacity=String(inspectionMix(t));
  show('.film-flow',t>=10 && t<23);
  q('.film-close').style.opacity=String(ease(phase(t,41,42)));
  paintReadouts(el,data);
  paintLeaders(el,data,api,anchors);
  if(optics) {
    const processed=phase(t,17,19);
    drawFrame(q('.optics-frame'),v,processed);
    q('.optics-tag').textContent=processed===1?'J01 / BRIGHTNESS > 240':'J01 / PEAK FRAME';
    q('.optics-stage').textContent=v.damaged?'OPENING DETECTED':'OPEN AREA / W = BELT WIDTH';
    q('.optics-number strong').textContent=v.area.toFixed(4);
    q('.optics-number').dataset.bad=String(!!v.level);
    q('.optics-formula').textContent=t<17?'Light through the splice becomes evidence.'
      :v.litPixels.toLocaleString('en-US')+' bright pixels ÷ '+v.width+'²';
    q('.optics-window div').style.width=(v.progress*100)+'%';
    q('.optics-foot').textContent=s.operatingState!=='steady'?'Speed changing · area comparison held'
      :v.level?'Above 0.0200 W² mount limit · steady speed':'0.6 s pass window · keep peak + image';
  }
  paintDashboard(q('.film-dashboard'),data);
  paintAlert(q('.film-action'),data,api,anchors);
  q('.film-fusion strong').textContent=s.anomaly_score.toFixed(1)+' / 100';
  q('.film-fusion small').textContent=s.mlStatus+' · sensor model';
  q('.film-flow').innerHTML=t<10?'<span>SENSORS</span><b>→</b><span>ESP32</span><b>→</b><span>LOCAL GATEWAY</span>'
    :t<23?'<span>CAMERA</span><b>→</b><span>PEAK FRAME</span><b>→</b><span>JOINT RULES</span>'
    :t<31?'<span>MEASURE</span><b>→</b><span>FLAG</span><b>→</b><span>INSPECT</span>'
      :'<span>DETECT</span><b>→</b><span>NOTIFY</span><b>→</b><span>INSPECT</span>';
  q('.film-disclosure').textContent=t>=10 && t<41?'VISION LOGIC DEMO · PILOT PASS-TRIGGER INTEGRATION PENDING'
    :'MINING-CONVEYOR CONCEPT · PILOT RIG VALIDATION';
  q('.film-progress').style.width=(t/script.duration*100)+'%';
  const step=t<10?0:t<23?1:t<31?2:3;
  q('.film-footer').querySelectorAll('div span').forEach((n,i)=>n.dataset.active=String(i===step));
}
