// Regress a frame timestamp earlier than the effect's scheduling time.
'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const callbacks=[],arcs=[];let now=1000;
const ctx=new Proxy({}, {get:(_,key)=>key==='arc'?(x,y,r)=>{assert(r>=0,'Circle radius must stay non-negative');arcs.push(r);}:key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}});
function el(){return {style:{},dataset:{},width:1600,height:900,offsetWidth:1600,offsetHeight:900,classList:{add(){},remove(){},contains(){return false;}},getBoundingClientRect(){return {left:0,top:0,width:1600,height:900};},getContext(){return ctx;},setAttribute(){},append(){},prepend(){},remove(){}};}
const root=el(),document={body:el(),documentElement:{dataset:{}},hidden:false,createElement:el,addEventListener(){}};
let source=fs.readFileSync(path.join(__dirname,'../src/ui/fxplus.js'),'utf8');
source=source.replace('init, setLevel, get level()',"trails:()=>strokes.map(p=>p.intensity), probe:()=>parts.filter(p=>p.type==='ring').length, init, setLevel, get level()");
const sandbox={document,performance:{now:()=>now},innerWidth:1600,innerHeight:900,devicePixelRatio:1,matchMedia:()=>({matches:false}),addEventListener(){},requestAnimationFrame(fn){callbacks.push(fn);return callbacks.length;},setTimeout(){return 1;},clearTimeout(){}};
vm.runInNewContext(source+';this.fx=FXP;',sandbox);const fx=sandbox.fx;
fx.init({root});fx.setLevel(0);fx.ring({x:30,y:30},1,160,'#fff',.4,3);
callbacks.shift()(900);assert.equal(arcs[0],1,'Earlier RAF timestamp must not reverse particle age');
for(const level of [0,1,2]){
 fx.clearTransient();fx.setLevel(level);
 for(let i=0;i<500;i++)fx.ring({x:i*200,y:50},1,200,'#fff',.4,3);
 assert.equal(fx.probe(),[1,2,3][level]);
 fx.clearTransient();assert.equal(fx.probe(),0);
 assert(fx.detail('cast',{x:100,y:100}));assert(!fx.detail('cast',{x:100,y:100}));
 now+=1001;assert(fx.detail('cast',{x:100,y:100}));fx.clearTransient();assert(fx.detail('cast',{x:100,y:100}));
}
for (const level of [0,1,2]) {
 fx.clearTransient();fx.setLevel(level);
 const hit=()=>fx.hit({at:{x:80,y:80,w:110,h:130},elem:'phys',amount:100});
 for(let n=0;n<12;n++)hit();
 assert.equal(fx.trails().length,level+1);
 assert(fx.trails().every((v,i,a)=>!i||v>a[i-1]));
 if(level===2){
   for(let n=0;n<2;n++){now+=35;callbacks.shift()(now);}
   hit();assert.equal(fx.trails().length,1,'Drop old trails after consecutive slow frames');
   now+=550;hit();assert.equal(fx.trails().length,2,'Restore overlap after recovery');
 }
 fx.clearTransient();assert.equal(fx.trails().length,0);
}
console.log('PASS: adaptive overlap, recovery, earlier RAF timestamp, 1500 ring requests, spatial reuse, expiration and reset.');
