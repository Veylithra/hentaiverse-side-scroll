// Isolated browser checks for the duration of actual built cut-ins.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const entry=fs.readdirSync(path.join(root,'src')).find(n=>n.endsWith('.user.js'));
const card=entry.includes('Card-Battle');
const side=card?path.join(root,'..','hentaiverse-side-scroll'):root;
const frames=JSON.parse(fs.readFileSync(path.join(side,'dist/packs/hero/mob/fire-mage.json'),'utf8'));
const pack=JSON.parse(fs.readFileSync(path.join(root,card?'dist/packs/cardfx.json':'dist/packs/assets/monsters.json'),'utf8'));
const art=card?Object.entries(pack).find(([k])=>k.startsWith('n-'))[1]:pack['ce-elite-konata'];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 const report={liveBattle:false,cases:[]};
 try{
  for(const suffix of ['', '.en','.ja','.zh-CN','.zh-TW']){
   const bundle=fs.readFileSync(path.join(root,'dist',entry.replace('.user.js',suffix+'.user.js')),'utf8');
   const html=JSON.parse(bundle.match(/const UI_DOCUMENT = (".*");/)[1]);
   const page=await browser.newPage({viewport:{width:1600,height:900}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
   await page.setContent(html);
   await page.evaluate(({frames,art,pack,card})=>{
    soundEnabled=false;
    frames.forEach((src,i)=>assets.set('duration-frame-'+i,src));
    if(card){CARDFX={...CARDFX,...pack};heroKeys=frames.map((_,i)=>'duration-frame-'+i);heroJob='fire-mage';}
    else renderRoster([{id:'duration-named',name:'Konata',card:art,rarity:'normal',hp:100}]);
   },{frames,art,pack,card});
   await page.waitForTimeout(350);
   for(const viewport of [{width:1600,height:900},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    for(const mode of card?['job','sprite','warning']:['named','fallback']){
     const sample=await page.evaluate(async({mode,art,card})=>{
      const host=card?app:stage,begin=performance.now();
      let box,resolveEnd;
      const done=new Promise(r=>resolveEnd=r);
      const observer=new MutationObserver(()=>{if(box&&!box.isConnected){observer.disconnect();resolveEnd(performance.now()-begin);}});
      observer.observe(host,{childList:true});
      let roster,rosterParent;
      if(mode==='fallback'){roster=document.querySelector('#roster');rosterParent=roster.parentNode;roster.remove();}
      if(mode==='named'||mode==='fallback')namedIntro({name:'Konata',card:art});
      else if(mode==='warning'){warnedRound=-1;warnCutIn({name:'Konata',card:art});}
      else {heroCardArt=mode==='job';cutinAt=-Infinity;cutIn('skill','fire');}
      box=host.querySelector(card?':scope > .cutin':'.named-intro');
      if(!box)throw Error('Cut-in did not appear: '+mode);
      const durations=card?[...box.querySelectorAll('.ci-band,.ci-card,.ci-hero,.ci-word,.ci-name,.ci-mon')].map(el=>getComputedStyle(el).animationDuration):[];
      let switched;
      if(mode==='sprite'){
       await new Promise(r=>setTimeout(r,250));
       const [attack,idle]=box.querySelectorAll('img');
       const first=getComputedStyle(attack).visibility!=='hidden'&&getComputedStyle(idle).visibility==='hidden';
       await new Promise(r=>setTimeout(r,200));
       switched=first&&attack.style.visibility==='hidden'&&idle.style.visibility==='visible';
      }
      const elapsed=await done;
      if(roster)rosterParent.append(roster);
      return {elapsed:+elapsed.toFixed(1),durations,switched,remaining:host.querySelectorAll(card?':scope > .cutin':'.named-intro').length};
     },{mode,art,card});
     const expected=card&&mode!=='warning'?700:1000;
     assert(sample.elapsed>=expected-25&&sample.elapsed<=expected+220,JSON.stringify({mode,expected,...sample}));
     for(const d of sample.durations)assert.equal(d,expected/1000+'s');
     if(mode==='sprite')assert(sample.switched,'Attack and idle frames must both be shown');
     assert.equal(sample.remaining,0);
     report.cases.push({locale:suffix||'ko',width:viewport.width,mode,expectedMs:expected,...sample});
    }
   }
   if(!card){
    const sample=await page.evaluate(async art=>{
     const start=performance.now(),starts=[];
     const old=namedIntro;namedIntro=m=>{starts.push(performance.now()-start);old(m);};
     namedRound=-1;namedSeen.clear();lastRound=777;
     renderRoster([{id:'one',name:'Konata',rarity:'elite',card:art,hp:100},{id:'two',name:'Yuki',rarity:'elite',card:art,hp:100}]);
     await new Promise(r=>setTimeout(r,1350));
     clearNamedIntros();namedIntro=old;
     await new Promise(r=>setTimeout(r,1100));
     return {starts,remaining:stage.querySelectorAll('.named-intro').length,timers:namedTimers.size};
    },art);
    assert.equal(sample.starts.length,2);assert(Math.abs(sample.starts[1]-sample.starts[0]-1000)<100);assert.equal(sample.remaining,0);assert.equal(sample.timers,0);
    report.cases.push({locale:suffix||'ko',mode:'sequence-and-cancel',...sample});
   }
   assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser.close();}
 const out=process.argv[2];if(out)fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
 console.log('PASS: '+report.cases.length+' cut-in duration/layout/cleanup checks across 5 locales; no live battle.');
})().catch(e=>{console.error(e);process.exitCode=1;});
