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
const data=fs.readFileSync(path.join(root,'dist',file),'utf8');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:1440,height:900}});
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
  async function art(f){
    if(!cb){await f.waitForFunction(()=>document.querySelector("#hero-art").naturalWidth>0 && [...document.querySelectorAll(".enemy-art")].filter(i=>i.naturalWidth).length===8);return page.evaluate(()=>Math.round(performance.now()-window.t0));}
    await f.waitForFunction(()=>document.querySelector('#hero-art').naturalWidth>0 && [...document.querySelectorAll('#foes .foe img')].filter(im=>im.naturalWidth).length>=8);
    return page.evaluate(()=>Math.round(performance.now()-window.t0));
  }
  let f=await go();
  const cold=await art(f);
  await done(f);
  assert.equal(urls.length,requests);assert.equal(new Set(urls).size,requests);

  await f.evaluate(()=>{document.querySelector('#sound-hint').hidden=true;});
  await page.waitForTimeout(cb?1900:2550);

  const trace=()=>page.evaluate(()=>window.trace);
  const click=async selector=>f.locator(selector).click({timeout:2200});
  await page.evaluate(()=>{window.trace=[];window.lag=0;window.downs=0;
    document.querySelector('#mode').addEventListener('pointerdown',()=>window.downs++);
  });
  for(const [width,height,tag] of [[1280,720,'pc'],[390,844,'pv'],[844,390,'ml']]){
    await page.setViewportSize({width,height});await page.waitForTimeout(370);
    const rect=await f.locator('#jpx-main').boundingBox();
    const btn=await page.locator('#mode').boundingBox();
    for (const key of ['x','y','width','height']) assert(Math.abs(rect[key]-btn[key])<1.2,JSON.stringify({btn,rect}));
    await page.evaluate(()=>{window.trace=[];window.downs=0});
    await page.mouse.click(rect.x+3,rect.y+3);
    await page.waitForTimeout(90);
    assert.deepEqual(await trace(),[],'outside the circle');
    if(process.env.SHOTS) await page.screenshot({path:prefix+tag+'-round.jpg',quality:92});
    for(const [i,k] of [.5,.025,.975,.5].entries()){
      await page.evaluate(i=>window.lag=i===0?600:0,i);
      const x=rect.x+rect.width*k,y=rect.y+rect.height*(i===3?.95:.5);
      const target=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[x,y]);
      assert.equal(target,'mode');
      if(tag==='pc')await page.mouse.click(x,y);else await page.touchscreen.tap(x,y);
      await f.waitForFunction(i=>document.querySelector('#jpx-mode').textContent===(i%2?'MANUAL':'AUTO'),i,{timeout:1800});
      assert.equal((await trace()).length,i+1);
    }
    assert.equal(await page.evaluate(()=>window.downs),4);
    await click('#jpx-panel');
    await page.waitForFunction(()=>document.querySelector('#ctrl-widget').style.opacity!=='0.01');
    await click('#jpx-panel');
    await page.waitForFunction(()=>document.querySelector('#ctrl-widget').style.opacity==='0.01');
    await click('#settings-button');
    await page.waitForFunction(()=>document.querySelector('#ctrl-widget').style.zIndex==='2147483645');
    await click('#settings-heading button');
    await page.waitForFunction(()=>document.querySelector('#ctrl-widget').style.zIndex==='2147483647');
    const keys=['attack','skill','items','defend','focus','spirit'];
    for(const key of keys){
      await click('#command-toggle');
      assert(await f.locator('#command-list').isVisible());
      assert(await f.locator('#command-list').evaluate(el=>{
        const style=getComputedStyle(el);
        return style.opacity==='1' && style.backgroundColor==='rgb(16, 20, 33)' &&
          [...el.querySelectorAll('button:enabled')].every(b=>getComputedStyle(b).opacity==='1');
      }));
      if(key==='attack' && process.env.SHOTS)await page.screenshot({path:prefix+tag+'-acts.jpg',quality:89});
      await click('[data-cmd="'+key+'"]');
      await page.waitForFunction(k=>window.trace.at(-1)==='ckey_'+k,key,{timeout:1500});
      assert(await f.locator('#command-list').isHidden());
      if(key==='attack'){
        await click(cb?'#foes .foe:first-child':'#roster .roster-card:first-child');
        await page.waitForFunction(()=>window.trace.at(-1)?.startsWith('mkey_'),null,{timeout:1500});
      }
    }
    const hits=await trace();
    assert.deepEqual(hits.filter(k=>!k.startsWith('mkey_')),[...Array(4).fill('mode'),...keys.map(k=>'ckey_'+k)]);
    assert.equal(hits.length,11);
    console.log(tag,prefix,hits.join(' '),'OK');
  }
  await page.evaluate(()=>{document.querySelector('#ctrl-widget').remove();document.querySelector('#ckey_attack').disabled=true;});
  await f.locator('#jpx-main').waitFor({state:'hidden'});
  assert(await f.locator('#command-list').isVisible());
  assert(await f.locator('[data-cmd=attack]').isDisabled());
  assert.deepEqual(errors,[]);
  console.log(prefix,'no JPX and disabled native command OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
