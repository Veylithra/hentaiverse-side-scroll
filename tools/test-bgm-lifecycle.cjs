// Verify Web Audio loop retirement on the built UI with local resources only.
'use strict';
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../dist');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const entry=fs.readdirSync(root).find(n=>/^[^.]+\.user\.js$/.test(n));
const html=JSON.parse(read(entry).match(/const UI_DOCUMENT = (".*");/)[1]);
const music=JSON.parse(read('packs/assets/map-cave.json')).bgm;
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME,args:['--autoplay-policy=no-user-gesture-required','--mute-audio']});
 try{
  const p=await b.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.setContent(html);
  await p.evaluate(data=>{
   window.loopCounts={starts:0,stops:0};
   for(const k of ['start','stop']){
    const fn=AudioBufferSourceNode.prototype[k];
    AudioBufferSourceNode.prototype[k]=function(...args){if(this.loop)loopCounts[k+'s']++;return fn.apply(this,args)};
   }
   soundEnabled=true;onPack('map-cave',{bgm:data});applyMap('cave');unlockAudio();playBgm();
   window.visibility=hidden=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
    document.dispatchEvent(new Event('visibilitychange'));
   };
  },music);
  await p.waitForFunction(()=>!!bgmNode,null,{timeout:6000});
  assert.equal(await p.evaluate(()=>loopCounts.starts),1);
  await p.evaluate(()=>{visibility(true);playBgm()});
  await p.waitForTimeout(850);
  assert.deepEqual(await p.evaluate(()=>[!!bgmNode,musicSources.size,loopCounts.stops]),[false,0,1]);
  await p.evaluate(()=>{visibility(false);playBgm();playBgm()});
  await p.waitForFunction(()=>!!bgmNode);
  assert.equal(await p.evaluate(()=>loopCounts.starts),2);
  await p.evaluate(()=>{
   BGM.forest=BGM.cave;bgmBufs.set('forest',bgmBufs.get('cave'));applyMap('forest');
  });
  await p.waitForFunction(()=>musicSources.size===2);
  await p.evaluate(()=>dispatchEvent(new Event('pagehide')));
  assert.deepEqual(await p.evaluate(()=>[!!bgmNode,musicSources.size]),[false,0]);
  await p.evaluate(()=>{
   bgmBufs.set('forest',new Promise(r=>window.finishDecode=r));
   dispatchEvent(new Event('pageshow'));playBgm();
   document.querySelector('#close-button').click();finishDecode(bgmBufs.get('cave'));
  });
  await p.waitForTimeout(900);
  assert.deepEqual(await p.evaluate(()=>[!!bgmNode,musicSources.size,loopCounts.starts]),[false,0,3]);
  // Simulate an older SFX decode finishing after the replacement pack.
  const cache=await p.evaluate(async()=>{
    const oldAudio=audio, pack=soundPack, resolvers=[];
    soundPack='audit';
    audio={decodeAudioData:()=>new Promise(r=>resolvers.push(r))};
    onPack('sfx-audit',{files:{hit:'data:audio/wav;base64,AA=='}});
    const old=packLoading.get('audit:hit');
    onPack('sfx-audit',{files:{hit:'data:audio/wav;base64,AQ=='}});
    const current=packLoading.get('audit:hit');
    resolvers[1]('new');await current;
    resolvers[0]('old');await old;
    audio=oldAudio;soundPack=pack;
    bgmBufs.clear();
    for(const k of ['one','two','three']){
      BGM[k]=BGM.cave;
      if(!await bgmBuffer(k)) throw Error('failed to decode '+k);
    }
    return [packBufs.get('audit:hit'),packLoading.has('audit:hit'),[...bgmBufs.keys()]];
  });
  assert.deepEqual(cache,['new',false,['two','three']]);
  assert.deepEqual(errors,[]);
  console.log(entry,'PASS: real track, simulated visibility/page events, resume, crossfade, close during pending decode');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
