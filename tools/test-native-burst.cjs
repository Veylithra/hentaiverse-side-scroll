'use strict';
// Offline native log → iframe boundary. No network, account or game actions.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require(process.env.HVS_PLAYWRIGHT || 'playwright');
const root=path.resolve(__dirname,'..');
const name=fs.readdirSync(path.join(root,'src')).find(f=>f.endsWith('.user.js'));
const src=fs.readFileSync(process.argv[2] || path.join(root,'dist',name),'utf8');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.HVS_CHROME});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:'<main id="battle_main">Round 1 / 20<div id="battle_right"></div><table id="textlog"><tbody></tbody></table><button data-command="attack">Attack</button></main>'}):r.abort());
    await page.goto('https://hentaiverse.org/battle');
    await page.evaluate(()=>{
      document.querySelector('#battle_right').innerHTML=Array.from({length:12},(_,i)=>
        '<div class="btm1" id="mkey_'+(i+1)+'"><div class="btm2">Goblin '+(i===1?1:i+1)+'</div><img src="/nbarfg.png" width="120"><img src="/nbargreen.png" width="120"></div>').join('');
      document.querySelector('tbody').innerHTML='<tr><td>old</td></tr>'.repeat(30000);
      window.counts={}; window.sent=[];
    });
    const code=src.replace(/  if\(document.readyState==='loading'\).*else start\(\);/,String.raw`
      window.probe=()=>{
        const rows=readLogRows(), targets=[];
        const state=readBattleState(rows,targets);
        processCombatLog(rows,targets);
        return state.commands;
      };
      hpDrop.set('mkey_2',20);
      previousLogRows=readLogRows();
    `).replace('function post(type, payload = {}) {','function post(type, payload = {}) { sent.push({type,...payload}); return;')
      .replace(/function (readHp|gameCards)\([^)]*\) \{/g,'$& counts.$1=(counts.$1||0)+1;');
    await page.addScriptTag({content:code});
    const result=await page.evaluate(()=>{
      const log=document.querySelector('tbody');
      const hit=i=>'You hit Goblin '+(i%12+1)+' for '+(1000+i)+' fire damage.';
      const prepend=lines=>log.insertAdjacentHTML('afterbegin',lines.reverse().map(line=>'<tr><td>'+line+'</td></tr>').join(''));
      const burst=Array.from({length:24},(_,i)=>hit(i).replace('Goblin 2 ', 'Goblin 1 '));
      const times=[];
      for(let i=0;i<36;i++){
        sent=[]; counts={}; prepend([...burst]);
        const t=performance.now(); probe(); times.push(performance.now()-t);
      }
      const stats={...counts,messages:sent.length,medianMs:times.slice(6).sort((a,b)=>a-b)[15]};
      const hits=sent.flatMap(m=>m.events||[]).filter(e=>e.kind==='monster-hit');
      sent=[]; probe(); const repeated=sent.length;
      log.rows[0].cells[0].textContent='Goblin 3 hits you for 85 fire damage.';
      probe(); const incoming=sent.flatMap(m=>m.events||[]);
      sent=[]; prepend(['You hit Monster C for 2 fire damage.','You hit Monster C for 2 fire damage.']);
      const commands=probe();
      const same=sent.flatMap(m=>m.events||[]).filter(e=>e.kind==='monster-hit');
      document.querySelector('button').disabled=true;
      const disabled=probe();
      return {stats,hits,repeated,incoming,same,commands,disabled};
    });
    console.log(name,result.stats);
    assert.equal(result.hits.length,24);
    assert.equal(result.hits[0].id,'mkey_2');
    assert.equal(result.hits[23].amount,'1023');
    assert.equal(result.repeated,0);
    assert.equal(result.incoming.length,1);
    assert.equal(result.incoming[0].attackerId,'mkey_3');
    assert.deepEqual(result.same.map(h=>h.id),['mkey_3','mkey_3']);
    assert(result.commands.find(c=>c.key==='attack').available);
    assert(!result.disabled.find(c=>c.key==='attack').available);
    assert.deepEqual(errors,[]);
    if(!process.argv[2]){
      assert.equal(result.stats.gameCards,1);
      assert.equal(result.stats.readHp,12);
      assert.equal(result.stats.messages,1);
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
