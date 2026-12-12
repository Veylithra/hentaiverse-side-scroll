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

  for(const [width,height] of [[1280,720],[1920,1080],[1366,768],[1024,768],[960,540],[844,390],[667,375],[568,320],[390,844],[1280,720]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(210);
    const stats=await f.evaluate(()=>{
      const boxes=sel=>[...document.querySelectorAll(sel)].map(e=>e.getBoundingClientRect()).filter(b=>b.width);
      const cards=boxes('#roster .roster-card');
      const gaps=cards.flatMap(c=>boxes('.profile,.hero-opts,#minimap,.hud-tr,#map-opts').map(b=>Math.max(c.left-b.right,b.left-c.right,c.top-b.bottom,b.top-c.bottom)));
      return [cards.length,Math.floor(Math.min(...gaps)),Math.round(cards[0]?.width),Math.round(cards[0]?.left)];
    });
    console.log(width,height,stats);
    if(process.env.SHOTS)await page.screenshot({path:'roster'+width+'.jpg',quality:91});
    assert.equal(stats[0],8);assert(stats[1]>=4);assert(stats[2]>18);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
