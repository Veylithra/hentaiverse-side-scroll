'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const entry = fs.readdirSync(path.join(root,'src')).find(n=>n.endsWith('.user.js'));
const expectedVersion = fs.readFileSync(path.join(root,'src',entry),'utf8').match(/@version\s+(\S+)/)[1];
const shared = fs.readFileSync(path.join(root, 'src/ui/fxplus.js'), 'utf8');
const created = [], animations = [], timers = [];
const context2d = new Proxy({}, { get: (_, key) => key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {} });
function element(tag = 'div') {
  const el = { tagName:tag, children:[], dataset:{}, offsetWidth:1600, offsetHeight:900,
    style:{ setProperty() {} }, classList:{ add() {}, remove() {}, toggle() {} },
    append(...nodes) { this.children.push(...nodes); }, prepend(...nodes) { this.children.unshift(...nodes); },
    setAttribute() {}, getContext() { return context2d; }, querySelector() { return null; },
    getBoundingClientRect() { return { left:0, top:0, width:1600, height:900 }; },
    animate(frames) { animations.push({ el:this, frames }); return {}; }, remove() {} };
  return el;
}
const body = element('body'), battle = element('main'), stage = element('stage'), actor = element('actor');
const document = { body, documentElement:{dataset:{}}, hidden:false, addEventListener() {},
  createElement(tag) { const el=element(tag);created.push(el);return el; },
  createElementNS() { throw new Error('No viewport distortion filter may be created'); },
  getAnimations() { throw new Error('Do not retime all document animations'); } };
const scope = vm.createContext({ document, innerWidth:1600, innerHeight:900, devicePixelRatio:1,
  performance:{now:()=>1000}, matchMedia:()=>({matches:false}), addEventListener() {},
  requestAnimationFrame:()=>1, setTimeout(fn) { timers.push(fn);return timers.length; }, clearTimeout() {}, console });
vm.runInContext(shared+'\nthis.FXP = FXP;', scope);
const fx = scope.FXP;
fx.init({root:battle,local:battle,stage,ambientHost:body,zoomEls:()=>[battle,actor]});
for (const level of [0,1,2]) {
  fx.setLevel(level);
  for (const elem of ['phys','fire','cold','elec','wind','holy','dark']) {
    const at={x:600,y:400,w:90,h:120,floor:600};
    fx.hit({el:actor,at,elem,crit:true,amount:20000});
    fx.kill({el:actor,at,elem,last:true});
    fx.finisher(at);fx.crisis(true);fx.crisis(false);
  }
}
assert.equal(created.filter(el=>/fxp-(impact|light|pillar|crisis)/.test(el.className||'')).length,0);
assert.equal(animations.filter(a=>a.el===battle||a.el===stage||a.el===body).length,0);
for (const {frames} of animations) for(const frame of frames) {
  assert(!/invert\(/.test(frame.filter||''));
  for(const m of (frame.filter||'').matchAll(/brightness\(([\d.]+)\)/g))assert(Number(m[1])<=1.25);
}
assert(animations.length>0,'Local actor feedback should continue');
const app = fs.readFileSync(path.join(root, 'src/ui/app.js'),'utf8');
assert(!/spawn\('(?:death-flash|fx-vignette)/.test(app));
assert(!/flashEl|function flash\(/.test(app));
const shake=app.match(/^function shake\([^\n]*\{[\s\S]*?^\}/m);
assert(shake,'Soft screen shake is present');
let appliedShake=false;
const shakeScope={matchMedia:()=>({matches:false}),performance:{now:()=>1000},lowFx:()=>false,
  app:{style:{setProperty(name,v){assert(name==='--sk');assert(parseFloat(v)<=4);appliedShake=true;}}},
  restart(el,cls,duration){assert(duration<=200);},
  stage:{animate(frames,options){appliedShake=true;assert(options.duration<=200);for(const f of frames)for(const n of (f.translate||'').matchAll(/(-?[\d.]+)px/g))assert(Math.abs(Number(n[1]))<=3.5);}}
};
vm.runInNewContext(shake[0]+';shake(999);',shakeScope);
assert(appliedShake,'Hit response must not be a no-op');
const lights=created.filter(el=>el.className==='fxp-local-light');
assert(lights.length>0,'Target-local light is restored');
for(const el of lights){const css=el.style.cssText;assert(Number(css.match(/width:([\d.]+)px/)[1])<=220);assert(Number(css.match(/height:([\d.]+)px/)[1])<=240);assert(Number(css.match(/--p:([\d.]+)/)[1])<=.16);}
for(const el of created.filter(el=>el.className==='fxp-local-pillar'))assert(Number(el.style.cssText.match(/height:([\d.]+)px/)[1])<=240);

let count=0;
for(const name of fs.readdirSync(path.join(root,'dist')).filter(n=>n.endsWith('.user.js'))) {
  const built=fs.readFileSync(path.join(root,'dist',name),'utf8');
  new vm.Script(built,{filename:name});
  const start=built.indexOf('const UI_DOCUMENT = ');
  assert(start>=0,name);
  const end=built.indexOf(';\n',start);
  const html=JSON.parse(built.slice(start+'const UI_DOCUMENT = '.length,end));
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  for(const [,js] of scripts) new vm.Script(js,{filename:name+':iframe'});
  assert(!/backdrop-filter:grayscale\(1\) invert\(1\)|mix-blend-mode:difference/.test(html));
  assert(!/flashEl|spawn\('(?:death-flash|fx-vignette)/.test(html));
  assert(html.includes('Combat feedback stays local'));
  assert(html.includes('Brief light at the target only'));
  assert(html.includes('.fxp-impact,.fxp-light,.fxp-pillar,.fxp-crisis{display:none!important}'));
  const art = entry.includes('Card-Battle') ? 'cardfx' : 'impact';
  for (const name of ['slash','cross','fire','cold','elec','wind','holy','dark','spark','crit','shatter','heal']) {
    const bytes = fs.readFileSync(path.join(root,'assets',art,name+'.webp'));
    assert(html.includes(bytes.toString('base64')), 'Missing local impact art: '+name);
  }
  assert(!html.includes(entry.includes('Card-Battle')?'Veylithra/hentaiverse-side-scroll/':'Veylithra/hentaiverse-card-battle/'));
  const expectedLang=name.includes('.zh-CN.')?'zh-CN':name.includes('.zh-TW.')?'zh-TW':name.includes('.ja.')?'ja':name.includes('.en.')?'en':'ko';
  assert(html.includes('lang="'+expectedLang+'"'),expectedLang);
  const header=built.slice(0,built.indexOf('// ==/UserScript=='));
  const version=header.match(/@version\s+(\S+)/)[1];
  assert.equal(version,expectedVersion);
  count++;
}
assert.equal(count,5);
console.log('PASS: 3 effect levels × 7 elements; no viewport flashes; bounded target light, restored shake within limits; all 5 locale bundles and iframe scripts compile.');
