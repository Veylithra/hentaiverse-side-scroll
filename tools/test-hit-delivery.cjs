// Audio cold start, hit delivery and round cancellation; no logged-in battle.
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
  for(const viewport of [{width:1600,height:900}]){
   const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>r.abort());
   const html=JSON.parse(bundle.match(/const UI_DOCUMENT = (".*");/)[1]);
   await page.setContent(html);
   const frames=json(path.join(side,'dist/packs/hero/mob/fire-mage.json'));
   const mon=json(path.join(side,'dist/packs/assets/monsters.json'));
   const cardPack=card?json(path.join(root,'dist/packs/cardfx.json')):null;
   const art=card?Object.entries(cardPack).find(([k])=>k.startsWith('n-'))[1]:mon['ce-elite-konata'];
   const state={round:1,total:999,battleActive:true,soundEnabled:false,bgm:0,
    player:{name:'AOE TEST',job:'fire-mage',char:'fire-mage',style:'mob',frameKeys:frames.map((_,i)=>'aoe-frame-'+i),hp:{text:'1000',ratio:1},mp:{text:'1000',ratio:1},sp:{text:'100',ratio:1}},
    monsters:Array.from({length:8},(_,i)=>({id:'mkey_'+(i+1),name:'Monster '+i,slot:String.fromCharCode(65+i),hp:100,portraitKey:'aoe-monster',cardKey:'aoe-card',rarity:'normal'}))};
   await page.evaluate(({frames,art,spriteArt,cardPack,state,card})=>{
    soundEnabled=false;if(!card)charge=()=>{};frames.forEach((s,i)=>assets.set('aoe-frame-'+i,s));assets.set('aoe-monster',spriteArt);assets.set('aoe-card',art);
    if(cardPack)CARDFX={...CARDFX,...cardPack};
    applyState(state);if(card)cutinOn=false;
   },{frames,art,spriteArt:mon['o-humanoid'],cardPack,state,card});

   const pack=json(path.join(root,'dist/packs/assets/sfx-v2.json'));
   await page.evaluate(pack=>{
     onPack('sfx-v2',pack);setSoundPack('v2');unlockAudio();
   },pack);
   await page.waitForFunction(()=>audio.state==='running' && !packLoading.size && packBufs.has('v2:fire'));
   await page.waitForTimeout(4500);
   const cdp=await page.context().newCDPSession(page);
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   report.cold=await page.evaluate(()=>{
     soundEnabled=true;
     const start=performance.now(); hitSound('fire',true,false);
     return {firstCallMs:performance.now()-start,voices,immediateReverb:!!verb,pack:soundPack,decoded:packBufs.size};
   });
   assert.equal(report.cold.voices,2);
   if(!baseline) assert.equal(report.cold.immediateReverb,false);
   await page.waitForFunction(()=>verb && !voices);
   console.log('Cold hit',report.cold);
   for(const mode of ['burst8','repeat32','burst32','area32'])for(const enabled of [true,false]){
    await page.waitForTimeout(1200);
    const sample=await page.evaluate(async({mode,enabled,card})=>{
     FXP.setLevel(2);soundEnabled=enabled;saintMode=false;
     const nHits=mode==='burst8'?8:32;
     const start=performance.now(),sent=[],shown=[],received=[],texts=[];
     let soundCount=0,peak=0;
     const originalSource=audio.createBufferSource;
     audio.createBufferSource=function(){soundCount++;return originalSource.call(this)};
     const times=[]; let last=start,frame;
     function sample(){
       const now=performance.now();times.push(now-last);last=now;peak=Math.max(peak,voices);
       if(now-start<1600)frame=requestAnimationFrame(sample);
     }
     frame=requestAnimationFrame(sample);
     const orig=card?damageOn:damageAt;
     const count=(...args)=>{received.push(performance.now()-start);return orig(...args)};
     if(card)damageOn=count;else damageAt=count;
     const observer=new MutationObserver(changes=>{
       for(const change of changes)for(const el of change.addedNodes)if(el.matches?.(card?'.dmg':'.dmg-float')){
         shown.push(performance.now()-start);texts.push(el.textContent.replace(/[^0-9]/g,''));
       }
     });
     observer.observe(document.body,{subtree:true,childList:true});
     for(let n=0;n<nHits;n++)setTimeout(()=>{
       if(n%8===0)onEvent({kind:'player-action',action:'skill',element:'fire'});
       sent.push(performance.now()-start);
       onEvent({kind:'monster-hit',id:'mkey_'+(mode==='area32'?1+n%8:1),amount:10000+n,critical:true,action:'magic',element:'fire'});
     },mode==='repeat32'?n*40:Math.floor(n/8)*120);
     await new Promise(r=>setTimeout(r,nHits===8?1700:2300));
     observer.disconnect();if(card)damageOn=orig;else damageAt=orig;
     cancelAnimationFrame(frame);audio.createBufferSource=originalSource;
     times.sort((a,b)=>a-b);
     return {mode,enabled,soundCount,peak,frames:times.length,p95:times[Math.ceil(times.length*.95)-1],shown:shown.length,distinct:new Set(texts).size,nHits,lastSent:sent.at(-1),lastCallback:received.at(-1),lastShown:shown.at(-1),queue:shown.at(-1)-received.at(-1),span:shown.at(-1)-shown[0],texts};
    },{mode,enabled,card});
    console.log(sample.mode,sample.enabled,sample.shown,sample.distinct,'last,queue,span',sample.lastShown?.toFixed(1),sample.queue.toFixed(1),sample.span.toFixed(1));
    assert.equal(sample.shown,sample.nHits);assert.equal(sample.distinct,sample.nHits);
    assert.deepEqual(sample.texts.map(Number).sort((a,b)=>a-b),Array.from({length:sample.nHits},(_,i)=>10000+i));
    assert(sample.peak<=8);assert(enabled?sample.soundCount>0:!sample.soundCount);
    if(!baseline)assert(sample.queue<220,'Damage backlog: '+JSON.stringify(sample));
    delete sample.texts;
    report.cases.push(sample);
    fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2));
    assert.deepEqual(errors,[]);
   }
   if(!baseline){
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
    // Let the prior 2.2s combo expire before starting an independent sequence.
    await page.waitForTimeout(1400);
    report.mixed=await page.evaluate(async({state,card})=>{
     const sent=['fire','cold','elec','wind','dark','holy','phys'],seen=[];
     const original=FXP.hit;
     FXP.hit=o=>{seen.push(o.elem);return original(o)};
     const hit=element=>onEvent({kind:'monster-hit',id:'mkey_1',amount:20001,critical:true,action:'magic',element});
     sent.forEach(hit);
     await new Promise(r=>setTimeout(r,480));
     FXP.hit=original;
     const mixedCombo=combo;
     for(let i=0;i<8;i++)hit('fire');
     applyState({...state,round:2});
     await new Promise(r=>setTimeout(r,420));
     return {seen,mixedCombo,combo,stale:document.querySelectorAll(card?'.foe .dmg,#combo.on':'.dmg-float,.combo').length};
    },{state,card});
    assert.deepEqual(report.mixed.seen.sort(),['cold','dark','elec','fire','holy','phys','wind']);
    assert.equal(report.mixed.mixedCombo,7);
    assert.equal(report.mixed.combo,0);assert.equal(report.mixed.stale,0);
    assert.deepEqual(errors,[]);
    fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
   }
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
