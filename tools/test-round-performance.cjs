'use strict';
// Isolated headless stress test. No logged-in profile or real battle is used.
// HVS_PLAYWRIGHT may point to a separately installed Playwright module.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.HVS_PLAYWRIGHT || 'playwright');
const root = path.resolve(__dirname, '..');
const entry = fs.readdirSync(path.join(root, 'src')).find(n => n.endsWith('.user.js'));
const card = entry.includes('Card-Battle');
const bundle = fs.readFileSync(process.env.HVS_PERF_BUNDLE || path.join(root, 'dist', entry), 'utf8');
const version = bundle.match(/@version\s+(\S+)/)[1];
const report = { program: entry, version, scenario: '100 rapid rounds; 8 foes; real cached artwork; 30000 native log rows', liveBattle: false };
const executablePath = process.env.HVS_CHROME;
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));

async function parentChecks(browser) {
  const page = await browser.newPage();
  await page.setContent('<main id="battle_main"><span>Round <b>9</b> / 999</span><table id="textlog"><tbody></tbody></table></main><div id="battle_right"></div>');
  const boot = /  if\(document.readyState==='loading'\).*else start\(\);/;
  assert(boot.test(bundle), 'Expected parent bootstrap');
  const hooked = bundle.replace(boot, `  window.probe={readRound,readLogRows,scanJpxText,style:()=>{lastStyleSearch=-Infinity;return readJpxStyle()}};`);
  await page.addScriptTag({content: hooked});
  const samples = [];
  for (const rows of [100, 30000]) {
    await page.evaluate(n => {
      document.querySelector('tbody').innerHTML = '<tr><td>You hit Goblin for 100 fire damage.</td></tr>'.repeat(n);
      const next = TreeWalker.prototype.nextNode;
      window.walkVisits = 0;
      if (!window.walkInstrumented) {
        TreeWalker.prototype.nextNode = function() { window.walkVisits++; return next.call(this); };
        window.walkInstrumented = true;
      }
    }, rows);
    const sample = await page.evaluate(() => {
      const timings = {};
      for (const key of ['readRound', 'style', 'scanJpxText']) {
        const start = performance.now();
        for (let i=0;i<20;i++) probe[key](probe.readLogRows());
        timings[key] = +( (performance.now()-start)/20 ).toFixed(3);
      }
      return { timings, visits: walkVisits, round: probe.readRound(probe.readLogRows()), recent: probe.readLogRows().length };
    });
    assert.equal(sample.round.round, 9);
    assert.equal(sample.recent, 100);
    assert(sample.visits < 2000, 'JPX discovery must prune old log descendants');
    samples.push({rows, ...sample});
  }
  await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement('div'));
    host.attachShadow({mode:'open'}).innerHTML = '<div>Battle style: Staff</div><div>Active: Auto</div>';
  });
  assert.equal(await page.evaluate(() => probe.style()), 'Staff');
  assert.match(await page.evaluate(() => probe.scanJpxText().data), /Active: Auto/);
  await page.evaluate(() => {
    document.querySelector('#battle_main > span').remove();
    document.querySelector('tbody tr td').textContent = 'Initializing random encounter (Round 17 / 999) ...';
  });
  assert.equal(await page.evaluate(() => probe.readRound(probe.readLogRows()).round), 17);
  report.nativeLog = samples;
  await page.close();
}

async function uiChecks(browser) {
  const page = await browser.newPage({viewport:{width:1600,height:900}});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.abort());
  const html = JSON.parse(bundle.match(/const UI_DOCUMENT = (".*");/)[1]);
  await page.setContent(html);
  await page.evaluate(() => { soundEnabled=false; });
  const sideRoot = card ? path.join(root, '..', 'hentaiverse-side-scroll') : root;
  const heroFile = path.join(sideRoot,'dist/packs/hero/mob/fire-mage.json');
  const frames = fs.existsSync(heroFile) ? json(heroFile) : [];
  const monstersFile = path.join(sideRoot,'dist/packs/assets/monsters.json');
  const cardPack = card ? json(path.join(root,'dist/packs/cardfx.json')) : null;
  const monsterPack = fs.existsSync(monstersFile) ? json(monstersFile) : {};
  const spriteArt = monsterPack['o-humanoid'] || '';
  const art = (cardPack && Object.entries(cardPack).find(([key])=>key.startsWith('n-'))?.[1]) || monsterPack['ce-elite-konata'] || '';
  await page.evaluate(({frames,art,spriteArt,cardPack}) => {
    frames.forEach((src,i) => assets.set('test-frame-'+i,src));
    assets.set('test-monster',spriteArt); assets.set('test-card',art);
    if (cardPack) CARDFX = {...CARDFX,...cardPack};
  }, {frames,art,spriteArt,cardPack});
  const state = {round:1,total:999,battleActive:true,soundEnabled:false,bgm:0,
    player:{name:'PERFORMANCE TEST',job:'fire-mage',char:'fire-mage',style:'mob',frameKeys:frames.map((_,i) =>'test-frame-'+i),hp:{text:'1000',ratio:1},mp:{text:'1000',ratio:1},sp:{text:'100',ratio:1}},
    monsters:Array.from({length:8},(_,i) =>({id:'mkey_'+(i+1),name:'Monster '+i,slot:String.fromCharCode(65+i),hp:100,portraitKey:'test-monster',cardKey:'test-card',rarity:'normal'}))};
  await page.evaluate(st => applyState(st),state);
  await page.waitForTimeout(5500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  async function metrics() {
    await cdp.send('HeapProfiler.collectGarbage');
    const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
    return {nodes:m.Nodes,listeners:m.JSEventListeners,heapMB:+(m.JSHeapUsedSize/1e6).toFixed(2),...await page.evaluate(() => ({dom:document.querySelectorAll('*').length,animations:document.getAnimations().length}))};
  }
  const before = await metrics();
  for(let r=2;r<=101;r++) {
    const queued=await page.evaluate(([st,r,card]) => {
      st.round=r; applyState(st);
      for(const m of st.monsters) onEvent({kind:'monster-hit',id:m.id,amount:100,element:r%2?'fire':'cold',critical:true});
      return card ? {draw:drawQueue,timers:cardTimers.size} : {entry:entryQueue};
    },[state,r,card]);
    if(card) {assert(queued.draw<=8, 'Draw queue carried across rounds');assert(queued.timers<=24, 'Old card timers retained');}
    else assert(queued.entry<=8, 'Old entry timers retained');
    await page.waitForTimeout(20);
  }
  await page.waitForTimeout(5500);
  const after = await metrics();
  assert(after.nodes < before.nodes+1000, 'Detached DOM/animations accumulated');
  assert(after.listeners <= before.listeners+150, 'Old enemy listeners accumulated');
  report.rounds = {before,after};

  // Retiring a round must cancel its delayed named introduction, even before it starts.
  await page.evaluate(([st,card]) => {st.round=201;st.monsters[0].rarity='elite';applyState(st);st.round=202;st.monsters[0].rarity='normal';applyState(st);},[state,card]);
  await page.waitForTimeout(2400);
  assert.equal(await page.locator('.cutin.warn,.named-intro').count(),0);

  if(!card) {
    await page.evaluate(() => {for(let i=0;i<50;i++)onEvent({kind:'drop',item:i+' EXP',gain:'exp'});});
    let peak = 0;
    for(let i=0;i<30;i++) {
      await page.waitForTimeout(100);
      const v = await page.evaluate(() =>({visible:document.querySelectorAll('.drop-card').length,queue:dropQueue.length,slots:[...dropSlots],shown:dropShown}));
      peak=Math.max(peak,v.visible);
      assert(v.visible<=5 && v.shown<=5 && v.queue<=40);
      assert.equal(new Set(v.slots).size,v.shown);
    }
    report.dropBurst={events:50,peakVisible:peak,maxPending:40};
    assert(peak>0);
  }

  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  report.cutin=[];
  for(const mode of (card ? ['job','sprite','warning','warning'] : ['named','named'])) {
    const times=await page.evaluate(([mode,st,art]) => new Promise(resolve => {
      const deltas=[];let last=performance.now(),start=last;
      function tick(now) {deltas.push(now-last);last=now;if(now-start<1800)requestAnimationFrame(tick);else resolve(deltas);}
      if(mode==='named') namedIntro({...st.monsters[0],card:art});
      else if(mode==='warning') {warnedRound=-1;warnCutIn({...st.monsters[0],card:art});}
      else {heroCardArt=mode==='job';cutinAt=-Infinity;cutIn('crit','fire');}
      requestAnimationFrame(tick);
    }),[mode,state,art]);
    const sorted=[...times].sort((a,b)=>a-b);
    report.cutin.push({mode,attempt:report.cutin.filter(v=>v.mode===mode).length+1,cpuThrottle:4,frames:times.length,maxMs:+Math.max(...times).toFixed(1),p95Ms:+sorted[Math.floor(sorted.length*.95)].toFixed(1)});
    assert.equal(await page.locator('.cutin,.named-intro').count(),0);
  }
  // New introductions still work after cancellation and in the narrow layout.
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
  for(const viewport of [{width:1600,height:900},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await page.evaluate(([card,st,art]) => {if(card){heroCardArt=true;cutinAt=-Infinity;cutIn('crit','fire');}else namedIntro({...st.monsters[0],card:art});},[card,state,art]);
    await page.waitForTimeout(350);
    assert.equal(await page.locator('.cutin,.named-intro').count(),1);
    if(process.env.HVS_PERF_SCREENSHOTS) await page.screenshot({path:path.join(process.env.HVS_PERF_SCREENSHOTS,(card?'tcg':'side')+'-cutin-'+viewport.width+'.png')});
    await page.waitForTimeout(1500);
  }
  assert.deepEqual(errors,[]);
  report.pageErrors=errors;
  await page.close();
}

async function integrationChecks(browser) {
  const page=await browser.newPage({viewport:{width:1600,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(url==='http://hvs.test/')return route.fulfill({body:'<!doctype html><html><body></body></html>',contentType:'text/html'});
    const pack=url.match(/githubusercontent\.com\/Veylithra\/(hentaiverse-[\w-]+)\/main\/dist\/(packs\/[^?]+)/);
    if(pack){
      const repo=pack[1]===(card?'hentaiverse-card-battle':'hentaiverse-side-scroll')?root:path.join(root,'..',pack[1]);
      const file=path.join(repo,'dist',pack[2]);
      if(fs.existsSync(file))return route.fulfill({body:fs.readFileSync(file),contentType:'application/json',headers:{'access-control-allow-origin':'*'}});
    }
    return route.abort();
  });
  // A real origin avoids a recent Chrome about:blank + sandboxed-srcdoc crash.
  await page.goto('http://hvs.test/');
  await page.setContent('<main id="battle_main"><span>Round 1 / 999</span><div id="battle_right">'+[1,2,3].map(i=>`<div class="btm1" id="mkey_${i}"><div class="btm2">Goblin ${i}</div><img src="/y/nbarfg.png" style="width:120px"><img src="/y/nbargreen.png" style="width:120px"></div>`).join('')+'</div><table id="textlog"><tr><td>Initializing random encounter (Round 1 / 999) ...</td></tr></table></main><div id="ctrl-widget" style="position:fixed;right:0;top:0;background:#222;color:#fff"><div>Active: <span>Manual</span></div><div>Network delay: 498</div><div>Battle style: Staff</div></div>');
  const instrumented=bundle.replace('function sync() {','function sync() { window.syncCalls=(window.syncCalls||0)+1;').replace(/latestState = readBattleState\(rows(?:, targets)?\);/,'$& window.probeState=latestState;');
  assert(instrumented.includes('window.probeState=latestState;'), 'Battle state probe was not installed');
  await page.addScriptTag({content:instrumented});
  await page.waitForTimeout(4000);
  assert.equal(page.frames().length,2);
  const before=await page.evaluate(()=>syncCalls);
  await page.waitForTimeout(2000);
  const idleCalls=await page.evaluate(n=>syncCalls-n,before);
  assert(idleCalls<=6, 'JPX style updates triggered a frame-by-frame observer loop');
  await page.evaluate(()=>{document.querySelector('#ctrl-widget span').textContent='Auto';});
  await page.waitForFunction(()=>/AUTO/i.test(window.probeState?.jpx?.mode));
  const changed=await page.evaluate(()=>syncCalls);
  await page.evaluate(()=>{document.querySelector('#ctrl-widget').style.fontSize='20px';});
  await page.waitForFunction(n=>syncCalls>n,changed);
  const from=await page.evaluate(()=>syncCalls);
  await page.waitForTimeout(1200);
  assert(await page.evaluate(n=>syncCalls-n,from)<=6, 'External JPX layout change restarted observer loop');
  assert.deepEqual(errors,[]);
  report.integration={idleWindowMs:2000,idleSyncCalls:idleCalls,nativeModeChange:true,nativeStyleChange:true,pageErrors:errors};
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--autoplay-policy=no-user-gesture-required']});
  try { await parentChecks(browser); await uiChecks(browser); await integrationChecks(browser); }
  finally { await browser.close(); }
  const out=process.argv[2];if(out)fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  console.log('PASS: bounded rounds/log scans, retired intros, cutins, reward queue; no live battle');
})().catch(e=>{console.error(e);process.exitCode=1;});
