// Render existing project assets. The local gateway must have relay disabled.
import {chromium} from 'playwright';
import {writeFile,readFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const out=join(dirname(fileURLToPath(import.meta.url)),'assets');
const base=process.argv[2]??'http://127.0.0.1:8813';
const browser=await chromium.launch({channel:'chrome',args:['--force-color-profile=srgb']});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(base+'/?demo=1&capture=1',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__pravaahDemo?.ready);
  await page.addStyleTag({content:`html,body.demo-mode{background:#fff!important}body.demo-mode::before{display:none!important}.film{display:none!important}`});
  await page.evaluate(()=>window.__pravaahDemo.renderAt(0));
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const crop={x:400,y:280,width:1060,height:560};
  const anchors=await page.evaluate(()=>window.__pravaahDemo.anchors());
  await page.screenshot({path:join(out,'conveyor.png'),clip:crop});
  await writeFile(join(out,'anchors.json'),JSON.stringify({crop,anchors},null,2));

  await page.evaluate(()=>window.__pravaahDemo.renderAt(13));
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.screenshot({path:join(out,'inspection.png'),clip:{x:290,y:330,width:830,height:520}});

  await page.evaluate(()=>window.__pravaahDemo.renderAt(38));
  const html=await page.evaluate(()=>Object.fromEntries(['gateway','monitor','phone'].map(key=>[key,document.querySelector('.'+key+'-space').outerHTML])));
  const [css,appCss]=await Promise.all(['web/demo-mode.css','web/style.css'].map(p=>readFile(p,'utf8')));
  const assetPage=await browser.newPage({viewport:{width:1020,height:720},deviceScaleFactor:2});
  for(const key of ['gateway','monitor','phone']){
    const shape=key==='gateway'?{w:480,h:330,left:145,top:90,transform:'scale(1.25) rotateX(-16deg) rotateY(-23deg) rotateZ(-3deg)'}
      :key==='monitor'?{w:1010,h:730,left:110,top:60,transform:'scale(1) rotateY(-7deg) rotateX(1deg)'}
      :{w:510,h:740,left:90,top:70,transform:'scale(1) rotateX(2deg) rotateY(-9deg) rotateZ(-2deg)'};
    await assetPage.setViewportSize({width:shape.w,height:shape.h});
    await assetPage.setContent(`<base href="${base}/"><style>${appCss}\n${css}\nhtml,body{margin:0;background:transparent!important;width:100%;height:100%;overflow:hidden}.film{position:relative;width:100%;height:100%;inset:auto;color:#edf4f6}.film .${key}-space{visibility:visible!important;opacity:1!important;left:${shape.left}px!important;top:${shape.top}px!important}.film .${key}-device{transform:${shape.transform}!important}.phone-notification{box-shadow:0 10px 16px #0002!important}</style><div class="film">${html[key]}</div>`);
    await assetPage.evaluate(()=>document.fonts.ready);
    await assetPage.screenshot({path:join(out,key+'.png'),omitBackground:true});
    console.log('Captured existing '+key+' asset');
  }
  if(errors.length)throw Error(errors.join('\n'));
  console.log('Conveyor, inspection station and device imagery captured; no page errors');
}finally{await browser.close();}
