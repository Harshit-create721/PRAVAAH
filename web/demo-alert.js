// Dimensional motion graphics for the labelled film, not live delivery UI.
// Separate CSS 3D surfaces give the phone/gateway real perspective and depth.
const phase=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)));
const ease=p=>p*p*(3-2*p);
const mix=(a,b,p)=>a+(b-a)*p;
const curve=(a,b,c,d,p)=>a.map((v,i)=>(1-p)**3*v+3*(1-p)**2*p*b[i]+3*(1-p)*p*p*c[i]+p**3*d[i]);
const path=([a,b,c,d])=>`M${a} C${b} ${c} ${d}`;

// Keep the spatial choreography consistent when the narration slot changes.
// Its original 29–36 design clock is mapped onto the current action scene.
export function deliveryTime(t,script) {
  const shot=script.scenes.find(s=>s.id==='alert');
  return 29+(t-shot.t0)*7/(shot.t1-shot.t0);
}

export function alertMarkup() {
  return `<section class="film-action">
    <svg class="alert-route" viewBox="0 0 1920 1080" aria-hidden="true"></svg>
    <div class="alert-source"><div class="source-ring"></div><div class="source-core">!</div></div>
    <div class="gateway-space"><div class="gateway-device">
      <div class="gateway-back"></div><div class="gateway-side"></div><div class="gateway-top"></div>
      <div class="gateway-front"><div class="gateway-led"></div><b>PRAVAAH</b><span>LOCAL GATEWAY</span><div class="gateway-slots"></div></div>
    </div></div>
    <div class="gateway-caption">Alert generated</div>
    <div class="phone-space"><div class="phone-device">
      <div class="phone-back"></div><div class="phone-edge"></div><div class="phone-top-edge"></div><div class="phone-button"></div>
      <div class="phone-front"><div class="phone-screen">
        <div class="phone-speaker"></div>
        <div class="phone-brand">PRAVAAH<span>OPERATOR’S PHONE</span></div>
        <div class="phone-monitor"><i></i> Monitoring active</div>
        <div class="phone-notification">
          <div class="notification-app"><b>PRAVAAH</b><span>now</span></div>
          <div class="notification-title">Urgent inspection</div>
          <div class="notification-message"></div>
          <div class="notification-metric"></div>
          <div class="notification-open">Tap to open alarm <span>→</span></div>
        </div>
        <div class="notification-response">Awaiting acknowledgement</div><div class="phone-home"></div>
      </div></div>
    </div></div>
    <div class="phone-caption">Operator notified</div>
  </section>`;
}

export function paintAlert(el,{t:filmTime,vision:v,script},api,anchors) {
  const t=deliveryTime(filmTime,script);
  const q=s=>el.querySelector(s), on=t>=29&&t<36;
  el.style.visibility=on?'visible':'hidden';
  if(!on) return;
  const enter=ease(phase(t,29,29.5)), exit=1-ease(phase(t,35.65,36));
  el.style.opacity=String(enter*exit);
  const birth=ease(phase(t,29,29.65));
  const arrive=ease(phase(t,29.7,30.8));
  const turn=ease(phase(t,30.6,32.65));
  const delivered=phase(t,32.4,32.9);
  const haptic=delivered>0&&delivered<1?Math.sin(delivered*Math.PI*4)*(1-delivered)*1.2:0;
  q('.phone-device').style.transform=`translate3d(${mix(90,0,arrive)}px,${mix(42,0,arrive)}px,0) scale(.88) rotateX(${mix(9,2,turn)}deg) rotateY(${mix(-58,-9,turn)}deg) rotateZ(${mix(7,-2,turn)+haptic}deg)`;
  q('.phone-space').style.opacity=String(arrive);
  q('.gateway-device').style.transform=`translateY(${(1-birth)*25}px) scale(.75) rotateX(-16deg) rotateY(${mix(-36,-23,ease(phase(t,29,32)))}deg) rotateZ(-3deg)`;
  q('.gateway-space').style.opacity=String(birth);
  q('.gateway-led').dataset.lit=String(t>=31.1);
  q('.gateway-caption').style.opacity=String(ease(phase(t,30.7,31.25)));
  const notify=ease(phase(t,32.35,32.8));
  q('.phone-notification').style.opacity=String(notify);
  q('.phone-notification').style.visibility=notify>0?'inherit':'hidden';
  q('.phone-notification').style.transform=`translate3d(0,${mix(-34,0,notify)}px,${mix(65,18,notify)}px)`;
  q('.notification-response').style.opacity=String(ease(phase(t,33,33.4)));
  q('.phone-caption').style.opacity=String(ease(phase(t,32.4,32.9)));
  q('.notification-message').textContent='CV-01 · Inspect '+v.jointId;
  q('.notification-metric').textContent='Area '+v.area.toFixed(4)+' W²\nLimit '+v.limit.toFixed(4)+' W²';

  const source=api.project(anchors.camera).slice(0,2);
  q('.alert-source').style.left=source[0]+'px';q('.alert-source').style.top=source[1]+'px';
  const ring=phase(t,29,30.25);
  q('.source-ring').style.transform=`translate(-50%,-50%) scale(${mix(.4,2.5,ring)})`;
  q('.source-ring').style.opacity=String((1-ring)*.85);
  q('.source-core').style.transform=`translate(-50%,-50%) scale(${mix(.4,1,birth)})`;
  // Both endpoints follow their screens as the devices move. The phone's
  // route runs below the monitor to keep the dashboard readable.
  const screen=q('.phone-front').getBoundingClientRect();
  const monitor=document.querySelector('.monitor-front').getBoundingClientRect();
  const hub=q('.gateway-front').getBoundingClientRect();
  const gateway=[hub.right-8,hub.top+hub.height*.5], target=[screen.left+12,screen.top+screen.height*.48];
  const dashTarget=[monitor.left+16,monitor.top+monitor.height*.62];
  const first=[source,[source[0]+20,source[1]+100],[gateway[0]-80,gateway[1]-80],gateway];
  const second=[gateway,[850,920],[target[0]-100,920],target];
  const branch=[gateway,[680,815],[dashTarget[0]-65,dashTarget[1]+20],dashTarget];
  const p1=ease(phase(t,29.65,31.1)),p2=ease(phase(t,31.25,32.4));
  const p3=ease(phase(t,31.25,31.75));
  const packet=t<31.1?curve(...first,p1):curve(...second,p2);
  const dashPacket=curve(...branch,p3);
  const signal=t>=29.65&&t<32.4;
  const pulse=p=>`<circle cx="${p[0]}" cy="${p[1]}" r="17" fill="#f0b56d" opacity=".12"/><circle cx="${p[0]}" cy="${p[1]}" r="7" fill="#ffe0ab"/>`;
  q('.alert-route').innerHTML=[first,second,branch].map((pts,i)=>`<path d="${path(pts)}" fill="none" stroke="#50616b" stroke-width="2" stroke-dasharray="3 9" opacity=".45"/>
    <path d="${path(pts)}" fill="none" stroke="#f0b56d" stroke-width="3" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${1-[p1,p2,p3][i]}" opacity=".85"/>`).join('')+
    (signal?pulse(packet):'')+(t>=31.25&&t<31.75?pulse(dashPacket):'');
}
