// Isolated real-artwork multi-target reproduction; no logged-in battle.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..'),entry=fs.readdirSync(path.join(root,'src')).find(x=>x.endsWith('.user.js'));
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
   html=html.replace('init, setLevel, get level()',"probe:()=>({holy:parts.filter(p=>p.type==='holy').length,rings:parts.filter(p=>p.type==='ring').length,particles:parts.length,...(typeof sparksLive==='undefined'?{}:{sparks:sparksLive.length,active:activeSprites.size,pool:spares.length,largestBin:Math.max(0,...Array.from(spriteBins.values(),bin=>bin.length))})}), init, setLevel, get level()");
   assert(html.includes('probe:()=>'),'Expected shared FX module');
   await page.setContent(html);
   const frames=json(path.join(root,'dist/packs/hero/mob/fire-mage.json'));
   const mon=json(path.join(root,'dist/packs/assets/monsters.json'));
   const state={round:1,total:999,battleActive:true,soundEnabled:false,bgm:0,
    player:{name:'AOE TEST',job:'fire-mage',char:'fire-mage',style:'mob',frameKeys:frames.map((_,i)=>'aoe-frame-'+i),hp:{text:'1000',ratio:1},mp:{text:'1000',ratio:1},sp:{text:'100',ratio:1}},
    monsters:Array.from({length:8},(_,i)=>({id:'mkey_'+(i+1),name:'Monster '+i,slot:String.fromCharCode(65+i),hp:100,portraitKey:'aoe-monster',rarity:'normal'}))};
   await page.evaluate(({frames,spriteArt,state})=>{
    soundEnabled=false;frames.forEach((s,i)=>assets.set('aoe-frame-'+i,s));assets.set('aoe-monster',spriteArt);
    applyState(state);
   },{frames,spriteArt:mon['o-humanoid'],state});
   await page.waitForTimeout(5500);
   const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   for(const level of baseline||process.argv.includes('--quick')?[2]:[0,1,2])for(const element of process.argv.includes('--quick')?['phys','fire','holy']:['phys','fire','holy','dark']){
    await page.waitForTimeout(1500);
    const before=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const sample=await page.evaluate(async({element,level})=>{
     FXP.setLevel(level);let damages=0;
     const original=damageAt;
     damageAt=function(...args){damages++;return original(...args);};
     const start=performance.now(),times=[];let last=start,peakHoly=0,peakRings=0,peakDomRings=0,peakCasts=0,peakNodes=0,peakParticles=0,peakSparks=0;
     const host=fxLayer;
     function sample(){const p=FXP.probe();peakHoly=Math.max(peakHoly,p.holy);peakSparks=Math.max(peakSparks,p.sparks||0);peakRings=Math.max(peakRings,p.rings);peakParticles=Math.max(peakParticles,p.particles);peakDomRings=Math.max(peakDomRings,host.querySelectorAll('.ring').length);peakCasts=Math.max(peakCasts,host.querySelectorAll('.circle').length);peakNodes=Math.max(peakNodes,host.querySelectorAll('*').length);}
     for(let wave=0;wave<4;wave++)setTimeout(()=>{
      onEvent({kind:'player-action',action:'skill',element});
      for(let i=1;i<=8;i++)onEvent({kind:'monster-hit',id:'mkey_'+i,amount:10000,critical:true,action:'skill',element});
      sample();
     },wave*120);
     await new Promise(resolve=>{function tick(now){times.push(now-last);last=now;sample();if(now-start<1600)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});
     damageAt=original;
     const sorted=[...times].sort((a,b)=>a-b);
     return {damages,peakHoly,peakRings,peakDomRings,peakCasts,peakNodes,peakParticles,peakSparks,frames:times.length,p95Ms:+sorted[Math.floor(sorted.length*.95)].toFixed(1),maxMs:+Math.max(...times).toFixed(1)};
    },{element,level});
    const after=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    sample.taskMs=+((after.TaskDuration-before.TaskDuration)*1000).toFixed(1);
    assert.equal(sample.damages,32,'Every hit must still produce damage feedback');
    if(!baseline){assert(sample.peakSparks>0 && sample.peakSparks<=182);assert(sample.peakRings<=[1,2,3][level],JSON.stringify(sample));assert.equal(sample.peakDomRings,0);assert(sample.peakCasts>0 && sample.peakCasts<=2);assert(sample.peakParticles<=[50,140,260][level]);}
    if(!baseline){
     if(element==='holy' && level>0) assert.equal(sample.peakHoly,8,'Only one light strike per monster, even after four waves');
     else assert.equal(sample.peakHoly,0,'No light strike on low or non-holy hits');
    }
    report.cases.push({width:viewport.width,level,element,...sample});
    fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
   }
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
   // Stop autonomous idle charges before asserting transient-effect retirement.
   await page.evaluate(()=>{charge=()=>{};});
   await page.waitForTimeout(1800);
   const remaining=await page.evaluate(()=>[...fxLayer.querySelectorAll('.circle,.fxs,.spark,.shard')].map(el=>el.outerHTML.slice(0,240)));
   assert.equal(remaining.length,0,JSON.stringify({remaining,errors}));
   if(!baseline){
    const retired=await page.evaluate(()=>FXP.probe());
    assert.equal(retired.holy,0);assert.equal(retired.sparks,0);assert.equal(retired.active,0);
    assert(retired.pool>0 && retired.pool<=182 && retired.largestBin<=8);
    const contact=await page.evaluate(async()=>{
     FXP.setLevel(2);
     const target=enemies.get('mkey_1');
     onEvent({kind:'monster-hit',id:'mkey_1',amount:12000,critical:true,action:'skill',element:'fire'});
     const frozen=target.classList.contains('freeze');
     const images=[...fxLayer.querySelectorAll('.fxs')];
     const fire=images.some(i=>i.src===FX.fire && i.style.animationDuration==='560ms');
     const burst=images.some(i=>i.src===FX.crit && i.style.animationDuration==='580ms');
     await new Promise(resolve=>setTimeout(resolve,165));
     return {frozen,fire,burst,recoil:target.classList.contains('hitc'),
      viewport:!!document.querySelector('#flash,#vignette,.fxp-impact,.fxp-light,.fx-vignette,.death-flash')};
    });
    assert.deepEqual(contact,{frozen:true,fire:true,burst:true,recoil:true,viewport:false});
    const reset=await page.evaluate(async({state})=>{
     FXP.setLevel(2);onEvent({kind:'player-action',action:'skill',element:'holy'});
     FXP.ring({x:250,y:250},5,120,'#ffd36a',.4,3);
     onEvent({kind:'monster-hit',id:'mkey_1',amount:10000,critical:true,action:'skill',element:'holy'});
     applyState({...state,round:2});
     await new Promise(r=>setTimeout(r,250));
     return {...FXP.probe(),casts:fxLayer.querySelectorAll('.circle').length};
    },{state});
    assert.equal(reset.holy,0);assert.equal(reset.rings,0);assert.equal(reset.casts,0);
    assert.equal(reset.active,0);assert.equal(reset.sparks,0);
    const reused=await page.evaluate(()=>{
     const pos={x:30,y:30};
     const first=FXP.sprite('fire',pos,80,{hue:90});
     FXP.clearTransient();
     const next=FXP.sprite('fire',pos,80);
     const ok=first===next && next.isConnected && !next.style.filter;
     FXP.clearTransient();
     return ok && !next.isConnected;
    });
    assert(reused,'Expected a clean, recycled sprite after a reset');
   }
   // A late MID must update the rarity without replacing the artwork. Check visibility, not just DOM membership.
   const named=await page.evaluate(()=>{
     FXP.setLevel(1);
     const list=lastMonsters, first=enemies.get(list[0].id);
     const src=first.querySelector('.enemy-art').src;
     renderMonsters(list.map((m,i)=>({...m,rarity:['rare','elite'][i]||'normal'})));
     const visible=list.map(m=>!!enemies.get(m.id).querySelector('.fxp-aura')?.getBoundingClientRect().width);
     const gold=getComputedStyle(first.querySelector('.nameplate')).color;
     renderMonsters(list);
     return {visible,gold,sameArt:src===first.querySelector('.enemy-art').src,cleared:!first.querySelector('.fxp-aura')};
   });
   assert.deepEqual(named,{visible:[true,true,false,false,false,false,false,false],gold:'rgb(255, 224, 154)',sameArt:true,cleared:true});
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser.close();}
 fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({version:report.version,cases:report.cases.length,maxRings:Math.max(...report.cases.map(x=>x.peakRings)),maxDomRings:Math.max(...report.cases.map(x=>x.peakDomRings)),maxCasts:Math.max(...report.cases.map(x=>x.peakCasts)),maxNodes:Math.max(...report.cases.map(x=>x.peakNodes)),allDamageFeedback:true}));
})().catch(e=>{console.error(e);process.exitCode=1;});
