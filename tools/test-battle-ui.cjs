'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const file=fs.readdirSync(path.join(root,'src')).find(n=>n.endsWith('.user.js'));
const cb=file.includes('Card-Battle'),prefix=cb?'hvcb':'hvss';
const script=fs.readFileSync(path.join(root,'dist',file),'utf8');
const battle='<main id="battle_main">Round 1 / 20<div id="ctrl-widget" style="position:fixed">Active: <button id="mode">Manual</button></div><div id="pane_quickbar">'+Array.from({length:6},(_,i)=>'<div class="btqs" onclick="window.hits.push('+i+')"><img src="/icons/'+i+'.png" class="btqi" title="slot'+i+'"></div>').join('')+'</div><div id="battle_right"><div class="btm1" id="mkey_1"><div class="btm3"><div>Goblin</div></div></div></div><div id="btcp" hidden onclick="window.hits.push(this.innerText);this.hidden=true"></div><table id="textlog"><tbody></tbody></table></main>';
const failures=[];
// Set HVS_PEER to the other repository to exercise real side-by-side installation.
async function pair(browser,peer){
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(3000);
 try{
  const peerFile=fs.readdirSync(path.join(peer,'src')).find(n=>n.endsWith('.user.js'));
  assert.notEqual(file,peerFile);
  const other=fs.readFileSync(path.join(peer,'dist',peerFile),'utf8');
  await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({body:battle,contentType:'text/html'}):route.abort());
  await page.goto('https://hentaiverse.org/battle');
  await page.addScriptTag({content:script});
  await page.addScriptTag({content:other});
  await page.waitForSelector('iframe');
  await page.waitForTimeout(400);
  const first=await page.locator('iframe').evaluate(el=>el.parentNode.id);
  const close=async()=>{
   await page.frames()[1].locator('#close-button').tap();
   await page.waitForTimeout(1700);
   assert.equal(await page.locator('iframe').count(),0,'unexpected switch after dismiss');
  };
  const slots=await page.locator('#hvss-launcher button,#hvcb-launcher button').evaluateAll(bs=>bs.map(b=>{
   const r=b.getBoundingClientRect();return [b.parentNode.id,r.top,r.bottom];
  }));
  console.log('paired',first,slots);
  assert.equal(slots.length,2);
  await close();
  assert(slots[0][2]<=slots[1][1]||slots[1][2]<=slots[0][1]);
  for(const id of ['hvcb','hvss']){
   await page.locator('#'+id+'-launcher button').tap();
   await page.waitForSelector('#'+id+'-overlay iframe');
   assert.equal(await page.locator('iframe').count(),1);
   await close();
  }
  console.log('paired launch and close OK');
 }finally{await page.close()}
}
async function check(browser,width,height){
 const touch=width<1000,tag=prefix+' '+width;
 const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
 page.setDefaultTimeout(2000);
 page.on('pageerror',e=>failures.push(tag+' '+e.message));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(route.request().isNavigationRequest())return route.fulfill({contentType:'text/html',body:battle});
  if(u.hostname==='hentaiverse.org'&&u.pathname.startsWith('/icons/'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="orange"/></svg>'});
  if(u.hostname!=='raw.githubusercontent.com')return route.abort();
  const rel=u.pathname.split('/main/')[1];
  if(!rel||!/^((dist\/packs|assets\/(cardfx|bgm))\/)[\w.\/-]+$/.test(rel)||rel.includes('..'))return route.abort();
  return route.fulfill({body:fs.readFileSync(path.join(root,rel)),headers:{'access-control-allow-origin':'*'}});
 });
 let f,step='',ok=0;
 const L=q=>f.locator(q);
 const wait=ms=>page.waitForTimeout(ms);
 async function open(first){
  if(first){
   await page.goto('https://hentaiverse.org/battle');
   await page.evaluate(()=>{window.hits=[];window.calls=[];
    window.addEventListener('message',e=>{
     if(e.data?.type==='hv-side-scroll:quick'&&window.cooldown){
      document.querySelectorAll('.btqs')[window.cooldown-1].setAttribute('aria-disabled','true');
      window.cooldown=0;
     }
    });
    window.addEventListener('message',e=>{if(e.data?.type?.startsWith('hv-side-scroll:'))calls.push([e.data.type.slice(15),e.data.key,e.data.value]);})});
   await page.addScriptTag({content:script});
  }else await page.locator('#'+prefix+'-launcher button')[touch?'tap':'click']();
  await page.waitForSelector('iframe');
  f=page.frames()[1];
  await f.waitForFunction(n=>document.querySelector('#res-status')?.textContent.includes(n+'/'+n),cb?6:36,{timeout:7000});
  await wait(220);
 }
 async function press(q,position){
  step=q;
  const loc=L(q);
  await loc[touch?'tap':'click'](position?{position}:{});await wait(60);ok++;
 }
 const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),prefix+'-settings-v1:persistent');
 async function verify(key,value){
  const state=await saved();
  assert.equal(state?.[key],value,step+' '+key+' '+state?.[key]+' expected '+value);
 }
 async function choose(q,key){
  step=q;
  const other=await L(q).evaluate(el=>[...el.options].find(o=>!o.hidden&&!o.disabled&&o.value!==el.value)?.value);
  assert(other,'no alternative for '+q);
  await L(q).selectOption(other);await wait(80);await verify(key,other);ok++;
 }
 async function run(name,fn){
  step=name;
  try{await fn();console.log(tag,name,'OK')}
  catch(e){
   const info=tag+' '+name+' '+step+' '+e.message.split('\n').slice(0,3).join(' ');
   failures.push(info);console.log('FAILED',info);
   if(process.env.SHOTS)await page.screenshot({path:prefix+width+name+'.jpg',quality:85}).catch(()=>{});
  }
 }
 async function settings(){if(!await L('#settings-panel').isVisible())await press('#settings-button')}
 async function hide(){if(await L('#settings-panel').isVisible())await press('#settings-heading button')}
 try{
  await open(true);
  await run('audio',async()=>{
   if(await L('#sound-hint').isVisible()){
    const box=await L('#sound-hint').boundingBox();
    const input=touch?page.touchscreen:page.mouse;
    await input[touch?'tap':'click'](box.x+box.width/2,box.y+box.height/2);ok++;
    await L('#sound-hint').waitFor({state:'hidden'});await wait(100);
    assert.deepEqual(await page.evaluate(()=>hits),[],'sound hint activated a slot');
   }
   for(const v of [false,true]){await press('#sound-toggle');await verify('sound',v)}
   for(const v of [0,.5]){await press('#bgm-toggle');await verify('bgm',v)}
  });
  await run('quick',async()=>{
   assert.equal(await L('#quickbar button').count(),6);
   for(const n of [1,6,3,2,4,5])await press('#quickbar button:nth-child('+n+')');
   assert.deepEqual(await page.evaluate(()=>hits),[0,5,2,1,3,4]);
  });
  await run('slotChange',async()=>{
   // Simulate the previous slot going on cooldown while the tap is in flight.
   await page.evaluate(()=>{window.hits=[];window.cooldown=1});
   await press('#quickbar button:nth-child(3)');
   await f.waitForFunction(()=>document.querySelectorAll('#quickbar button').length===5);
   assert.deepEqual(await page.evaluate(()=>hits),[2],'tap went to a different slot');
   await press('#quickbar button:first-child');
   assert.deepEqual(await page.evaluate(()=>hits),[2,1]);
   await page.evaluate(()=>window.cooldown=2);
   await press('#quickbar button:first-child');
   await f.waitForFunction(()=>document.querySelectorAll('#quickbar button').length===4);
   assert.deepEqual(await page.evaluate(()=>hits),[2,1],'disabled slot must not activate a neighbor');
  });
  if(process.env.QUICK_ONLY)return;
  await run('deco',async()=>{
   const deco=await L('#deco-button').isVisible();
   if(deco)await press('#deco-button');
   if(deco&&!cb)assert(await L('#actions').isHidden(),'Dock overlaps portrait size controls');
   if(!cb)await choose('#hero-style','heroStyle');
   await choose('#hero-char','heroChar');
   if(!cb)for(const key of ['heroScale','monsterScale'])for(const n of [10,-10]){
    await press('[data-key="'+key+'"] [data-d="'+n+'"]');await verify(key,n>0?1.1:1);
   }
   if(deco&&!cb){
    await press('#deco-button');
    assert(await L('#actions').isVisible(),'Dock did not return after closing appearance');
   }
   for(const m of ['cave','ruins','forest','auto']){
    await press('[data-map="'+m+'"]');await verify('map',m);
    assert.equal(await page.evaluate(m=>calls.filter(c=>c[1]==='map'&&c[2]===m).length,m),1);
   }
   if(deco&&cb)await press('#deco-button');
  });
  await run('settings',async()=>{
   await settings();
   await choose('#sound-pack','soundPack');
   for(const v of [false,true]){await press('#hit-voice');await verify('hitVoice',v)}
   const range=async(q,key)=>{
    await L(q).scrollIntoViewIfNeeded();
    const r=await L(q).boundingBox();
    await press(q,{x:r.width*.76,y:r.height/2});
    const val=+await L(q).inputValue()/100;
    assert(val>(key==='bgm'?.5:1));await verify(key,val);
   };
   await range('#bgm-vol','bgm');
   if(cb){
    await press('#cutin-toggle');assert(!await L('#cutin-toggle').isChecked());
    for(const v of [1,2,0]){
     await press('[data-l="'+v+'"]');
     assert.equal(await f.evaluate(()=>FXP.level),v);
    }
    await press('#settings-close');
   }else{
    await range('#monster-scale','monsterScale');await range('#hero-scale','heroScale');
    for(const v of ['quality','performance']){await press('[data-q="'+v+'"]');await verify('quality',v)}
    await press('#settings-reset');
    for(const [k,v] of Object.entries({heroScale:1,monsterScale:1,quality:'quality',bgm:.5}))await verify(k,v);
    assert.equal(await L('#bgm-vol').inputValue(),'50');
    await hide();
   }
   assert(!await L('#settings-panel').isVisible());
  });
  await run('reopen',async()=>{
   await hide();await press('#close-button');
   await page.waitForSelector('iframe',{state:'detached'});
   await open(false);
   await settings();
   if(cb)assert.deepEqual(await f.evaluate(()=>[FXP.level,document.querySelector('#cutin-toggle').checked]),[0,false]);
   await hide();
  });
  await hide();
  await run('hiddenResult',async()=>{
   await page.evaluate(()=>{const b=document.querySelector('#btcp');b.style.visibility='hidden';b.innerText='You win';b.hidden=false});
   await wait(280);
   const visible=await L('#result').isVisible();
   await page.evaluate(()=>{const b=document.querySelector('#btcp');b.hidden=true;b.style.visibility=''});
   await wait(160);assert(!visible,'hidden native result blocked controls');
  });
  for(const kind of ['next','native','finish']){
   await run(kind,async()=>{
    await page.evaluate(kind=>{window.hits=[];const box=document.querySelector('#btcp');box.innerText=kind==='next'?'Next Round':'You win';box.hidden=false},kind);
    await L('#result').waitFor({state:'visible'});
    await press(kind==='native'?'#result-native':'#result-close');
    if(kind==='next')await L('#result').waitFor({state:'hidden'});
    else await page.waitForSelector('iframe',{state:'detached'});
    assert.deepEqual(await page.evaluate(()=>hits),kind==='native'?[]:[kind==='next'?'Next Round':'You win']);
    if(kind!=='next'){
      if(kind==='native')await page.evaluate(()=>document.querySelector('#btcp').hidden=true);
      if(kind==='native'){
       await page.waitForSelector('iframe',{timeout:3500});f=page.frames()[1];
       await f.waitForSelector('#settings-button');await wait(300);
      }else await open(false);
    }
   });
  }
  for(const q of ['#refresh-button','#settings-refresh']){
   await run(q.slice(1),async()=>{
    if(q==='#refresh-button'&&!await L(q).isVisible()&&!cb&&height>width)return;
    if(q==='#settings-refresh'){if(!cb&&width>height)return;await settings();}
    const reload=page.waitForEvent('framenavigated',{predicate:z=>z===page.mainFrame(),timeout:3000}).catch(()=>null);
    await L(q)[touch?'tap':'click']();assert(await reload,'no navigation');ok++;
    if(q==='#refresh-button')await open(true);
   });
  }
  console.log(tag,'operations',ok);
 }finally{await page.close()}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try{if(process.env.HVS_PEER)await pair(browser,process.env.HVS_PEER);if(!process.env.PAIR_ONLY)for(const [w,h] of (process.env.QUICK_ONLY?[[390,844]]:[[390,844],[844,390],[1280,720]]))await check(browser,w,h)}
 finally{await browser.close()}
 assert.deepEqual(failures,[]);
})().catch(e=>{console.error(e.message.slice(0,420));process.exitCode=1});
