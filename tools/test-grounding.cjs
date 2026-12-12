// Exercise the built side-scroll UI with all local hero frames and a rotating viewport.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.HVS_PLAYWRIGHT || 'playwright');
const dist = path.resolve(__dirname, '../dist');
const source = fs.readFileSync(path.join(dist, 'HentaiVerse-Side-Scroll.user.js'), 'utf8');
const html = JSON.parse(source.match(/const UI_DOCUMENT = (".*");/)[1]);
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.HVS_CHROME});
  try {
    const page = await browser.newPage({viewport:{width:844,height:390}, isMobile:true, hasTouch:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.abort());
    await page.setContent(html);
    await page.evaluate(() => {
      // Drive poses manually so a natural idle tick cannot replace a frame during measurement.
      window.testDraw = drawHero;
      drawHero = () => {};
      window.groundSample = () => {
        const rect = hero.getBoundingClientRect(), img = heroArt.getBoundingClientRect();
        const shadow = hero.querySelector('.hero-shadow').getBoundingClientRect();
        const baseline = stage.getBoundingClientRect().bottom - parseFloat(getComputedStyle(hero).bottom);
        const w = heroArt.naturalWidth, h = heroArt.naturalHeight;
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(heroArt,0,0);
        const pixels = ctx.getImageData(0,0,w,h).data;
        let padding = 0;
        for (let y=h-1; y>=0; y--) {
          let solid = 0;
          for(let x=0;x<w;x++) if(pixels[(y*w+x)*4+3]>=192) solid++;
          if(solid>=Math.max(2,Math.round(w*.005))) break;
          padding++;
        }
        const bottom = img.bottom - padding * Math.min(heroArt.clientWidth/w,heroArt.clientHeight/h) * img.height/heroArt.clientHeight;
        return {anchor:rect.bottom-baseline, feet:bottom-baseline, shadow:shadow.top+shadow.height/2-baseline};
      };
    });
    let cases=0, worst=0;
    function check(sample, name) {
      const deviation=Math.max(...Object.values(sample).map(Math.abs));
      assert(deviation<1, JSON.stringify({name,sample}));
      cases++; worst=Math.max(worst,deviation);
    }
    for(const style of ['mob','hanrorong','subculture']) {
      const dir=path.join(dist,'packs/hero',style);
      for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.json'))) {
        const frames=JSON.parse(fs.readFileSync(path.join(dir,name)));
        const samples=await page.evaluate(async frames=>{
          const results=[];
          hero.classList.toggle('hero--small-set',frames.length<6);
          for(const src of frames) {
            if(heroArt.getAttribute('src')!==src) await new Promise((resolve,reject)=>{
              heroArt.onload=resolve; heroArt.onerror=()=>reject(Error('hero load')); heroArt.src=src;
            });
            for(const scale of [.5,1,2]){
              app.style.setProperty('--hero-scale',scale);
              results.push(groundSample());
            }
          }
          return results;
        },frames);
        for(const sample of samples) check(sample,style+'/'+name);
      }
    }
    await page.evaluate(()=>{heroArt.onload=heroArt.onerror=null;drawHero=testDraw;});
    for(const [width,height] of [[390,844],[1600,900],[844,390]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(280);
      check(await page.evaluate(()=>groundSample()),'resize '+width);
    }
    const frames=JSON.parse(fs.readFileSync(path.join(dist,'packs/hero/mob/wind-mage.json')));
    await page.evaluate(frames=>{
      const keys=frames.map((src,i)=>{assets.set('test'+i,src);return 'test'+i;});
      setHeroFrames(keys,1);heroPose('skill',180);restart(hero,'attacking',340);
    },frames);
    await page.waitForTimeout(520);
    check(await page.evaluate(()=>groundSample()),'return to idle');
    assert.deepEqual(errors,[]);
    console.log('PASS',cases,'grounding checks. Worst deviation:',worst.toFixed(3),'CSS px.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
