// Run the built UI with local art. Report every run including cold frames, without retrying.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.HVS_PLAYWRIGHT || 'playwright');
const root = path.resolve(__dirname, '..');
const entry = fs.readdirSync(path.join(root, 'src')).find(n => n.endsWith('.user.js'));
const card = entry.includes('Card-Battle');
const read = name => fs.readFileSync(path.join(root, 'dist', name), 'utf8');
const pack = JSON.parse(read(card ? 'packs/cardfx.json' : 'packs/assets/monsters.json'));
const art = card ? Object.entries(pack).find(([k]) => k.startsWith('n-'))[1] : pack['ce-elite-konata'];
const html = JSON.parse(read(entry).match(/const UI_DOCUMENT = (".*");/)[1]);
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.HVS_CHROME});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}, deviceScaleFactor:3, isMobile:true, hasTouch:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.abort());
    await page.setContent(html);
    await page.evaluate(({card,pack}) => {
      soundEnabled = false;
      if (card) { CARDFX = {...CARDFX, ...pack}; heroJob = 'fire-mage'; }
    }, {card,pack});
    await page.waitForTimeout(2200);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', {rate:5});
    const report = await page.evaluate(async ({card,art}) => {
      const frame = () => new Promise(requestAnimationFrame), rows = [];
      const foe = {id:'target', name:'Konata', card:art, rarity:'normal', hp:100};
      const kinds = card ? ['skill','warn','crit','skill','warn','skill'] : ['named','named','named','named'];
      const nodes = new Set();
      for (const [index, kind] of kinds.entries()) {
        if (!card) renderRoster([{...foe,id:'other'},foe]);
        await new Promise(r => setTimeout(r,240));
        await frame();
        const start = performance.now(), gaps = [0,0,0];
        let last = start, removed = 0, landed = false, refreshed = false;
        if (kind === 'warn') { warnedRound = -1; warnCutIn(foe); }
        else if (card) { cutinAt = -Infinity; cutIn(kind, index === 3 ? 'cold' : 'fire'); }
        else namedIntro(foe);
        const el = document.querySelector(card ? '.cutin.' + kind : '.named-intro');
        if (!el) throw Error('Missing ' + kind);
        nodes.add(el);
        if (card && index === 3 && el.querySelector('.ci-word').textContent !== 'FROST!') throw Error('stale cut-in');
        const end = card && kind !== 'warn' ? 700 : 1000;
        while (last - start < end + 700) {
          await frame();
          const now = performance.now(), t = now - start;
          const phase = t < 300 ? 0 : t < (card ? end - 150 : 600) ? 1 : 2;
          gaps[phase] = Math.max(gaps[phase], Math.round(now - last));
          last = now;
          if (!card && !refreshed && t >= 350) {
            refreshed = true;
            renderRoster([{...foe,id:'other'}, {...foe,hp:80-index}]);
          }
          if (!el.isConnected && !removed) {
            removed = Math.round(t);
            landed = card || document.querySelector('.roster-card.ni-arrive')?.dataset.monsterId === 'target';
          }
        }
        if (!removed || !landed || document.querySelector('.cutin,.named-intro,.ni-arrive')) throw Error('arrival/cleanup ' + kind);
        rows.push({kind,openMs:gaps[0],middleMs:gaps[1],exitMs:gaps[2],removedMs:removed});
      }
      if (card) {
        if (nodes.size !== 2 || cardTimers.size) throw Error('uncapped views or timers');
        cutinAt = -Infinity; cutIn('skill','fire'); warnedRound = -1; warnCutIn(foe);
        if (document.querySelectorAll('.cutin').length !== 2) throw Error('overlap');
        discardCards();
        if (cardTimers.size || document.querySelector('.cutin')) throw Error('cancel');
      } else if (namedTimers.size) throw Error('pending timer');
      return rows;
    }, {card,art});
    assert.deepEqual(errors, []);
    if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(report,null,2)+'\n');
    console.table(report);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
