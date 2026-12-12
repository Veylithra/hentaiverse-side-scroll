'use strict';
const {chromium}=require(process.env.HVS_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const bundle=fs.readFileSync(path.join(__dirname,'../dist/HentaiVerse-Side-Scroll.user.js'),'utf8');
const html=JSON.parse(bundle.match(/const UI_DOCUMENT = (".*");/)[1]);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.HVS_CHROME});
 try {
  for(const [width,height] of [[844,390],[390,844],[1280,720]]){
   const page=await browser.newPage({viewport:{width,height}});
   await page.setContent(html);
   const stats=await page.evaluate(async()=>{
    let hits=0,minGap=Infinity;
    const el=document.createElement('article');
    el.className='enemy';
    el.style.cssText='left:110%;width:140px;height:130px;transition:left .46s linear';
    enemiesEl.append(el);
    el.getBoundingClientRect();
    el.style.left='0px';
    charge(el,()=>hits++);
    const start=performance.now();
    while(performance.now()-start<1300){
      await new Promise(requestAnimationFrame);
      const h=hero.getBoundingClientRect(),e=el.getBoundingClientRect();
      minGap=Math.min(minGap,e.left-(h.left+h.width/2));
    }
    return {hits,minGap,residual:Math.abs(el.getBoundingClientRect().left-enemiesEl.getBoundingClientRect().left)};
   });
   console.log(width,stats);
   assert(stats.minGap>0 && stats.residual<1 && stats.hits===1);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
