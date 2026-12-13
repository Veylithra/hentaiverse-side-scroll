// Check the packaged UI with real artwork and synthetic battle events.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.HVS_PLAYWRIGHT || 'playwright');
const read = file => fs.readFileSync(path.resolve(__dirname, '../dist', file), 'utf8');
const html = JSON.parse(read('HentaiVerse-Side-Scroll.user.js').match(/const UI_DOCUMENT = (".*");/)[1]);
const art = JSON.parse(read('packs/assets/monsters.json'))['o-humanoid'];
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.HVS_CHROME});
  try {
    for (const [width,height] of [[390,844],[844,390],[1600,900]]) {
      const page = await browser.newPage({viewport:{width,height}, isMobile:width<1000, hasTouch:width<1000});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
      await page.setContent(html);
      for (const style of ['subculture','hanrorong','mob']) {
        const frames = JSON.parse(read('packs/hero/' + style + '/saint.json'));
        await page.evaluate(({style,frames,art}) => {
          // Trigger the contact callback synchronously to sample the first painted frame.
          soundEnabled = false;
          charge = (el, contact) => contact?.();
          hop = () => {};
          frames.forEach((src,i) => assets.set(style+i,src));
          assets.set('foe',art);
          applyState({round:1,total:99,battleActive:true,soundEnabled:false,bgm:0,
            player:{name:'Test',char:'saint',job:'saint',style,hp:{text:'1000',ratio:1},frameKeys:frames.map((_,i)=>style+i)},
            monsters:Array.from({length:4},(_,i)=>({id:'mkey_'+i,name:'Monster '+i,slot:String.fromCharCode(65+i),hp:100,portraitKey:'foe',rarity:'normal'}))});
        }, {style,frames,art});
        await page.waitForFunction(style => heroArt.complete && heroArt.naturalWidth && heroArt.src === assets.get(style+'0'), style, {timeout:5000});
        await page.waitForTimeout(650);
        const cases = await page.evaluate(() => {
          const target = enemies.get('mkey_1').querySelector('.enemy-sprite');
          function measure(actor, event) {
            FXP.clearTransient();
            const box = FXP.hitBox(actor, combatActors());
            onEvent(event);
            const sprites = Array.from(fxLayer.querySelectorAll('.fxs'), img => ({
              name:img.fxKey, size:parseFloat(img.style.width), x:parseFloat(img.style.left)
            }));
            return {box,sprites};
          }
          const items = ['potion','scroll'].map(item => measure(heroArt,{kind:'item',item}));
          const heroHit = measure(heroArt,{kind:'player-hit',attackerId:'mkey_1',critical:true,amount:1234});
          const hits = Object.keys(ELEM_FX).map(element => measure(target,{kind:'monster-hit',id:'mkey_1',element,amount:1234,critical:true,action:'skill'}));
          FXP.clearTransient();
          return [...items,heroHit,...hits];
        });
        const short = Math.min(width,height);
        for (const [i,{box,sprites}] of cases.entries()) {
          const label = [width,style,i,JSON.stringify(sprites)].join(' ');
          assert(sprites.length && box.h > 0, label);
          assert(sprites.every(s=>s.size>0 && Math.abs(s.x-box.x)<1),label);
          if (i===1) assert(Math.abs(sprites[0].size-box.w*1.8)<1,'Scroll animation changed');
          else {
            const cap = i===0 ? Math.min(box.h*.85,short*.37) : Math.min(box.h*1.1,short*.48);
            assert(sprites.every(s=>s.size<=cap),label);
          }
          if (i<2) assert.equal(sprites[0].name,'heal');
          if (i===2) assert.equal(sprites[0].name,'slash');
          if (i>=3) assert(sprites.some(s=>s.name==='crit'),label);
        }
        console.log(width,style,'potion / hero hit',Math.round(cases[0].sprites[0].size),Math.round(cases[2].sprites[0].size));
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
