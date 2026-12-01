// Capture the real production dashboard with unchanged UI and recorded pilot telemetry.
import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const out=join(dirname(fileURLToPath(import.meta.url)),'assets');
const base=process.argv[2]??'http://127.0.0.1:8813';
const browser=await chromium.launch({channel:'chrome',args:['--force-color-profile=srgb']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1080},deviceScaleFactor:2});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>parseInt(document.querySelector('#summaryChannels').textContent)>0);
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:join(out,'dashboard-overview.png')});
  // Ordinary scrolling selects the data workspace without restyling or rewriting it.
  await page.locator('#trendChannel').selectOption('vibration_rms');
  await page.locator('#trendWindow').selectOption('5');
  await page.locator('#componentFilter').selectOption('instrumented');
  await page.locator('a[href="#trends"]').first().click();
  await page.waitForFunction(()=>document.querySelector('#mlStatus').textContent==='Within baseline range',null,{timeout:60000});
  await page.waitForTimeout(600);
  await page.screenshot({path:join(out,'dashboard-readings.png')});
  const snapshot=await (await page.request.get(base+'/api/state')).json();
  await writeFile(join(out,'dashboard-capture.json'),JSON.stringify({capturedAt:new Date().toISOString(),url:base,source:'real dashboard, recorded pilot segment S005 at 1x',viewport:{width:1440,height:1080},site:snapshot.server.siteLabel,conveyors:snapshot.conveyors.map(c=>({id:c.id,risk:c.risk,playback:c.playback,channels:c.channels,ml:c.ml,alarmCount:c.alarms.length})),pageErrors:errors},null,2));
  if(errors.length)throw Error(errors.join('\n'));
  console.log('Real dashboard captured in overview and data workspace; no page errors');
}finally{await browser.close();}
