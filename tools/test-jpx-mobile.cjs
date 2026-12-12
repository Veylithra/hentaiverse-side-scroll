'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const name=fs.readdirSync(path.join(root,'src')).find(n=>n.endsWith('.user.js'));
const pageHtml='<main id="battle_main">Round 1 / 20<div id="battle_right"><div class="btm1" id="mkey_1"><div class="btm3"><div>Goblin</div></div></div></div><table id="textlog"><tbody></tbody></table></main>';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try {
  for(const lang of ['ko','en','ja','zh-CN','zh-TW']){
   const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
   page.setDefaultTimeout(3500);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:pageHtml}):r.abort());
   await page.goto('https://hentaiverse.org/battle');
   await page.evaluate(()=>{
    window.install=(kind,labels)=>{
     const host=document.createElement('div');
     host.id='ctrl-widget';
     host.style.cssText='position:fixed;right:0;top:0;white-space:pre-line;background:pink;z-index:2147483647';
     window.calls=0;
     let active=false;
     if(kind==='plain'){
      const render=()=>host.textContent='Active: '+(active?'Auto':'Manual')+'\nReady next: 0\nNetwork delay: 498\nBattle style: Staff';
      render();
      host.addEventListener('mousedown',()=>{window.calls++;active=!active;render()});
     }else{
      host.innerHTML='<button>JPX-PLUS</button><div class="jpx-widget-info" role="button"><div data-row-id="isActiveBattle"><span>Status:</span> <span class="jpx-widget-info-value"></span></div><div data-row-id="networkDelay"><span>Interval:</span><span class="jpx-widget-info-value">498</span></div></div><button>Auto</button>';
      const info=host.querySelector('.jpx-widget-info');
      const render=()=>{
       host.dataset.battleState=active?'auto':'manual';
       info.setAttribute('aria-pressed',String(active));
       info.querySelector('span.jpx-widget-info-value').textContent=labels[Number(active)];
      };
      render();
      if(kind==='hidden-row')info.firstElementChild.hidden=true;
      info.addEventListener('pointerdown',()=>{window.calls++;active=!active;render()});
     }
     if(kind!=='plain'){
      host.style.width=kind==='hidden-row'?'198px':'155px';
      host.style.left='43px';host.style.top='132px';
     }
     document.querySelector('#ctrl-widget')?.remove();
     document.body.append(host);
     window.dispatchEvent(new CustomEvent('jpx_ctrlWidget_update'));
    };
    install('plain');
   });
   await page.addScriptTag({content:fs.readFileSync(path.join(root,'dist',name.replace('.user.js',(lang==='ko'?'':'.'+lang)+'.user.js')),'utf8')});
   await page.waitForSelector('iframe');
   const f=page.frames()[1];
   await f.waitForSelector('#jpx-main');
   await f.evaluate(()=>document.querySelector('#sound-hint').hidden=true);
   for(const [kind,labels] of [['plain'],['plus',['수동','자동']],['plus',['手動','自動']],['plus',['手动','自动']],['plus',['Manuel','Automatique']],['hidden-row',['Manual','Auto']]]){
    if(kind!=='plain')await page.evaluate(a=>install(...a),[kind,labels]);
    await page.waitForTimeout(140);
    if(kind==='plain'||kind==='hidden-row'){
     await f.locator('#jpx-panel').tap();
     await page.waitForFunction(()=>getComputedStyle(document.querySelector('#ctrl-widget')).opacity==='1');
     await f.locator('#jpx-panel').tap();
     await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#ctrl-widget')).opacity)<=.01);
    }
    const box=await f.locator('#jpx-main').boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    const state=await page.evaluate(([x,y])=>{
     const el=document.querySelector('#ctrl-widget');
     return [Number(getComputedStyle(el).opacity)<=.01,el.contains(document.elementFromPoint(x,y))];
    },[x,y]);
    assert.deepEqual(state,[true,true],lang+' '+kind+' hidden and aligned '+state);
    for(const [i,mode] of ['AUTO','MANUAL'].entries()){
     await page.touchscreen.tap(x,y);
     await f.waitForFunction(m=>document.querySelector('#jpx-mode').textContent===m,mode);
     assert.equal(await page.evaluate(()=>window.calls),i+1);
    }
    assert.equal(await f.locator('#jpx-delay').textContent(),'498ms');
   }
   await f.evaluate(()=>document.querySelector('#jpx-main').click());
   await f.waitForFunction(()=>document.querySelector('#jpx-mode').textContent==='AUTO');
   assert.equal(await page.evaluate(()=>window.calls),3);
   assert.deepEqual(errors,[]);
   console.log(name,lang,'classic, multilingual, hidden row, touch and panel input passed');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
