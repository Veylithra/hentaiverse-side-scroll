// ══════════ 연출 강화 모듈 FXP (카드배틀·횡스크롤 공용, 같은 파일) ══════════
// 원본 그림은 건드리지 않고 위에 겹치는 방식. 이미지 파일 없이 캔버스·CSS로 그려 추가 다운로드가 없다.
// 강도 level: 0 낮음(가독성 연출만) · 1 보통 · 2 높음(굴절·배경 깊이·환경 입자 많이)
// 쓰는 쪽(host)이 init({root, ambientHost, zoomEls}) 후 hit/kill/... 를 부른다.
const FXP = (() => {
  let level = 2, root = null, ambientHost = null, zoomEls = () => [];
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const COL = { phys:['#fff3d0','#ffc861'], fire:['#ffe08a','#ff5a1f'], cold:['#e8fbff','#62cfff'], elec:['#f3e6ff','#a77bff'], wind:['#e6fff0','#44e08a'], holy:['#fffbe0','#ffd04a'], dark:['#ead2ff','#7b2cff'], blood:['#ffd6d6','#ff3048'] };
  const ENV = {
    forest:{ kind:'leaf', cols:['#8fd65a','#c9e46a','#5fb84a','#e8d26a'], n:[0,9,18] },
    cave:{ kind:'mote', cols:['#b98cff','#7fd8ff','#e0c8ff'], n:[0,12,24] },
    ruins:{ kind:'dust', cols:['#ffe6a8','#fff4d6','#ffd27a'], n:[0,12,24] },
    _:{ kind:'mote', cols:['#ffe6a8','#d8c8ff'], n:[0,10,20] },
  };
  let env = ENV._, envId = '';
  // ── 캔버스 ──
  let burst, bctx, decal, dctx, amb, actx, bk = 1, ak = 1;
  const parts = [], ambs = [];
  const detailBatches = { cast: [], burst: [], rim: [], accent: [] };
  let raf = 0, last = 0, slowUntil = 0, frame = 0, burstDirty = false, ambAcc = 0;
  const glowCache = new Map();
  function glow(c) {
    let g = glowCache.get(c); if (g) return g;
    g = document.createElement('canvas'); g.width = g.height = 32; const x = g.getContext('2d', {willReadFrequently:true});
    const r = x.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, c); r.addColorStop(.35, c); r.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = r; x.fillRect(0, 0, 32, 32); glowCache.set(c, g); return g;
  }
  // Pool decoded sprites per artwork. No timer or per-frame style writes for each spark.
  const spriteBins = new Map(), activeSprites = new Set();
  let host, art;
  function acquire(name) {
    const bin = spriteBins.get(name);
    if (bin?.length) return bin.pop();
    const src = art?.[name];
    if (!src) return null;
    const img = document.createElement('img');
    img.alt = ''; img.src = src; img.fxKey = name;
    return img;
  }
  function recycle(img) {
    img.remove();
    activeSprites.delete(img);
    const bin = spriteBins.get(img.fxKey);
    if (bin && bin.length < 8) bin.push(img);
  }
  function initArt(o) {
    host = o.host; art = o.art;
    if (!art) return;
    const queue = ['slash','cross','spark','crit','fire','cold','elec','wind','holy','dark','heal','shatter'];
    for (const key of queue) spriteBins.set(key, []);
    const idle = fn => window.requestIdleCallback ? window.requestIdleCallback(fn) : setTimeout(fn, 60);
    function prepare() {
      const key = queue.shift(), bin = spriteBins.get(key);
      if (!bin.length) {
        const img = acquire(key);
        if (img) {
          bin.push(img);
          if (img.decode) img.decode().catch(() => {});
        }
      }
      if (queue.length) idle(prepare);
    }
    idle(prepare);
    idle(() => { if (level > 0 && !reduced()) holyTextures(); });
  }
  function sprite(name, at, size, { rot = 0, dur = 520, cls = '', hue = 0 } = {}) {
    const img = acquire(name);
    if (!img) return null;
    img.className = 'fxs ' + cls;
    img.style.cssText = `left:${at.x}px;top:${at.y}px;width:${size}px;height:${size}px;--r:${rot}deg;animation-duration:${dur}ms;${hue ? 'filter:hue-rotate('+hue+'deg)' : ''}`;
    img.fxUntil = performance.now() + dur + 40;
    activeSprites.add(img);
    host.append(img);
    kick();
    return img;
  }
  // A small cached texture replaces each gradient, shadow and compositing layer.
  const textures = new Map(), sparksLive = [], spares = [];
  // Keep the same 4-degree rays and glow. Rasterize each colour once at a
  // fixed size so animated scaling does not repaint a conic gradient.
  function castRing(at, color) {
    const key = 'circle' + color;
    if (!spriteBins.has(key)) spriteBins.set(key, []);
    let circle = spriteBins.get(key).pop();
    if (!circle) {
      circle = document.createElement('canvas');
      circle.className = 'circle'; circle.fxKey = key;
      circle.width = 448; circle.height = 228;
      const c = circle.getContext('2d', {willReadFrequently:true});
      c.translate(224,114);
      c.beginPath(); c.ellipse(0,0,180,70,0,0,Math.PI*2);
      c.strokeStyle = color; c.lineWidth = 2;
      c.shadowColor = color; c.shadowBlur = 22;
      c.stroke(); c.stroke(); c.stroke();
      c.shadowBlur = 0; c.clip();
      c.fillStyle = color; c.globalAlpha = .45;
      for (let degree=-90;degree<270;degree+=22) {
        c.beginPath(); c.moveTo(0,0);
        c.arc(0,0,182,degree*Math.PI/180,(degree+4)*Math.PI/180);
        c.fill();
      }
    }
    circle.style.cssText = `left:${at.x}px;top:${at.y+at.h*.38}px;width:${at.w*2.24}px;height:${at.w*1.14}px`;
    circle.fxUntil = performance.now()+920;
    activeSprites.add(circle);
    host.append(circle);
    kick();
  }

  function texture(colors, shard) {
    const key = colors[0] + colors[1] + shard;
    if (textures.has(key)) return textures.get(key);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d', {willReadFrequently:true});
    if (shard) {
      const grad = c.createLinearGradient(16,10,48,54);
      grad.addColorStop(0,colors[0]); grad.addColorStop(1,colors[1]);
      c.fillStyle = grad; c.beginPath(); c.moveTo(32,10); c.lineTo(48,28);
      c.lineTo(38,54); c.lineTo(16,41); c.closePath(); c.fill();
    } else {
      const grad = c.createRadialGradient(32,32,0,32,32,32);
      grad.addColorStop(0,colors[0]); grad.addColorStop(.15,colors[0]);
      grad.addColorStop(.26,colors[1]); grad.addColorStop(.34,colors[1]+'70');
      grad.addColorStop(1,colors[1]+'00');
      c.fillStyle = grad; c.fillRect(0,0,64,64);
    }
    textures.set(key,cv); return cv;
  }
  function sparks(at,n,colors,{speed=160,size=7,life=520,gravity=0,shard=false}={}) {
    if (reduced()) n = Math.ceil(n/3);
    const busy = sparksLive.length + host.childElementCount;
    if (busy > 160) return;
    if (busy > 90) n = Math.ceil(n/2);
    const image = texture(colors,shard), start = performance.now();
    for (let i=0;i<n;i++) {
      const p = spares.pop() || {}, angle = rnd(0,Math.PI*2), v = speed*rnd(.45,1.2);
      p.x = at.x; p.y = at.y; p.dx = Math.cos(angle)*v; p.dy = Math.sin(angle)*v + gravity;
      p.start = start; p.life = life*rnd(.7,1.2); p.image = image;
      p.size = size*rnd(.5,1.5)*(shard ? 3.2 : 4);
      p.turn = shard ? rnd(-6.28,6.28) : 0;
      sparksLive.push(p);
    }
    kick();
  }
  // 성속성 명중 전용. 한 번 그려 둔 빛기둥과 날개를 기존 전투 캔버스에서 합성한다.
  let holyArt;
  function holyTextures() {
    if (holyArt) return holyArt;
    const make = (w, h) => {
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      return cv.getContext('2d', { willReadFrequently: true });
    };
    const beam = make(96, 320), flare = make(384, 208);
    const gold = beam.createLinearGradient(0, 0, 96, 0);
    for (const [at, color] of [[0,'#ff920000'],[.32,'#ffad0070'],[.44,'#ffdb59ed'],[.5,'#ffffff']]) {
      gold.addColorStop(at, color);
      if (at !== .5) gold.addColorStop(1 - at, color);
    }
    beam.fillStyle = gold;
    beam.fillRect(0, 0, 96, 320);
    beam.fillStyle = '#fffbe1';
    for (const x of [18, 30, 65, 77]) beam.fillRect(x, x % 5 * 23, 1.5, 205);
    const fade = beam.createLinearGradient(0, 0, 0, 320);
    fade.addColorStop(0, '#0000'); fade.addColorStop(.45, '#000');
    fade.addColorStop(.83, '#000'); fade.addColorStop(1, '#0000');
    beam.globalCompositeOperation = 'destination-in';
    beam.fillStyle = fade; beam.fillRect(0, 0, 96, 320);

    flare.translate(192, 109);
    const rim = flare.createLinearGradient(0, 0, 155, -65);
    rim.addColorStop(0, '#fff'); rim.addColorStop(.42, '#fff5bc');
    rim.addColorStop(.82, '#ffcc49'); rim.addColorStop(1, '#ff8e12');
    for (const sign of [1, -1]) {
      flare.save(); flare.scale(sign, 1);
      flare.lineWidth = 2; flare.strokeStyle = '#b74f09cc';
      for (let j = 0; j < 5; j++) {
        const x = 167 - j * 15, y = -99 + j * 28;
        flare.fillStyle = rim;
        flare.beginPath(); flare.moveTo(10, 7);
        flare.quadraticCurveTo(60, y * .9 - 9, x, y);
        flare.quadraticCurveTo(x - 30, y + 23, 10, 7);
        flare.stroke(); flare.fill();
      }
      for (const [x, y, s] of [[62,-83,7],[121,-4,6],[82,54,9],[152,29,4],[48,77,4]]) {
        flare.fillStyle = '#fff8c7';
        flare.beginPath(); flare.moveTo(x, y - s * 2); flare.lineTo(x + s, y);
        flare.lineTo(x, y + s * 2); flare.lineTo(x - s, y);
        flare.closePath(); flare.stroke(); flare.fill();
      }
      flare.restore();
    }
    flare.fillStyle = '#fff'; flare.shadowColor = '#ffb000'; flare.shadowBlur = 10;
    flare.beginPath();
    for (const [x,y] of [[0,-106],[10,-9],[191,0],[10,9],[0,96],[-10,9],[-191,0],[-10,-9]]) flare.lineTo(x,y);
    flare.closePath(); flare.fill();
    holyArt = { beam: beam.canvas, flare: flare.canvas };
    return holyArt;
  }
  function holyHit(el, at, crit) {
    if (!level || reduced()) return;
    // 다단 공격은 대상별로 다시 시작한다. 라운드 정리와 입자 상한은 기존 경로를 따른다.
    let p = parts.find(v => v.type === 'holy' && v.owner === el);
    if (!p) p = add({type:'holy', owner:el, vx:0, vy:0, ax:0, ay:0, drag:0, rot:0, vr:0, grow:0});
    p.age = 0; p.life = crit ? .56 : .46;
    p.x = at.x; p.y = at.y - (at.h || 0) * .06;
    p.size = Math.min(156, Math.max(48, at.w || 80)) * (crit ? 1.16 : 1);
  }
  function drawHoly(p, t) {
    const { beam, flare } = holyTextures();
    const strike = Math.min(1, t * 7), tail = 1 - t;
    const h = p.size * 1.62, w = p.size * (.12 + .47 * tail * tail);
    bctx.globalAlpha = Math.min(1, t * 14, tail * 1.8);
    bctx.drawImage(beam, p.x - w / 2, p.y - h * (1.12 - strike * .34), w, h);
    if (t < .06) return;
    const bloom = Math.min(1, (t - .06) * 5);
    const span = p.size * (level === 1 ? .87 : 1) * (.54 + 1.55 * (1 - (1 - bloom) ** 3) + .45 * t);
    bctx.globalAlpha = Math.min(1, bloom * 2) * tail ** 1.45;
    bctx.drawImage(flare, p.x - span / 2, p.y - span * 109 / 384, span, span * 208 / 384);
  }



  function drawSparks(now) {
    for (let i=sparksLive.length-1;i>=0;i--) {
      const p=sparksLive[i], t=Math.max(0,(now-p.start)/p.life);
      if (t>=1) {
        const tail=sparksLive.pop();
        if (i<sparksLive.length) sparksLive[i]=tail;
        spares.push(p); continue;
      }
      const alpha=(1-t)**4, f=1-alpha, w=p.size*(1-.7*f);
      const x=p.x+p.dx*f, y=p.y+p.dy*f;
      bctx.globalAlpha=alpha;
      if (p.turn) {
        bctx.save(); bctx.translate(x,y); bctx.rotate(f*p.turn);
        bctx.drawImage(p.image,-w/2,-w/2,w,w); bctx.restore();
      } else bctx.drawImage(p.image,x-w/2,y-w/2,w,w);
    }
    bctx.globalAlpha=1;
  }

  function mkCanvas(cls) { const c = document.createElement('canvas'); c.className = `fxp-cv ${cls}`; c.setAttribute('aria-hidden', 'true'); return c; }
  function rootScale() { const r = root.getBoundingClientRect(); return r.width / (root.offsetWidth || 1) || 1; }
  function sizeCanvases() {
    if (!root) return;
    const w = root.offsetWidth, h = root.offsetHeight, s = rootScale();
    bk = Math.min(1.5, (devicePixelRatio || 1) * s) * (level < 2 ? .75 : 1);
    for (const c of [burst, decal]) { const nw = Math.max(1, Math.round(w * bk)), nh = Math.max(1, Math.round(h * bk)); if (c.width !== nw || c.height !== nh) { c.width = nw; c.height = nh; } c.style.width = `${w}px`; c.style.height = `${h}px`; }
    ak = Math.min(1, devicePixelRatio || 1) * .5;   // 배경 입자는 흐릿한 빛이라 절반 해상도로 충분
    const aw = Math.round(innerWidth * ak), ah = Math.round(innerHeight * ak);
    if (amb.width !== aw || amb.height !== ah) { amb.width = aw; amb.height = ah; }
  }
  function viewport() {
    const r = root.getBoundingClientRect();
    return { left:r.left, top:r.top, scale:r.width / (root.offsetWidth || 1) || 1 };
  }
  function toVp(p) {
    const v = hitView || viewport();
    return { x:v.left+p.x*v.scale, y:v.top+p.y*v.scale };
  }
  // Full-screen white flashes and inversion remain disabled; light is bounded to a target.
  function init(o) {
    root = o.root; initArt(o); ambientHost = o.ambientHost || document.body; zoomEls = o.zoomEls || (() => []);
    burst = mkCanvas('fxp-burst'); decal = mkCanvas('fxp-decal'); amb = mkCanvas('fxp-amb');
    bctx = burst.getContext('2d'); dctx = decal.getContext('2d'); actx = amb.getContext('2d');
    root.append(burst);
    if (o.decalAfter && o.decalAfter.parentNode === root) o.decalAfter.after(decal); else root.prepend(decal);
    ambientHost.append(amb);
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
      add({ x: at.x + rnd(-o.r || 0, o.r || 0), y: at.y + rnd(-(o.ry ?? o.r ?? 0), o.ry ?? o.r ?? 0), vx: Math.cos(a) * v, vy: Math.sin(a) * v, ax: 0, ay: o.g || 0, drag: o.drag ?? 1.6,
        life: rnd(o.life[0], o.life[1]), size: rnd(o.size[0], o.size[1]), col: o.cols[(Math.random() * o.cols.length) | 0], type: o.type, rot: rnd(0, 6.3), vr: rnd(-8, 8), add: o.add !== false, grow: o.grow || 0 });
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
    add({ x: at.x, y: at.y, vx: 0, vy: 0, ax: 0, ay: 0, drag: 0, life, size: Math.max(0, Math.min(r0, r1)), r1, col, type: 'ring', width: Math.min(width, 6), add: false });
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
  let hitBoxes, hitView, expireBoxes;
  function forgetActors() {
    hitBoxes = hitView = null;
    expireBoxes = 0;
  }
  function hitBox(el, actors) {
    if (!hitBoxes) {
      hitView = viewport();
      hitBoxes = new WeakMap();
      for (const actor of actors) if (actor) measure(actor);
      expireBoxes = requestAnimationFrame(forgetActors);
    }
    return hitBoxes.get(el) || measure(el);
  }
  function measure(el) {
    const {left,top,scale} = hitView, r = el.getBoundingClientRect();
    const b = { x:(r.left+r.width/2-left)/scale, y:(r.top+r.height/2-top)/scale,
      w:r.width/scale, h:r.height/scale };
    hitBoxes.set(el,b);
    return b;
  }
  function clearTransient() {
    if (expireBoxes) cancelAnimationFrame(expireBoxes);
    forgetActors();
    for (const img of activeSprites) recycle(img);
    while (sparksLive.length) spares.push(sparksLive.pop());
    parts.length = 0; burstDirty = true;
    root?.querySelectorAll?.('.fxp-local-light,.fxp-local-pillar').forEach(el => el.remove());
    for (const slots of Object.values(detailBatches)) slots.length = 0;
    kick();
  }
  function kick() { if (!raf && root && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0; if (document.hidden) return;
    let dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; frame++;
    if (now < slowUntil) dt *= .6;
    // 터지는 입자(매 프레임)
    for (const img of activeSprites) if (now >= img.fxUntil) recycle(img);
    if (parts.length || sparksLive.length || burstDirty) { bctx.setTransform(bk, 0, 0, bk, 0, 0); bctx.clearRect(0, 0, burst.width / bk, burst.height / bk); }
    burstDirty = parts.length > 0 || sparksLive.length > 0;
    if (sparksLive.length) drawSparks(now);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt; if (p.age >= p.life) { parts.splice(i, 1); continue; }
      const t = p.age / p.life, d = Math.exp(-p.drag * dt);
      p.vx = p.vx * d + p.ax * dt; p.vy = p.vy * d + p.ay * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const a = p.type === 'ring' ? 1 - t : t < .15 ? t / .15 : 1 - (t - .15) / .85;
      bctx.globalAlpha = Math.max(0, a); bctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      const s = p.size * (1 + p.grow * t);
      if (p.type === 'holy') drawHoly(p, t);
      else if (p.type === 'glow') bctx.drawImage(glow(p.col), p.x - s, p.y - s, s * 2, s * 2);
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
      else if (p.type === 'smoke') { bctx.globalAlpha = a * .5; bctx.drawImage(glow(p.col), p.x - s, p.y - s, s * 2, s * 2); }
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
    if (parts.length || ambs.length || burstDirty || activeSprites.size) raf = requestAnimationFrame(tick);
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
  // ── 공개 연출 ──
  let avg = 0;
  function isBig(amount, crit) { const a = Number(amount) || 0; const big = crit || (avg > 0 && a > avg * 1.9); avg = avg ? avg * .9 + a * .1 : a; return big; }
  function hit(o) {
    // o: { el, at:{x,y,w,h,floor}, elem, crit, amount }
    if (!root) return;
    const col = COL[o.elem] || COL.phys, big = isBig(o.amount, o.crit), at = o.at;
    if (o.elem === 'holy') holyHit(o.el, at, o.crit);
    squash(o.el, o.crit ? 1.25 : 1);
    if (level >= 1) { if (detail('rim', at)) rim(o.el, col[1]); light(at, col[1], o.crit ? .13 : .085); }
    if (big) {
      const rw = Math.min(at.w || 80, 170);
      ringFx(at, rw * .2, rw * (o.crit ? 1.38 : 1.06), col[0], .42, o.crit ? 9 : 6);
      if (detail('burst', at)) {
        if (level >= 1) crack({ x: at.x + rnd(-10, 10), y: at.floor ?? (at.y + (at.h || 0) * .45) }, (at.w || 80) * (o.crit ? .9 : .65));
        envKick(at, o.crit ? 1.2 : .8);
      }
    }
  }
  const squashes = new WeakMap();
  function squash(el, k = 1) {
    if (!el || level < 1 || !el.animate) return;
    const prev = squashes.get(el);
    if (prev?.playState === 'running') {
      if ((prev.currentTime || 0) < 95) return;
      prev.cancel();
    }
    const anim = el.animate([{ scale: '1 1' }, { scale: `${1 + .09 * k} ${1 - .11 * k}`, offset: .22 }, { scale: `${1 - .04 * k} ${1 + .06 * k}`, offset: .55 }, { scale: `${1 + .015 * k} ${1 - .015 * k}`, offset: .8 }, { scale: '1 1' }], { duration: 300, easing: 'ease-out' });
    squashes.set(el, anim);
  }
  function rim(el, c) {
    if (!el || !el.animate) return;
    el.animate([{ filter: `drop-shadow(0 0 0 ${c})` }, { filter: `drop-shadow(0 0 7px ${c}) brightness(1.12)`, offset: .25 }, { filter: `drop-shadow(0 0 0 ${c})` }], { duration: 320, easing: 'ease-out' });
  }

  // Brief light at the target only. No viewport flash, inversion or repeated strobe.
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
  function pillar(at, color) {
    if (!root || level < 1 || reduced()) return;
    const el = document.createElement('i'); el.className = 'fxp-local-pillar';
    const h = Math.min(240, Math.max(80, (at.h || 100) * 1.3));
    el.style.cssText = `left:${at.x}px;top:${at.y}px;width:${Math.min(90, Math.max(36, (at.w || 80) * .6))}px;height:${h}px;--c:${color}`;
    root.append(el); setTimeout(() => el.remove(), 420);
  }


  // 바닥 균열: 절차적으로 그린 금. 라운드가 바뀌면 서서히 사라진다
  let crackN = 0;
  function crack(at, size) {
    if (crackN > 14) return; crackN++;
    decal.classList.remove('fade');
    const c = dctx; c.setTransform(bk, 0, 0, bk, 0, 0); c.lineCap = 'round'; c.lineJoin = 'round';
    const branches = 5 + ((Math.random() * 3) | 0), paths = [];
    for (let b = 0; b < branches; b++) {
      let a = b / branches * 6.283 + rnd(-.3, .3), x = at.x, y = at.y; const pts = [[x, y]], len = size * rnd(.45, 1);
      for (let s = 0; s < 5; s++) { a += rnd(-.5, .5); x += Math.cos(a) * len / 5; y += Math.sin(a) * len / 5 * .45; pts.push([x, y]); }
      paths.push(pts);
    }
    for (const [w, col, dy] of [[3.2, 'rgba(255,230,190,.18)', 1.2], [2.2, 'rgba(8,4,14,.62)', 0]]) {
      c.strokeStyle = col; c.lineWidth = w;
      for (const pts of paths) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y + dy) : c.moveTo(x, y + dy)); c.stroke(); }
    }
    c.fillStyle = 'rgba(8,4,14,.35)'; c.beginPath(); c.ellipse(at.x, at.y, size * .16, size * .07, 0, 0, 6.283); c.fill();
    clearTimeout(crack.t); crack.t = setTimeout(clearDecals, 14000);
  }
  function clearDecals() {
    clearTimeout(crack.t);
    clearTimeout(clearDecals.timer);
    if (!crackN) return; decal.classList.add('fade');
    clearDecals.timer = setTimeout(() => { if (decal.classList.contains('fade')) { dctx.setTransform(1, 0, 0, 1, 0, 0); dctx.clearRect(0, 0, decal.width, decal.height); crackN = 0; decal.classList.remove('fade'); } }, 900);
  }
  // 속성별 처치: 화염은 재로, 얼음은 조각으로, 번개는 그을림, 암흑은 빨려 들어감 …
  function kill(o) {
    if (!root) return;
    const at = o.at, w = at.w || 80, h = at.h || 100, e = COL[o.elem] ? o.elem : 'phys', col = COL[e];
    const el = o.el, A = (kf, ms) => el && el.animate && el.animate(kf, { duration: ms, easing: 'ease-out' });
    if (e === 'fire') {
      spray(at, 26, { dir: -Math.PI / 2, spread: .9, v: [60, 220], g: -120, drag: 1.4, life: [.6, 1.3], size: [3, 6], cols: ['#ffd36a', '#ff7a2a', '#ff4a1a'], type: 'glow', r: w * .4, ry: h * .35 });
      spray(at, 14, { dir: Math.PI / 2, spread: 1.4, v: [10, 60], g: 60, drag: 1, life: [1, 1.8], size: [2, 4], cols: ['#5a5560', '#8a8490', '#3a3540'], type: 'shard', add: false, r: w * .4, ry: h * .3 });
      A([{ filter: 'none' }, { filter: 'sepia(.8) saturate(2.5) hue-rotate(-20deg) brightness(1.2)', offset: .3 }, { filter: 'brightness(.25) saturate(0)' }], 520);
    } else if (e === 'cold') {
      spray(at, 22, { v: [140, 340], g: 520, drag: 1, life: [.6, 1], size: [5, 10], cols: ['#e8fbff', '#9ee3ff', '#62cfff'], type: 'shard', r: w * .25, ry: h * .25 });
      spray(at, 8, { v: [10, 40], g: -20, drag: 1, life: [.8, 1.2], size: [18, 30], cols: ['#bfeaff'], type: 'smoke', r: w * .3 });
      A([{ filter: 'none' }, { filter: 'saturate(.5) hue-rotate(170deg) brightness(1.25)', offset: .35 }, { filter: 'saturate(.3) hue-rotate(170deg) brightness(.8)' }], 420);
    } else if (e === 'elec') {
      spray(at, 20, { v: [220, 480], drag: 3, life: [.18, .4], size: [3, 5], cols: ['#ffffff', '#cdb4ff', '#a77bff'], type: 'streak', r: w * .2 });
      spray(at, 10, { v: [20, 70], g: -60, drag: 1, life: [.6, 1], size: [10, 18], cols: ['#3a2e48'], type: 'smoke', add: false, r: w * .3 });
      A([{ filter: 'none' }, { filter: 'brightness(.4) saturate(.6)' }], 420);
    } else if (e === 'dark') {
      for (let i = 0; i < Math.round(16 * [.35, .7, 1][level]); i++) { const a = rnd(0, 6.283), r = rnd(w * .6, w * 1.1); add({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r * .8, vx: -Math.cos(a) * r * 2.2, vy: -Math.sin(a) * r * 1.8, ax: 0, ay: 0, drag: 2.5, life: .5, size: rnd(12, 22), col: '#7b2cff', type: 'smoke', add: true, grow: -.6 }); }
      setTimeout(() => spray(at, 12, { v: [80, 200], drag: 2, life: [.4, .7], size: [14, 26], cols: ['#3b1066', '#7b2cff'], type: 'smoke', grow: .8 }), 380);
      A([{ scale: '1', filter: 'none' }, { scale: '.86', filter: 'brightness(.5) saturate(1.6) hue-rotate(40deg)', offset: .6 }, { scale: '.8', filter: 'brightness(.2)' }], 520);
    } else if (e === 'wind') {
      for (let i = 0; i < Math.round(18 * [.35, .7, 1][level]); i++) { const a = rnd(0, 6.283); add({ x: at.x, y: at.y, vx: Math.cos(a) * 160 - Math.sin(a) * 140, vy: Math.sin(a) * 120 + Math.cos(a) * 140, ax: 0, ay: -40, drag: 1.5, life: rnd(.7, 1.1), size: rnd(4, 7), col: ['#e6fff0', '#8ff0b8', '#44e08a'][i % 3], type: 'leaf', add: false, rot: a, vr: 10 }); }
      A([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -14px', rotate: '8deg', offset: .5 }, { translate: '0 0', rotate: '0deg' }], 420);
    } else if (e === 'holy') {
      pillar(at, col[1]);
      spray(at, 22, { dir: -Math.PI / 2, spread: .35, v: [60, 200], g: -60, drag: 1, life: [.8, 1.4], size: [2, 4], cols: ['#fffbe0', '#ffe08a', '#ffd04a'], type: 'glow', r: w * .4, ry: h * .3 });
      A([{ filter: 'none' }, { filter: 'sepia(.5) saturate(1.4) brightness(1.25)', offset: .4 }, { filter: 'sepia(.5) brightness(.8)' }], 480);
    } else {
      spray({ x: at.x, y: at.floor ?? at.y }, 18, { dir: -Math.PI / 2, spread: 1.3, v: [80, 240], g: 520, drag: .8, life: [.6, 1], size: [3, 7], cols: ['#b8a888', '#8a7c66', '#d8c8a8'], type: 'shard', add: false, r: w * .3, ry: 4 });
      spray({ x: at.x, y: at.floor ?? at.y }, 6, { v: [20, 60], g: -10, drag: 1, life: [.8, 1.2], size: [20, 34], cols: ['#a89880'], type: 'smoke', add: false, r: w * .35, ry: 6 });
    }
    ringFx(at, Math.min(w * .2, 40), Math.min(w * 1.3, 230), col[1], .5, 7);
    if (o.last) finisher(at);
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
    a = document.createElement('i'); a.className = `fxp-aura${floor ? ' fxp-ground' : ''}`; a.setAttribute('aria-hidden', 'true');
    a.innerHTML = '<svg viewBox="-50 -50 100 100"><circle r="46" class="o"/><circle r="38" class="i"/><path class="s" d="M0-38L33 19H-33Z M0 38L-33-19H33Z"/></svg>' + '<b></b>'.repeat(level >= 2 ? 6 : 3);
    el.prepend(a);
  }
  return { castRing, sprite, sparks, stackDamage, ring: ringFx, hitBox, detail, clearTransient, init, setLevel, get level() { return level; }, hit, kill, squash, crisis, ghost, aura, setEnv, clearDecals, finisher };
})();
