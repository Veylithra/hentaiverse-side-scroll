'use strict';
// Exercise the built script in a clean Chromium profile with only local files.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const file=fs.readdirSync(path.join(root,'src')).find(n=>n.endsWith('.user.js'));
const cb=file.includes('Card-Battle'),prefix=cb?'hvcb':'hvss';
const total=cb?6:36, requests=cb?9:36;
const fake='<div id="ctrl-widget" style="position:fixed;right:0;top:0"><div>Active: <button id="mode" onclick="window.trace.push(this.id);setTimeout(()=>this.textContent=this.textContent===&quot;Manual&quot;?&quot;Auto&quot;:&quot;Manual&quot;,window.lag)">Manual</button></div><div>Network delay: 498</div><div>Battle style: Staff</div></div>';
const battle=fake+'<div id="battle_left">'+['attack','defend','skill','focus','items','spirit'].map(c=>'<button id="ckey_'+c+'" onclick="window.trace.push(this.id)">'+c+'</button>').join('')+'</div><main id="battle_main">Round 1 / 20<div id="battle_right">'+Array.from({length:8},(_,i)=>`<div onclick="window.trace.push(this.id)" class="btm1" id="mkey_${i+1}"><div class="btm3"><div>Goblin ${i}</div></div></div>`).join('')+'</div><table id="textlog"><tbody></tbody></table></main>';
let data=fs.readFileSync(path.join(root,'dist',file),'utf8');
for(const [name,k] of [['readBattleState','read'],['sync','sync'],['liftJpx','lift']]){
  data=data.replace(new RegExp('  function '+name+'[(][^)]*[)] *[{]'),fn=>fn+' if(window.stats)window.stats.'+k+'=(window.stats.'+k+'||0)+1;');
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try{
  const page=await browser.newPage({hasTouch:true,isMobile:true,deviceScaleFactor:2,viewport:{width:390,height:844}});
  page.setDefaultTimeout(7000);
  const errors=[], urls=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.message)});
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='hentaiverse.org')return route.fulfill({contentType:'text/html',body:battle});
    if(u.hostname!=='raw.githubusercontent.com')return route.abort();
    const [repo,p]=u.pathname.slice(1).split('/main/');
    if(repo!=='Veylithra/hentaiverse-'+(cb?'card-battle':'side-scroll') || p.includes('..') || !/^(dist\/packs\/|assets\/(cardfx|bgm)\/)/.test(p)) {errors.push('unexpected '+u);return route.abort();}
    urls.push(p);
    const body=fs.readFileSync(path.join(root,p));
    await new Promise(resolve=>setTimeout(resolve,50));
    return route.fulfill({body,headers:{'access-control-allow-origin':'*'}});
  });
  await page.goto('https://hentaiverse.org/battle');
  await page.addScriptTag({content:data});
  await page.waitForSelector('#'+prefix+'-overlay iframe');
  const f=page.frames()[1];
  await f.waitForFunction(n=>document.querySelector('#res-status')?.textContent.includes(n+'/'+n),total);
  await f.waitForFunction(cb=>document.querySelector('#hero-art').naturalWidth>0 &&
    [...document.querySelectorAll(cb?'#foes .foe img':'.enemy-art')].filter(i=>i.naturalWidth).length===8,cb);
  assert.equal(urls.length,requests);assert.equal(new Set(urls).size,requests);

  await f.evaluate(()=>{document.querySelector('#sound-hint').hidden=true;});
  await page.waitForTimeout(cb?2100:2800);
  const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:5});
  await page.evaluate(()=>{
   window.trace=[];window.lag=0;window.clock=()=>performance.timeOrigin+performance.now();
   const mode=document.getElementById('mode');
   for(const e of ['pointerdown','touchend','click']) mode.addEventListener(e,()=>window.stats[e]=clock(),true);
   new MutationObserver(()=>window.stats.native=clock()).observe(mode,{childList:true,characterData:true,subtree:true});
  });
  await f.evaluate(()=>{
   const now=()=>performance.timeOrigin+performance.now();
   const origAudio=unlockAudio;
   unlockAudio=function(...args){const t=performance.now();const result=origAudio(...args);if(window.v)window.v.audio.push(Math.round(performance.now()-t));return result};
   const origState=applyState;
   applyState=function(...args){if(window.v)v.states++;return origState(...args)};
   new MutationObserver(()=>{if(window.v){v.text=now();v.mode=document.querySelector('#jpx-mode').textContent}}).observe(document.querySelector('#jpx-mode'),{subtree:true,childList:true,characterData:true});
   new MutationObserver(()=>{if(window.v&&!v.press&&document.querySelector('#jpx-main').classList.contains('pressed'))v.press=now()}).observe(document.querySelector('#jpx-main'),{attributes:true});
   let last=now();
   function frame(){const t=now();if(window.v)v.max=Math.max(v.max,Math.round(t-last));last=t;requestAnimationFrame(frame)}frame();
  });
  const results=[];
  for(let i=0;i<6;i++){
    const rect=await f.locator('#jpx-main').boundingBox();
    await f.evaluate(()=>window.v={max:0,states:0,audio:[]});
    await page.evaluate(i=>{window.stats={};window.lag=i===4?520:0},i);
    await page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2);
    await f.waitForFunction(i=>window.v.mode===(i%2?'MANUAL':'AUTO'),i,{timeout:2400});
    await page.waitForTimeout(800);
    const {s,clicks}=await page.evaluate(()=>({s:window.stats,clicks:window.trace.length}));
    const v=await f.evaluate(()=>window.v);
    const r={i,clicks,mode:v.mode,click:Math.round(s.click-s.pointerdown),native:Math.round(s.native-s.click),press:Math.round(v.press-s.pointerdown),ui:Math.round(v.text-s.native),max:v.max,audio:v.audio,states:v.states,reads:s.read||0,sync:s.sync||0,lift:s.lift||0};
    console.log(prefix,JSON.stringify(r));results.push(r);
    assert.equal(clicks,i+1);assert.equal(v.mode,i%2?'MANUAL':'AUTO');
  }
  assert(results.every(r=>Number.isFinite(r.ui)&&Number.isFinite(r.press)),'Missing pointer feedback or a native mode change');
  assert(results.reduce((n,r)=>n+r.reads,0)<=8,'Taps triggered redundant full battle scans');
  assert(results.reduce((n,r)=>n+r.states,0)<=4,'Mode updates redrew the entire UI');
  assert(await f.evaluate(()=>audio?.state==='running'),'Native taps must still unlock sound');
  // A widget-only style change must still update the selected hero.
  await page.evaluate(()=>document.querySelector('#ctrl-widget').lastElementChild.textContent='Battle style: Fire Mage');
  await f.waitForFunction(()=>document.querySelector('#hero-name')?.textContent.includes('불') || document.querySelector('#hero-char')?.selectedOptions[0]?.textContent.includes('불'));
  // A status update and a real round change in one batch must both be applied.
  await page.evaluate(()=>{
    document.querySelector('#mode').textContent='Auto';
    document.querySelector('#battle_main').firstChild.data='Round 2 / 20';
  });
  await f.waitForFunction(()=>lastRound===2 && document.querySelector('#jpx-mode').textContent==='AUTO');
  assert.deepEqual(errors,[]);
  if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(results,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
