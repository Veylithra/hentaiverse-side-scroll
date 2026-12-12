// Shared vector effects. Each project embeds its own copy.
const FXP = (() => {
  let level = 2, root = null, local = null, card = false, zoomEls = () => [];
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const COL = { phys:['#fff3d0','#ffc861'], fire:['#ffe08a','#ff5a1f'], cold:['#e8fbff','#62cfff'], elec:['#f3e6ff','#a77bff'], wind:['#e6fff0','#44e08a'], holy:['#fffbe0','#ffd04a'], dark:['#ead2ff','#7b2cff'], blood:['#ffd6d6','#ff3048'], heal:['#eafff2','#4fe38f'] };
  const ENV = {
    forest:{ kind:'leaf', cols:['#8fd65a','#c9e46a','#5fb84a','#e8d26a'], n:[0,9,18] },
    cave:{ kind:'mote', cols:['#b98cff','#7fd8ff','#e0c8ff'], n:[0,12,24] },
    ruins:{ kind:'dust', cols:['#ffe6a8','#fff4d6','#ffd27a'], n:[0,12,24] },
    _:{ kind:'mote', cols:['#ffe6a8','#d8c8ff'], n:[0,10,20] },
  };
  let env = ENV._, envId = '';
  // ── 캔버스 ──
  let burst, bctx, amb, actx, bk = 1, ak = 1;
  const parts = [], ambs = [];
  const detailBatches = { cast: [], burst: [], rim: [], accent: [] };
  let raf = 0, last = 0, slowUntil = 0, lateFrames = 0, trimUntil = 0, burstDirty = false, ambAcc = 0;
  const glowCache = new Map();
  function glow(c) {
    let g = glowCache.get(c); if (g) return g;
    g = document.createElement('canvas'); g.width = g.height = 32; const x = g.getContext('2d');
    const r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, c); r.addColorStop(.35, c); r.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = r; x.fillRect(0, 0, 32, 32); glowCache.set(c, g); return g;
  }
  function mkCanvas(cls) { const c = document.createElement('canvas'); c.className = `fxp-cv ${cls}`; c.setAttribute('aria-hidden', 'true'); return c; }
  function rootScale() { const r = root.getBoundingClientRect(); return r.width / (root.offsetWidth || 1) || 1; }
  function sizeCanvases() {
    if (!root) return;
    const w = root.offsetWidth, h = root.offsetHeight, s = rootScale();
    bk = Math.min(1.5, (devicePixelRatio || 1) * s) * (level < 2 ? .75 : 1);
    const c = burst;
    const nw = Math.max(1, Math.round(w * bk)), nh = Math.max(1, Math.round(h * bk));
    if (c.width !== nw || c.height !== nh) { c.width = nw; c.height = nh; }
    c.style.width = `${w}px`; c.style.height = `${h}px`;
    ak = Math.min(1, devicePixelRatio || 1) * .5;   // 배경 입자는 흐릿한 빛이라 절반 해상도로 충분
    const aw = Math.round(innerWidth * ak), ah = Math.round(innerHeight * ak);
    if (amb.width !== aw || amb.height !== ah) { amb.width = aw; amb.height = ah; }
  }
  const toVp = p => { const r = root.getBoundingClientRect(), s = r.width / (root.offsetWidth || 1); return { x: r.left + p.x * s, y: r.top + p.y * s }; };
  // Full-screen white flashes and inversion remain disabled; light is bounded to a target.
  function init(o) {
    prepareBrushes(o.textures);
    root = o.root; local = o.local; card = !!o.card; zoomEls = o.zoomEls || (() => []);
    burst = mkCanvas('fxp-burst'); amb = mkCanvas('fxp-amb');
    bctx = burst.getContext('2d'); actx = amb.getContext('2d');
    root.append(burst);
    (o.ambientHost || document.body).append(amb);
    addEventListener('resize', () => { sizeCanvases(); seedAmbient(true); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    setLevel(level);
  }
  function setLevel(n) {
    level = reduced() ? 0 : Math.max(0, Math.min(2, Number(n) || 0));
    if (!root) return;
    document.documentElement.dataset.fxp = String(level);
    sizeCanvases(); seedAmbient(true); kick();
  }
  const cap = () => [50, 140, 260][level];
  // ── 입자 ──
  function add(p) { if (parts.length >= cap()) parts.shift(); p.age = 0; parts.push(p); kick(); return p; }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function spray(at, n, o) {
    n = Math.round(n * [.35, .7, 1][level]);
    for (let i = 0; i < n; i++) {
      const a = o.dir != null ? o.dir + rnd(-o.spread, o.spread) : rnd(0, Math.PI * 2), v = rnd(o.v[0], o.v[1]);
      add({ x: at.x + rnd(-o.r || 0, o.r || 0), y: at.y + rnd(-(o.ry ?? o.r ?? 0), o.ry ?? o.r ?? 0), vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: o.g || 0, drag: o.drag ?? 1.6,
        life: rnd(o.life[0], o.life[1]), size: rnd(o.size[0], o.size[1]), col: o.cols[(Math.random() * o.cols.length) | 0], type: o.type, rot: rnd(0, 6.3), vr: rnd(-8, 8), add: o.add !== false });
    }
  }
  // Share one ring budget across host effects, critical hits and kills.
  // Nearby requests reuse the visible feedback instead of stacking glowing circles.
  function ringFx(at, r0, r1, col, life, width = 6) {
    if (!root || reduced()) return false;
    r1 = Math.min(160, Math.max(1, r1));
    let count = 0;
    for (const p of parts) if (p.type === 'ring' && p.age < p.life) {
      if (Math.hypot(at.x - p.x, at.y - p.y) < Math.min(r1, p.r1) * .9) return false;
      if (++count >= [1, 2, 3][level]) return false;
    }
    add({ x: at.x, y: at.y, vx: 0, vy: 0, ay: 0, drag: 0, life, size: Math.max(0, Math.min(r0, r1)), r1, col, type: 'ring', width: Math.min(width, 6), add: false });
    return true;
  }
  // Decorative layers have a small shared budget; damage feedback is never gated.
  function detail(kind, at) {
    const slots = detailBatches[kind];
    if (!root || !slots || reduced()) return false;
    const now = performance.now(), span = { cast: 1000, burst: 120, rim: 320, accent: 400 }[kind];
    while (slots.length && now - slots[0].t >= span) slots.shift();
    if (slots.length >= [1, 2, 2][level]) return false;
    if (slots.some(p => Math.hypot(at.x - p.x, at.y - p.y) < 140)) return false;
    slots.push({ x: at.x, y: at.y, t: now });
    return true;
  }
  // Read the visible actors together before the first hit mutates layout.
  let hitBoxes = null;
  function hitBox(el, actors) {
    if (!hitBoxes) {
      hitBoxes = new WeakMap();
      for (const actor of actors) if (actor) hitBoxes.set(actor, local(actor));
      requestAnimationFrame(() => { hitBoxes = null; });
    }
    return hitBoxes.get(el) || local(el);
  }
  function clearTransient() {
    hitBoxes = null;
    for (const animation of reactions.values()) animation.cancel();
    reactions.clear();
    parts.length = strokes.length = 0;
    lateFrames = trimUntil = slowUntil = 0; lightAt = finisher.last = -Infinity;
    burstDirty = true;
    root?.querySelectorAll?.('.fxp-local-light').forEach(el => el.remove());
    for (const slots of Object.values(detailBatches)) slots.length = 0;
    kick();
  }
  function kick() { if (!raf && root && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0; if (document.hidden) return;
    let dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;
    // Two slow frames during a burst shorten old trails, never the newest hit.
    if (strokes.length > 1 && dt > .025) lateFrames++;
    else lateFrames = Math.max(0, lateFrames - 1);
    if (lateFrames >= 2) { trimUntil = now + 480; lateFrames = 0; }
    const trim = now < trimUntil;
    if (now < slowUntil) dt *= .6;
    // 터지는 입자(매 프레임)
    if (strokes.length || parts.length || burstDirty) { bctx.setTransform(bk, 0, 0, bk, 0, 0); bctx.clearRect(0, 0, burst.width / bk, burst.height / bk); }
    burstDirty = parts.length + strokes.length > 0;
    for (let i=strokes.length-1; i>=0; i--) {
      const p=strokes[i];
      p.age += dt * (trim && p.age > .09 ? 2.4 : 1);
      if (p.age>=p.life) strokes.splice(i,1);
      else paint(bctx,p);
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt; if (p.age >= p.life) { parts.splice(i, 1); continue; }
      const t = p.age / p.life, d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.ay * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const a = p.type === 'ring' ? 1 - t : t < .15 ? t / .15 : 1 - (t - .15) / .85;
      bctx.globalAlpha = Math.max(0, a); bctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      const s = p.size;
      if (p.type === 'glow') bctx.drawImage(glow(p.col), p.x - s, p.y - s, s * 2, s * 2);
      else if (p.type === 'ring') {
        // Two tapered arcs leave the centre and the damage label clear.
        const radius = p.size + (p.r1 - p.size) * (1 - (1 - t) ** 3);
        const angle = .24 + .68 * t;
        bctx.strokeStyle = p.col;
        bctx.lineWidth = p.width * (1 - t) * .75 + .45;
        bctx.globalAlpha = (1 - t) ** 1.4 * .86;
        bctx.beginPath();
        bctx.arc(p.x, p.y, radius, angle, angle + 2.62);
        bctx.moveTo(p.x - Math.cos(angle) * radius, p.y - Math.sin(angle) * radius);
        bctx.arc(p.x, p.y, radius, angle + Math.PI, angle + Math.PI + 2.62);
        bctx.stroke();
      }
      else {
        bctx.save(); bctx.translate(p.x, p.y); bctx.rotate(p.type === 'streak' ? Math.atan2(p.vy, p.vx) : p.rot); bctx.fillStyle = p.col; bctx.beginPath();
        if (p.type === 'shard') { bctx.moveTo(0, -s); bctx.lineTo(s * .55, s * .7); bctx.lineTo(-s * .55, s * .5); }
        else if (p.type === 'leaf') bctx.ellipse(0, 0, s, s * .45, 0, 0, 6.283);
        else if (p.type === 'streak') bctx.rect(-s * 2.2, -s * .18, s * 4.4, s * .36);
        else bctx.rect(-s / 2, -s / 2, s, s * .7);
        bctx.fill(); bctx.restore();
      }
    }
    bctx.globalAlpha = 1; bctx.globalCompositeOperation = 'source-over';
    // 배경 환경 입자(초당 20번이면 충분)
    ambAcc += dt; if (ambs.length && ambAcc >= .05) { drawAmbient(ambAcc, now); ambAcc = 0; }
    if (strokes.length || parts.length || ambs.length) raf = requestAnimationFrame(tick);
  }
  // ── 환경(맵별로 살아 있는 배경) ──
  function seedAmbient(reset) {
    if (!amb) return;
    if (reset) ambs.length = 0;
    const n = env.n[level] || 0;
    while (ambs.length < n) ambs.push(newAmb(true));
    ambs.length = Math.min(ambs.length, n);
    if (!n) actx.clearRect(0, 0, amb.width, amb.height);
  }
  function newAmb(anywhere) {
    const W = innerWidth, H = innerHeight, k = env.kind;
    return { x: rnd(0, W), y: anywhere ? rnd(0, H) : k === 'leaf' ? -20 : H + 20, vx: k === 'leaf' ? rnd(10, 35) : rnd(-6, 6), vy: k === 'leaf' ? rnd(18, 40) : rnd(-18, -6),
      s: k === 'leaf' ? rnd(4, 8) : rnd(1.5, 3.5), col: env.cols[(Math.random() * env.cols.length) | 0], ph: rnd(0, 6.3), rot: rnd(0, 6.3), kx: 0, ky: 0 };
  }
  function drawAmbient(dt, now) {
    const W = innerWidth, H = innerHeight, k = env.kind;
    actx.setTransform(ak, 0, 0, ak, 0, 0); actx.clearRect(0, 0, W, H);
    for (let i = 0; i < ambs.length; i++) {
      const p = ambs[i]; p.ph += dt * 1.3;
      p.x += (p.vx + Math.sin(p.ph) * (k === 'leaf' ? 22 : 6) + p.kx) * dt; p.y += (p.vy + p.ky) * dt; p.kx *= .92; p.ky *= .92; p.rot += dt * 1.6;
      if (p.y > H + 30 || p.y < -30 || p.x > W + 30 || p.x < -30) { ambs[i] = newAmb(false); continue; }
      if (k === 'leaf') { actx.save(); actx.globalAlpha = .75; actx.translate(p.x, p.y); actx.rotate(p.rot); actx.scale(1, Math.abs(Math.cos(p.ph))); actx.fillStyle = p.col; actx.beginPath(); actx.ellipse(0, 0, p.s, p.s * .45, 0, 0, 6.283); actx.fill(); actx.restore(); }
      else { const tw = .45 + .55 * Math.abs(Math.sin(p.ph * (k === 'mote' ? 2.2 : 1))); actx.globalAlpha = tw * .8; actx.globalCompositeOperation = 'lighter'; const s = p.s * 3; actx.drawImage(glow(p.col), p.x - s, p.y - s, s * 2, s * 2); actx.globalCompositeOperation = 'source-over'; }
    }
    actx.globalAlpha = 1;
  }
  function setEnv(id) {
    const e = ENV[id] || ENV._; if (envId === id && env === e) return;
    envId = id; env = e; seedAmbient(true); kick();
  }
  // 큰 타격이면 근처 환경 입자가 밀려나고, 바닥에서 잎·먼지가 튄다
  function envKick(at, power) {
    if (level < 1) return;
    const v = toVp(at);
    for (const p of ambs) { const dx = p.x - v.x, dy = p.y - v.y, d = Math.hypot(dx, dy) || 1; if (d < 360) { const f = (360 - d) / 360 * 260 * power; p.kx += dx / d * f; p.ky += dy / d * f - 40 * power; } }
    const k = env.kind, floor = at.floor ?? at.y;
    spray({ x: at.x, y: floor }, k === 'leaf' ? 8 : 10, { dir: -Math.PI / 2, spread: 1.1, v: [90, 260], g: 420, drag: 1.2, life: [.6, 1.1], size: k === 'leaf' ? [4, 7] : [2, 4], cols: env.cols, type: k === 'leaf' ? 'leaf' : 'glow', add: k !== 'leaf', r: (at.w || 60) * .3, ry: 4 });
  }
  // Vector strokes live in actor space. Each hit gets a fixed seed and a single
  // timeline, so the silhouette stays coherent across frames and refresh rates.
  const strokes = [];
  const TAU = Math.PI * 2;
  const duration = { phys:.27, blood:.29, fire:.46, cold:.47, elec:.31, holy:.48, wind:.38, dark:.46, heal:.64 };
  const ease = t => 1 - (1 - t) ** 3;
  function stroke(at, elem, crit, kind = 'hit') {
    const trim = performance.now() < trimUntil;
    const limit = trim ? 10 : [10, 16, 24][level];
    while (strokes.length >= limit) strokes.shift();
    const size = Math.max(38, Math.min(118, (at.w || 100) * (card ? .59 : .54)));
    // Keep up to two dimming trails under the new contact.
    let intensity = 1, overlap = 0;
    for (let i=strokes.length-1; i>=0; --i) {
      const old=strokes[i];
      if (old.kind!==kind || Math.hypot(at.x-old.x,at.y-old.y) > size*.28) continue;
      if (++overlap > level || trim) strokes.splice(i,1);
      else { old.intensity*=.58; intensity=.93; }
    }
    strokes.push({ intensity, x:at.x, y:at.y, elem, kind, crit, seed:rnd(-.14,.14), size, age:0,
      life:kind === 'cast' ? .56 : kind === 'kill' ? .52 : duration[elem] || .3 });
    kick();
  }
  // The two builds supply their own artwork. Feather cut-off edges once per
  // texture, before combat, instead of creating images or masks on each hit.
  const brushes = new Map();
  function prepareBrushes(textures) {
    for (const [name,src] of Object.entries(textures || {})) {
      const im = new Image();
      im.onload = () => {
        const tile = document.createElement('canvas');
        const w = tile.width = tile.height = Math.min(384, im.naturalWidth);
        const ctx = tile.getContext('2d');
        ctx.drawImage(im,0,0,w,w);
        const mask = ctx.createRadialGradient(w/2,w/2,w*.32,w/2,w/2,w*.50);
        mask.addColorStop(0,'#000'); mask.addColorStop(1,'transparent');
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = mask; ctx.fillRect(0,0,w,w);
        brushes.set(name,tile);
      };
      im.src = src;
    }
  }
  function stamp(c, name, w, h, y, a, angle=0) {
    const tile=brushes.get(name);
    if (!tile || a<=0) return;
    c.save(); c.globalAlpha*=Math.min(1,a); c.translate(0,y); c.rotate(angle);
    c.drawImage(tile,-w/2,-h/2,w,h); c.restore();
  }
  function beam(c,x,y,w,h,color,alpha) {
    c.save(); c.globalAlpha*=alpha;
    c.drawImage(glow(color),x-w,y-h,w*2,h*2); c.restore();
  }
  function flare(c,x,y,r,color) {
    beam(c,x,y,r,r*.055,color,.68);
    beam(c,x,y,r*.16,r*.16,color,.7);
    beam(c,x,y,r*.025,r*.52,'#fffaf0',.8);
  }
  // A swept, tapered edge follows the leading point. The back of the stroke
  // breaks into two much thinner glints on the recovery frames.
  function sweep(c,t,angle,light,edge,bend) {
    const u=ease(Math.min(1,t*2.5)), k=1-t;
    c.save(); c.rotate(angle); c.translate(78*(u-1),0);
    const head=125*u, tail=-106+114*t*t;
    for (const [dy,w,col,a] of [[0,25,edge,.32],[0,10,edge,.85],[0,4,light,1],[11,1.6,light,.72],[-9,1,edge,.9]]) {
      c.save(); c.translate(0,dy); c.globalAlpha*=a;
      c.fillStyle=col; c.beginPath(); c.moveTo(tail,bend);
      c.quadraticCurveTo(20,-bend,head,0);
      c.quadraticCurveTo(20,-bend+w*k,tail,bend);
      c.fill(); c.restore();
    }
    flare(c,head*.78,-bend*.14,22*k,light); c.restore();
  }
  function frost(c,t,light) {
    const u=ease(Math.min(1,t*2.8));
    for(let i=0;i<(level?10:5);i++){
      const a=i*2.4, h=(27+i%4*9)*(1-t), w=h*.16;
      c.save(); c.rotate(a); c.translate(0,-(16+i%3*18)*u-t*47);
      c.rotate(t*(i%2?1:-1));
      c.beginPath(); c.moveTo(0,-h); c.lineTo(w,0); c.lineTo(-w*.3,h*.17);
      c.lineTo(-w*1.4,-h*.1); c.closePath();
      c.fillStyle='#367ced'; c.fill(); c.lineWidth=1; c.strokeStyle=light; c.stroke();
      c.beginPath(); c.moveTo(0,-h); c.lineTo(w,0); c.lineTo(-w*.45,-h*.18);
      c.fillStyle=light; c.fill(); c.restore();
    }
  }
  function lightning(c,t,seed) {
    const k=1-t;
    for(let i=0;i<3;i++){
      c.save(); c.rotate((i-1)*1.9);
      c.beginPath(); c.moveTo(0,0);
      for(let j=1;j<=9;j++){
        const x=j*3+Math.sin(j*3.7+seed*10+i)*13;
        c.lineTo(x,-j*13);
        if(j===4){c.lineTo(x-29,-58);c.lineTo(x-44,-79);c.moveTo(x,-j*13);}
      }
      for(const [color,w,a] of [['#652bff',12,.25],['#a076ff',5,.72],['#f4fcff',2,1]]){
        c.save(); c.globalAlpha*=a; c.lineWidth=w*k; c.strokeStyle=color; c.stroke(); c.restore();
      }
      c.restore();
    }
  }
  function paint(c,p) {
    const t=p.age/p.life, u=ease(Math.min(1,t*2.7)), k=1-t;
    const [light,edge]=COL[p.elem] || COL.phys;
    const scale=p.size/100 * (p.crit?1.12:1);
    c.save(); c.translate(p.x,p.y); c.scale(scale,scale);
    c.globalCompositeOperation='screen';
    c.globalAlpha=Math.min(1,k*k*2.2)*p.intensity;
    if (p.kind==='cast') {
      if (card && p.elem==='heal') stamp(c,'heal',175,205,-48-26*t,.93);
      else if(!card) {
        c.save(); c.scale(1,.34); stamp(c,'magiccircle',214*u,214*u,0,.86,t*.9); c.restore();
      }
      beam(c,0,0,88*u,10,edge,.65);
      for(let i=0;i<5;i++){
        const a=i*TAU/5+t*1.7;
        flare(c,Math.cos(a)*u*75,Math.sin(a)*u*15-t*23,15,light);
      }
    } else if (p.kind==='kill') {
      const r=115+144*u;
      stamp(c,card?'shatter':'dust',r,r,12*t,.9,p.seed+t*.18);
      for(let i=0;i<7;i++){
        const a=i*2.4+p.seed;
        flare(c,Math.cos(a)*r*.42,Math.sin(a)*r*.42-18*u+58*t*t,20*k,light);
      }
    } else {
      c.rotate(p.seed);
      const e=p.elem, slash=e==='phys'||e==='blood';
      const w=112+116*u+24*t;
      beam(c,0,0,76,54,edge,.24*k);
      if(slash){
        const angle=e==='blood' ? .64 : -.56;
        if(card) stamp(c,p.crit?'cross':'slash',w,w,0,.93,angle+.57);
        sweep(c,t,angle,light,edge,14);
        if(p.crit && !card) sweep(c,t,angle+1.27,light,edge,-16);
      } else if(card) {
        const spin=e==='dark'?-.96:e==='wind' ? .59 : 0;
        const rising=e==='fire'||e==='cold'||e==='elec'||e==='holy';
        stamp(c,e,w,w,rising?38-24*u-24*t:0,.96,spin*t);
      } else if(e==='fire') {
        stamp(c,'explosion',w,w,0,.9,t*.12);
        for(let i=0;i<7;i++){
          const x=Math.sin(i*7.1)*62*u,y=31-(55+13*(i%5))*u-45*t;
          beam(c,x,y,9*k,32*k,i%2?'#ff581a':'#ffbb39',.7);
        }
      } else if(e==='cold') {
        frost(c,t,light); beam(c,0,0,38,52,'#46bfff',.6*k);
      } else if(e==='elec') lightning(c,t,p.seed);
      else if(e==='wind'){
        for(let i=0;i<3;i++){
          c.save(); c.translate((i-1)*15,(i-1)*21-24*t);
          sweep(c,t,-.32+i*.19,light,edge,i%2?54:-56); c.restore();
        }
      } else if(e==='holy') {
        beam(c,0,-12,24*k,143,edge,.72);
        beam(c,0,-12,6*k,146,light,.97);
        for(let i=-2;i<=2;i++) flare(c,i*31,Math.cos(i*3.6)*34-57*t,22*k,light);
      } else if(e==='dark'){
        c.rotate(-t*2.3);
        for(let i=0;i<3;i++){
          c.rotate(TAU/3); c.save(); c.translate(0,-61*(1-u*.56));
          sweep(c,t,-.2,light,edge,64); c.restore();
        }
      }
      if(!card && level && e!=='fire')stamp(c,'hitspark',w*.84,w*.84,0,.58*k,p.seed);
      if(p.crit || slash) flare(c,0,0,105*k,light);
      if (level && p.intensity===1 && t<.36) beam(c,0,0,36,24,'#fff8cf',.74*(1-t/.36));
    }
    c.restore();
  }


  // Hold the contact pose on the inner artwork. Input and combat keep moving.
  const reactions = new Map();
  function recoil(el, at, crit, elem, color) {
    if (!el?.animate) return;
    const prev=reactions.get(el);
    if(prev) prev.cancel();
    const sign=elem==='blood' ? -1 : 1;
    const dx=sign*Math.min(crit?14:8,(at.w||100)*.08)*(level?1:.55)*(card ? .42 : 1);
    const rise=elem==='wind' ? -12 : crit ? -5 : -2;
    const base={translate:'0 0',scale:'1',rotate:'0deg'};
    const contact={translate:dx*.25+'px 0',scale:crit?'1.05 .91':'1.03 .96',rotate:'0deg'};
    const peak={translate:dx+'px '+rise+'px',scale:'.98 1.035',rotate:sign*(crit?5:2)+'deg'};
    if(card) {
      const flat='perspective(580px) rotateY(0deg)';
      base.transform=flat; contact.transform=flat;
      peak.transform='perspective(580px) rotateY('+sign*(crit?19:11)+'deg)';
      contact.boxShadow='inset 0 0 0 3px '+color+',0 0 14px '+color;
      peak.boxShadow='inset 0 0 0 1px '+color+',0 0 6px '+color;
    }
    const a=el.animate([base,{...contact,offset:.055},{...contact,offset:crit ? .20 : .13},
      {...peak,offset:.37},{...base,translate:(-dx*.13)+'px 0',offset:.72},base],
      {duration:crit?300:225,easing:'linear'});
    if(!a) return;
    reactions.set(el,a);
    a.onfinish=()=>{ if(reactions.get(el)===a) reactions.delete(el); };
  }
  function cast(at, elem) {
    if (!detail('cast',at)) return;
    stroke(at,elem,false,'cast');
    spray(at,9,{dir:-Math.PI/2,spread:.22,v:[85,180],g:-45,life:[.36,.64],size:[2,4],
      cols:COL[elem]||COL.phys,type:'glow',r:Math.min(75,(at.w||98)*.48),ry:4});
  }
  function hit({el,at,elem,crit,amount}) {
    if(!root || reduced()) return;
    const col=COL[elem] || COL.phys;
    const heavy=crit || amount>5000;
    recoil(el,at,crit,elem,col[1]);
    stroke(at,elem,crit);
    if(level && detail('rim',at)) light(at,col[1],crit ? .13 : .085);
    const accent=performance.now()>=trimUntil && detail('accent',at);
    const up=elem==='fire'||elem==='holy';
    spray(at,accent?(heavy?15:9):3,{dir:up?-Math.PI/2:elem==='blood'?Math.PI:0,spread:up ? .72 : 1.55,
      v:[155,heavy?490:345],g:up?-140:370,drag:1.45,life:[.22,.49],size:[2,5],cols:col,
      type:elem==='cold'?'shard':up?'glow':'streak',r:9});
    if (heavy && detail('burst',at)) {
      ringFx(at,10,Math.min(142,(at.w||100)*.84),col[0],.29,crit?5:3);
      if(!card) envKick(at,crit?1:.65);
    }
  }
  function kill({at,elem,last}) {
    if (!root || reduced()) return;
    const col=COL[elem] || COL.phys;
    stroke(at,elem,false,'kill');
    spray(at,last?22:12,{dir:-1.32,spread:1.33,v:[100,315],g:490,drag:.8,life:[.44,.83],size:[3,8],
      type:'shard',cols:[...col,'#e5b360'],r:Math.min(60,(at.w||80)*.34),ry:18,add:false});
    ringFx(at,15,Math.min(145,(at.w||100)*.95),col[1],.42,4);
    if(last) finisher();
  }
  function bounce(el) {
    if (!el || level < 1 || !el.animate) return;
    el.animate([{ scale:'1' }, { scale:'1.045 .94',offset:.32 }, { scale:'.99 1.02',offset:.64 },{ scale:'1' }],{duration:260,easing:'ease-out'});
  }

  let lightAt = -Infinity;
  function light(at, color, power = .12) {
    if (!root || level < 1 || reduced()) return;
    const now = performance.now(); if (now - lightAt < 90) return; lightAt = now;
    const el = document.createElement('i'); el.className = 'fxp-local-light';
    const w = Math.min(220, Math.max(48, (at.w || 80) * 1.4));
    const h = Math.min(240, Math.max(64, (at.h || 100) * 1.2));
    el.style.cssText = `left:${at.x}px;top:${at.y}px;width:${w}px;height:${h}px;--c:${color};--p:${Math.min(.16, power)}`;
    root.append(el); setTimeout(() => el.remove(), 260);
  }
  // Last hit: short particle slowdown and a restrained actor-group punch.
  function finisher() {
    if (level < 1 || reduced()) return;
    const now = performance.now(); if (now - (finisher.last ?? -Infinity) < 500) return; finisher.last = now;
    slowUntil = now + 220;
    // Subtle actor-group punch, never the viewport or the whole document.
    for (const actor of zoomEls()) {
      if (!actor || actor === root || actor === document.body || !actor.animate) continue;
      actor.animate([{ scale:'1' }, { scale:'1.025', offset:.3 }, { scale:'1' }], { duration:280, easing:'ease-out' });
    }
  }
  // The newest number stays at contact. Move earlier numbers as a group
  // without querying layout or delaying the next event.
  const labels = new WeakMap();
  function stackDamage(actor, label) {
    const older = (labels.get(actor) || []).filter(node => node.isConnected);
    older.unshift(label);
    if (older.length > 3) {
      const retiring = older.pop();
      retiring.animate([{opacity:.55},{opacity:0}],{duration:90,fill:'forwards'}).onfinish=()=>retiring.remove();
    }
    for (let i=1;i<older.length;i++) older[i].dataset.rank=String(i);
    labels.set(actor,older);
  }
  // Low HP: a steady border on the profile, without a viewport overlay.
  function crisis(on) { if (root) root.dataset.crisis = on ? '1' : '0'; }
  // HP 잔상 바: 줄어들면 흰 잔상이 늦게 따라온다
  function ghost(track, ratio) {
    if (!track) return; let g = track.querySelector(':scope > .fxp-ghost');
    if (!g) { g = document.createElement('i'); g.className = 'fxp-ghost'; track.prepend(g); }
    const r = Math.max(0, Math.min(1, Number(ratio))); if (!Number.isFinite(r)) return;
    const prev = Number(g.dataset.r);
    if (!Number.isFinite(prev) || r >= prev) { g.style.transition = 'none'; g.style.width = `${r * 100}%`; void g.offsetWidth; g.style.transition = ''; }
    else g.style.width = `${r * 100}%`;
    g.dataset.r = String(r);
  }
  // 네임드 오라: 카드·몬스터 뒤에 도는 마법진과 공전하는 룬 조각
  function aura(el, on = true, floor = false) {
    if (!el) return; let a = el.querySelector(':scope > .fxp-aura');
    if (!on || level < 1) { a?.remove(); return; }
    if (a) return;
    a = document.createElement('i'); a.className = `fxp-aura${floor ? ' floor' : ''}`; a.setAttribute('aria-hidden', 'true');
    a.innerHTML = '<svg viewBox="-50 -50 100 100"><circle r="46" class="o"/><circle r="38" class="i"/><path class="s" d="M0-38L33 19H-33Z M0 38L-33-19H33Z"/></svg>' + '<b></b>'.repeat(level >= 2 ? 6 : 3);
    el.prepend(a);
  }
  return { ring:ringFx, hitBox, detail, clearTransient, init, setLevel, get level() { return level; },
    stackDamage, cast, hit, kill, bounce, crisis, ghost, aura, setEnv, colors:COL };
})();
