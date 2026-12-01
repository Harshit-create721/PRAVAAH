// Read-only film view of the dashboard's actual channel and alarm markup.
// Values are rendered by the real app from the fenced demo snapshot. No
// second sensor generator, sockets, commands or clock are introduced here.
import { deliveryTime } from './demo-alert.js';
const phase=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));
const ease=p=>p*p*(3-2*p);
const mix=(a,b,p)=>a+(b-a)*p;

export function dashboardMarkup() {
  return `<section class="film-dashboard">
    <div class="monitor-space"><div class="monitor-device">
      <div class="monitor-back"></div><div class="monitor-edge"></div>
      <div class="monitor-front"><div class="monitor-screen">
        <div class="monitor-brand"><strong>PRAVAAH</strong><span>CV-01 / Iron ore conveyor</span><small><i></i> LIVE</small></div>
        <div class="monitor-nav"><span>Live channels</span><span>Signal history</span><span class="monitor-alarm-tab">Alarms</span></div>
        <div class="monitor-channels"></div>
        <div class="monitor-lower">
          <div class="monitor-history"><div class="monitor-section-title">Signal history <span>Vibration · g RMS</span></div><svg viewBox="0 0 700 128"></svg><div class="monitor-gate"></div></div>
          <div class="monitor-alarm"><div class="monitor-section-title">JOINT ALERT <span>Awaiting acknowledgement</span></div><div class="monitor-alarm-content"></div></div>
        </div>
      </div><span class="monitor-chin">PRAVAAH · CONTROL ROOM</span></div>
      <div class="monitor-stem"></div><div class="monitor-base"></div>
    </div></div>
    <div class="monitor-caption">Live dashboard</div>
  </section>`;
}

function readOnlyCopy(source) {
  const copy=source.cloneNode(true);
  for(const n of [copy,...copy.querySelectorAll('*')]) {
    for(const attr of [...n.attributes]) if(attr.name==='id'||attr.name.startsWith('on')||['data-ack','data-close'].includes(attr.name)) n.removeAttribute(attr.name);
  }
  return copy;
}

export function paintDashboard(el,{t:filmTime,script,dashboard,history,vision:v}) {
  const t=deliveryTime(filmTime,script);
  const q=s=>el.querySelector(s),on=filmTime>=23&&t<36;
  el.style.visibility=on?'visible':'hidden';
  if(!on) return;
  const enter=ease(phase(filmTime,23,23.7)),reframe=ease(phase(t,29,30.9));
  el.style.opacity=String(enter*(1-ease(phase(t,35.65,36))));
  q('.monitor-space').style.left=mix(1010,770,reframe)+'px';
  q('.monitor-space').style.top=mix(340,380,reframe)+(1-enter)*40+'px';
  q('.monitor-device').style.transform=`scale(${mix(1,.82,reframe)}) rotateY(${mix(-8,3,ease(phase(filmTime,23,33.9)))}deg) rotateX(1deg)`;
  q('.monitor-caption').style.left=mix(1010,770,reframe)+'px';
  q('.monitor-caption').style.top='930px';
  q('.monitor-caption').style.width=mix(790,648,reframe)+'px';
  q('.monitor-caption').textContent=t<31.8?'Live dashboard':'Dashboard alerted';
  q('.monitor-brand small i').style.opacity=String(.6+.4*Math.cos(t*Math.PI*2)**2);

  const nativeRows=[...document.querySelectorAll('#channelGroups .chan-row')];
  const rows=['vibration_rms','temperature','belt_speed'].map(key=>{
    const label=dashboard.channels[key].label;
    const native=nativeRows.find(n=>n.querySelector('.chan-name').firstChild.textContent.trim()===label);
    if(!native) throw new Error('Dashboard reading missing: '+key);
    const copy=readOnlyCopy(native);copy.dataset.channel=key;return copy;
  });
  q('.monitor-channels').replaceChildren(...rows);
  const points=history.map((s,i)=>[8+i/(history.length-1)*684,108-s.vibration_rms/1.1*92]);
  const limitY=108-.35/1.1*92;
  q('.monitor-history svg').innerHTML=`<path d="M8 ${limitY}H692" stroke="#9e7953" stroke-dasharray="5 7"/>
    <text x="8" y="${limitY-8}" font-size="13" fill="#b5a18a">0.35 g limit</text>
    <path d="${points.map(([x,y],i)=>(i?'L':'M')+x+' '+y).join(' ')}" fill="none" stroke="#58dfca" stroke-width="3"/>
    <circle cx="692" cy="${points.at(-1)[1]}" r="4" fill="#58dfca"/>
    <text x="8" y="125" font-size="12" fill="#8faab9">8 seconds ago</text><text x="661" y="125" font-size="12" fill="#8faab9">now</text>`;
  q('.monitor-gate').textContent=!v.accepted?'Joint vision · waiting for steady speed'
    :'Joint '+v.jointId+' · open area '+v.area.toFixed(4)+' W² / '+v.limit.toFixed(4)+' W² limit';

  // Fade the chart out completely before the alarm enters. A crossfade
  // superimposes two dense text panels and becomes unreadable on a projector.
  const historyOpacity=1-ease(phase(t,31.4,31.6));
  const arrival=ease(phase(t,31.62,31.95));
  q('.monitor-history').style.opacity=String(historyOpacity);
  q('.monitor-history').style.visibility=historyOpacity===0?'hidden':'inherit';
  q('.monitor-alarm').style.opacity=String(arrival);
  q('.monitor-alarm').style.visibility=arrival===0?'hidden':'inherit';
  q('.monitor-alarm').style.transform=`translateY(${(1-arrival)*18}px)`;
  q('.monitor-alarm-tab').dataset.active=String(arrival>0);
  const alarm=dashboard.alarms.find(a=>a.joint_id===v.jointId);
  const native=alarm?document.querySelector(`#alarmList [data-ack="${alarm.id}"]`)?.closest('.alarm'):null;
  if(native) {
    const copy=readOnlyCopy(native);
    // Keep the actual rule title and measured evidence. Detailed maintenance
    // guidance and action controls belong in the operator UI, not this insert.
    for(const n of copy.querySelectorAll('.alarm-meta')) if(n.textContent.startsWith('Opened ')) n.remove();
    for(const n of copy.querySelectorAll('.alarm-action,.alarm-actions,.alarm-peak')) n.remove();
    q('.monitor-alarm-content').replaceChildren(copy);
  } else q('.monitor-alarm-content').replaceChildren();
}
