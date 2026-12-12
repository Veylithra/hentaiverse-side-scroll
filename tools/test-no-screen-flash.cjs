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
fx.init({root:battle,local:battle,stage,ambientHost:body,zoomEls:()=>[battle]});
for (const level of [0,1,2]) {
  fx.setLevel(level);
  for (const elem of ['phys','fire','cold','elec','wind','holy','dark']) {
    const at={x:600,y:400,w:90,h:120,floor:600};
    fx.hit({el:actor,at,elem,crit:true,amount:20000});
    fx.kill({el:actor,at,elem,last:true});
    fx.impact(at);fx.pan();fx.finisher(at);fx.crisis(true);fx.crisis(false);
  }
}
assert.equal(created.filter(el=>/fxp-(impact|light|pillar|crisis)/.test(el.className||'')).length,0);
assert.equal(animations.filter(a=>a.el===battle||a.el===stage||a.el===body).length,0);
for (const {frames} of animations) for(const frame of frames) {
  assert(!/invert\(/.test(frame.filter||''));
  for(const m of (frame.filter||'').matchAll(/brightness\(([\d.]+)\)/g))assert(Number(m[1])<=1);
}
assert(animations.length>0,'Local actor feedback should continue');
const app = fs.readFileSync(path.join(root, 'src/ui/app.js'),'utf8');
assert(!/spawn\('(?:death-flash|fx-vignette)/.test(app));
assert(!/flashEl|function flash\(/.test(app));
const shake=app.match(/^function shake\([^\n]*\{[^\n]*\}/m);
assert(shake,'Screen shake compatibility hook is present');
assert(!/animate|restart|setProperty/.test(shake[0]));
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
  assert(html.includes('full-screen impact frames are permanently removed'));
  const expectedLang=name.includes('.zh-CN.')?'zh-CN':name.includes('.zh-TW.')?'zh-TW':name.includes('.ja.')?'ja':name.includes('.en.')?'en':'ko';
  assert(html.includes('lang="'+expectedLang+'"'),expectedLang);
  const header=built.slice(0,built.indexOf('// ==/UserScript=='));
  const version=header.match(/@version\s+(\S+)/)[1];
  assert.equal(version,expectedVersion);
  count++;
}
assert.equal(count,5);
console.log('PASS: 3 effect levels × 7 elements; no viewport overlays or screen motion; local feedback retained; all 5 locale bundles and iframe scripts compile.');
