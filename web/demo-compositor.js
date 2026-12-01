// A spatially matched dissolve: render the complete and isolated station
// with the SAME camera and belt phase, then blend their actual WebGL renders.
// No frozen-frame zoom, per-face transparency, or one-frame geometry removal.
export function createContextDissolve(source) {
  const layer=document.createElement('canvas');
  layer.className='demo-context-dissolve';
  layer.setAttribute('aria-hidden','true');
  layer.hidden=true;
  document.body.append(layer);
  const ctx=layer.getContext('2d');
  return (draw,mix)=>{
    layer.dataset.mix=String(mix);
    if(mix<=0 || mix>=1) {
      layer.hidden=true;
      draw(mix>=1);
      return;
    }
    draw(false);
    const rect=source.getBoundingClientRect();
    if(layer.width!==source.width || layer.height!==source.height) {
      layer.width=source.width;layer.height=source.height;
    }
    ctx.clearRect(0,0,layer.width,layer.height);
    // Copy immediately, before the WebGL drawing buffer can be discarded.
    ctx.drawImage(source,0,0);
    layer.style.left=rect.x+'px';layer.style.top=rect.y+'px';
    layer.style.width=rect.width+'px';layer.style.height=rect.height+'px';
    layer.style.opacity=String(1-mix);
    layer.hidden=false;
    draw(true);
  };
}
