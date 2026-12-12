'use strict';
// Exercise the built script in a clean Chromium profile with only local files.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const file=fs.readdirSync(path.join(root,'src')).find(n=>n.endsWith('.user.js'));
const cb=file.includes('Card-Battle'),prefix=cb?'hvcb':'hvss';
const total=cb?6:36, requests=cb?9:36;
const battle='<main id="battle_main">Round 1 / 20<div id="battle_right">'+Array.from({length:8},(_,i)=>`<div class="btm1" id="mkey_${i+1}"><div class="btm3"><div>Goblin ${i}</div></div></div>`).join('')+'</div><table id="textlog"><tbody></tbody></table></main>';
const data=fs.readFileSync(path.join(root,'dist',file),'utf8');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(7000);
  const errors=[], urls=[];
  let fail=false;
  page.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.message)});
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='hentaiverse.org')return route.fulfill({contentType:'text/html',body:u.pathname==='/home'?'<main>Home</main>':battle});
    if(u.hostname!=='raw.githubusercontent.com')return route.abort();
    const [repo,p]=u.pathname.slice(1).split('/main/');
    if(repo!=='Veylithra/hentaiverse-'+(cb?'card-battle':'side-scroll') || !/^(dist\/packs\/|assets\/(cardfx|bgm)\/)/.test(p)) {errors.push('unexpected '+u);return route.abort();}
    urls.push(p);
    if (fail && p.includes('sfx-v1'))return route.abort();
    const body=fs.readFileSync(path.join(root,p));
    await new Promise(resolve=>setTimeout(resolve,50));
    return route.fulfill({body,headers:{'access-control-allow-origin':'*'}});
  });
  async function go(home=false){
    await page.goto('https://hentaiverse.org/'+(home?'home':'battle'));
    await page.evaluate(()=>window.t0=performance.now());
    await page.addScriptTag({content:data});
    if(home)return;
    await page.waitForSelector('#'+prefix+'-overlay iframe');
    const f=page.frames()[1];
    await f.waitForSelector('#res-status',{state:'attached'});
    return f;
  }
  async function done(f,n=total){
    await f.waitForFunction(n=>document.querySelector('#res-status')?.textContent.includes(n+'/'+n),n);
  }
  async function settings(f){
    await f.evaluate(()=>{document.querySelector('#sound-hint').hidden=true;document.querySelector('#settings-button').click();document.querySelector('#res-box').open=true;});
    await f.locator('#res-clear').waitFor({state:'visible'});
  }
  async function count(db,store='p',seed=false){
    return page.evaluate(([db,store,seed])=>new Promise((ok,no)=>{
      const r=indexedDB.open(db,1);r.onupgradeneeded=()=>r.result.createObjectStore(store);
      r.onsuccess=()=>{const t=r.result.transaction(store,'readwrite'),s=t.objectStore(store);
        if(seed)s.put('preserve','sentinel');const req=s.count(); t.oncomplete=()=>{r.result.close();ok(req.result)};t.onabort=no;};r.onerror=no;
    }),[db,store,seed]);
  }
  async function art(f){
    if(!cb){await f.waitForFunction(()=>document.querySelector("#hero-art").naturalWidth>0 && [...document.querySelectorAll(".enemy-art")].filter(i=>i.naturalWidth).length===8);return page.evaluate(()=>Math.round(performance.now()-window.t0));}
    await f.waitForFunction(()=>document.querySelector('#hero-art').naturalWidth>0 && [...document.querySelectorAll('#foes .foe img')].filter(im=>im.naturalWidth).length>=8);
    return page.evaluate(()=>Math.round(performance.now()-window.t0));
  }
  let f=await go();
  const cold=await art(f);
  await done(f);
  assert.equal(urls.length,requests);assert.equal(new Set(urls).size,requests);
  if(cb){
    assert.equal(await f.evaluate(()=>{const m={cardKey:'card-elite:elite-spike'};resolveAssets({monsters:[m]});return !!m.card&&m.card===CARDFX['o-dragonkin'];}),true);
    assert.equal(await f.locator('#hero-style, #herocard-toggle').count(),0);
    assert.equal(await f.locator('#hero-char option').count(),11);
  }
  console.log(prefix,'cold',cold,'ms, saved',await f.locator('#res-status').textContent(),urls.length,'requests');
  urls.length=0;
  f=await go(); const warm=await art(f); await done(f);
  assert.equal(urls.length,0);
  console.log('cached',warm,'ms, 0 requests');
  await settings(f);
  await f.evaluate(()=>{document.querySelector('#res-maps input[value="map-ruins"]').checked=false;});
  await f.locator('#res-keep').dblclick();
  await done(f,cb?5:8);
  f=await go();await done(f,cb?5:8);
  assert.equal(urls.length,0);
  await settings(f);
  const other=cb?'hvss-hero':'hvcb-cardfx';
  await count(other,'p',true);await count('hvss-voices','v',true);
  await f.locator('#res-clear').click();
  assert.equal(await count(prefix+'-assets'),cb?4:5);
  await f.locator('#res-clear').click();
  await page.frameLocator('iframe').locator('#res-resume').waitFor();
  for(const db of [prefix+'-assets',cb?'hvcb-cardfx':'hvss-hero'])assert.equal(await count(db),0);
  assert.equal(await count(other),1);assert.equal(await count('hvss-voices','v'),1);
  f=await go();await f.locator('#res-resume').waitFor();assert.equal(urls.length,0);
  await settings(f);
  fail=true;
  await f.locator('#res-reset').dblclick();
  await f.waitForFunction(()=>document.querySelector('#res-status').textContent.includes('다운로드 실패'));
  fail=false;urls.length=0;
  await f.locator('#res-resume').click();await done(f);
  assert.deepEqual(urls,['dist/packs/assets/sfx-v1.json']);
  await page.context().clearCookies();
  await page.evaluate(async()=>{localStorage.clear();for(const {name} of await indexedDB.databases())await new Promise(ok=>{indexedDB.deleteDatabase(name).onsuccess=ok;});});
  urls.length=0;
  await go(true);
  await page.waitForFunction(prefix=>localStorage.getItem(prefix+'-downloads-paused-ready:persistent'),prefix);
  assert.equal(urls.length,requests);
  urls.length=0;
  f=await go();const pre=await art(f);await done(f);assert.equal(urls.length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: selection, deletion, pause, retry, isolation, pre-battle download. First battle after preload:',pre,'ms');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
