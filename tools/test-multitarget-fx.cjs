// Isolated real-artwork multi-target reproduction; no logged-in battle.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..'),entry=fs.readdirSync(path.join(root,'src')).find(x=>x.endsWith('.user.js'));
const card=entry.includes('Card-Battle'),side=card?path.join(root,'..','hentaiverse-side-scroll'):root;
const bundle=fs.readFileSync(process.env.HVS_PERF_BUNDLE||path.join(root,'dist',entry),'utf8');
const baseline=process.argv.includes('--baseline'),report={version:bundle.match(/@version\s+(\S+)/)[1],liveBattle:false,baseline,cases:[]};
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try{
  for(const viewport of [{width:1600,height:900},{width:390,height:844}]){
   const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>r.abort());
   let html=JSON.parse(bundle.match(/const UI_DOCUMENT = (".*");/)[1]);
   html=html.replace('init, setLevel, get level()',"probe:()=>({rings:parts.filter(p=>p.type==='ring').length,particles:parts.length,strokes:strokes.length,casts:strokes.filter(p=>p.kind==='cast').length}), init, setLevel, get level()");
   assert(html.includes('probe:()=>'),'Expected shared FX module');
   await page.setContent(html);
   const frames=json(path.join(side,'dist/packs/hero/mob/fire-mage.json'));
   const mon=json(path.join(side,'dist/packs/assets/monsters.json'));
   const cardPack=card?json(path.join(root,'dist/packs/cardfx.json')):null;
   const art=card?Object.entries(cardPack).find(([k])=>k.startsWith('n-'))[1]:mon['ce-elite-konata'];
   const state={round:1,total:999,battleActive:true,soundEnabled:false,bgm:0,
    player:{name:'AOE TEST',job:'fire-mage',char:'fire-mage',style:'mob',frameKeys:frames.map((_,i)=>'aoe-frame-'+i),hp:{text:'1000',ratio:1},mp:{text:'1000',ratio:1},sp:{text:'100',ratio:1}},
    monsters:Array.from({length:8},(_,i)=>({id:'mkey_'+(i+1),name:'Monster '+i,slot:String.fromCharCode(65+i),hp:100,portraitKey:'aoe-monster',cardKey:'aoe-card',rarity:'normal'}))};
   await page.evaluate(({frames,art,spriteArt,cardPack,state,card})=>{
    soundEnabled=false;frames.forEach((s,i)=>assets.set('aoe-frame-'+i,s));assets.set('aoe-monster',spriteArt);assets.set('aoe-card',art);
    if(cardPack)CARDFX={...CARDFX,...cardPack};
    applyState(state);if(card)cutinOn=false;
   },{frames,art,spriteArt:mon['o-humanoid'],cardPack,state,card});
   await page.waitForTimeout(5500);
   const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   for(const level of baseline||process.argv.includes('--quick')?[2]:[0,1,2])for(const element of process.argv.includes('--quick')?['phys','fire']:['phys','fire','holy','dark']){
    await page.waitForTimeout(1500);
    const before=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const sample=await page.evaluate(async({card,element,level})=>{
     FXP.setLevel(level);let damages=0;
     const original=card?damageOn:damageAt;
     if(card)damageOn=function(...args){damages++;return original(...args);};else damageAt=function(...args){damages++;return original(...args);};
     const start=performance.now(),times=[];let last=start,peakRings=0,peakDomRings=0,peakCasts=0,peakNodes=0,peakParticles=0,peakStrokes=0;
     const host=card?app:fx;
     function sample(){const p=FXP.probe();peakStrokes=Math.max(peakStrokes,p.strokes);peakRings=Math.max(peakRings,p.rings);peakParticles=Math.max(peakParticles,p.particles);peakDomRings=Math.max(peakDomRings,host.querySelectorAll('.ring,.fx-dark-ring').length);peakCasts=Math.max(peakCasts,p.casts);peakNodes=Math.max(peakNodes,host.querySelectorAll('*').length);}
     for(let wave=0;wave<4;wave++)setTimeout(()=>{
      onEvent({kind:'player-action',action:'skill',element});
      for(let i=1;i<=8;i++)onEvent({kind:'monster-hit',id:'mkey_'+i,amount:10000,critical:true,action:'skill',element});
      sample();
     },wave*120);
     await new Promise(resolve=>{function tick(now){times.push(now-last);last=now;sample();if(now-start<1600)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});
     if(card)damageOn=original;else damageAt=original;
     const sorted=[...times].sort((a,b)=>a-b);
     return {damages,peakRings,peakDomRings,peakCasts,peakNodes,peakParticles,peakStrokes,frames:times.length,p95Ms:+sorted[Math.floor(sorted.length*.95)].toFixed(1),maxMs:+Math.max(...times).toFixed(1)};
    },{card,element,level});
    const after=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    sample.taskMs=+((after.TaskDuration-before.TaskDuration)*1000).toFixed(1);
    assert.equal(sample.damages,32,'Every hit must still produce damage feedback');
    if(!baseline){assert(sample.peakRings<=[1,2,3][level],JSON.stringify(sample));assert.equal(sample.peakDomRings,0);assert(sample.peakCasts>0 && sample.peakCasts<=2);assert(sample.peakStrokes>0 && sample.peakStrokes<=[10,16,24][level]);assert(sample.peakParticles<=[50,140,260][level]);}
    report.cases.push({width:viewport.width,level,element,...sample});
    fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
   }
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
   // Stop autonomous idle charges before asserting transient-effect retirement.
   await page.evaluate(card=>{if(!card)charge=()=>{};},card);
   await page.waitForTimeout(1800);
   const remaining=await page.evaluate(card=>[...(card?app:fx).querySelectorAll('.ring,.circle,.cc,.elfx,.impact,.fx-dark-ring')].map(el=>el.outerHTML.slice(0,240)),card);
   assert.equal(remaining.length,0,JSON.stringify({remaining,errors}));
   if(!baseline){
    const reset=await page.evaluate(async({state,card})=>{
     FXP.setLevel(2);onEvent({kind:'player-action',action:'skill',element:'fire'});
     FXP.ring({x:250,y:250},5,120,'#ffd36a',.4,3);
     onEvent({kind:'monster-hit',id:'mkey_1',amount:10000,critical:true,action:'skill',element:'fire'});
     applyState({...state,round:2});
     await new Promise(r=>setTimeout(r,250));
     return {rings:FXP.probe().rings,casts:FXP.probe().casts};
    },{state,card});
    assert.equal(await page.evaluate(()=>FXP.probe().strokes),0);assert.equal(reset.rings,0);assert.equal(reset.casts,0);
   }
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser.close();}
 fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({version:report.version,cases:report.cases.length,maxRings:Math.max(...report.cases.map(x=>x.peakRings)),maxDomRings:Math.max(...report.cases.map(x=>x.peakDomRings)),maxCasts:Math.max(...report.cases.map(x=>x.peakCasts)),maxNodes:Math.max(...report.cases.map(x=>x.peakNodes)),allDamageFeedback:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
