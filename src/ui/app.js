// 핸버스 횡스크롤 화면 (iframe 안에서 동작)
// 부모 스크립트가 보내는 메시지: asset(이미지 1회), state(전투 상태), events(타격·피격)
const $ = selector => document.querySelector(selector);
const app = $('#app');
const stage = $('#stage');
const hero = $('#hero');
const heroArt = $('#hero-art');
const heroFace = $('#hero-face');
const enemiesEl = $('#enemies');
const fx = $('#fx-layer');
const banner = $('#banner');
const logLine = $('#log-line');
const result = $('#result');
const assets = new Map();
const FX = (() => { try { return __HVS_FX__; } catch { return {}; } })();
// 효과음 묶음(v1 기본 합성, v2 Gemini …): assets/sounds/<묶음>/ 의 파일이 빌드 때 들어간다
const STAGES = (() => { try { return __HVS_STAGES__; } catch { return {}; } })();
const BGM = (() => { try { return __HVS_BGM__; } catch { return {}; } })();
const SOUND_PACKS = (() => { try { return __HVS_SOUNDS__; } catch { return {}; } })();  // 빌드 때 이펙트 이미지가 들어간다
const enemies = new Map();
let lastRound = 0;
let resultDismissedFor = '';
let lastCompletion = '';
let attackCount = 0;

const setText = (el, value) => { const text = String(value); if (el && el.textContent !== text) el.textContent = text; };
const restart = (el, className, ms) => {
  const timers = el._fxTimers ||= new Map();
  clearTimeout(timers.get(className));
  // Alternate the hit keyframe name without forcing a layout for every monster.
  if (className === 'hit') el.classList.toggle('rehit');
  else if (className !== 'fx-burn' && className !== 'fx-frozen' && el.classList.contains(className)) {
    el.classList.remove(className); void el.offsetWidth;
  }
  el.classList.add(className);
  timers.set(className, setTimeout(() => { el.classList.remove(className); timers.delete(className); }, ms));
};
/*@FXPLUS@*/
const fmt = value => Number(String(value || 0).replace(/,/g, '')).toLocaleString('ko-KR');

function setVital(id, vital) {
  const el = $(id);
  if (!el) return;
  const ratio = Number.isFinite(vital?.ratio) ? Math.max(0, Math.min(1, vital.ratio)) : null;
  el.style.setProperty('--r', ratio ?? 0);
  setText(el.querySelector('b'), vital?.text || (ratio === null ? '—' : `${Math.round(ratio * 100)}%`));
}

function updateHeroLevel(level) {
  const portrait = $('#hero-portrait'), badge = $('#hero-level');
  const value = Number.isFinite(level?.value) ? level.value : null;
  const max = Number.isFinite(level?.max) ? level.max : 500;
  const ratio = Number.isFinite(level?.ratio) ? Math.max(0, Math.min(1, level.ratio)) : 0;
  const capped = value !== null && value >= max;
  portrait.classList.toggle('is-max', capped);
  portrait.style.setProperty('--level-progress', capped ? '100%' : `${(ratio * 100).toFixed(1)}%`);
  setText(badge, value === null ? '—' : String(value));
  portrait.title = value === null ? '레벨 정보를 찾을 수 없습니다' : capped ? `레벨 ${value} · 만렙` : `레벨 ${value} · 경험치 ${Math.round(ratio * 100)}%`;
}

function showBanner(text) {
  banner.textContent = text;
  // 0.16.40: 가로(웹·모바일 가로)는 파란 띠를 몬스터 카드 줄 아래, 전투 배경 가운데 위쪽에
  if (!app.classList.contains('pv')) {
    const f = fieldBand(), z = app.classList.contains('ml') ? (parseFloat(getComputedStyle(app).getPropertyValue('--ui')) || 1) : 1;
    banner.style.top = `${Math.round((f.top + (f.bot - f.top) * .12) / z)}px`;
  } else banner.style.top = '';
  restart(banner, 'show', 1300);
}

// 한 줄 대기열: 네임드가 일반보다, 같은 분류에서는 체력이 적을수록 앞(불법사 쪽)·위 레이어에 온다.
// 순서: 체력 적은 네임드 > 네임드 > 체력 적은 일반 > 일반. 쓰러진 몬스터는 맨 뒤로 빠지며 사라진다.
const isNamed = m => m.rarity === 'elite' || m.rarity === 'rare';
const hpOf = m => Number.isFinite(m.hp) ? m.hp : 100;
const isDead = m => Boolean(m.defeated) || m.hp === 0;
function priority(a, b) {
  return (isDead(a) - isDead(b)) || (isNamed(b) - isNamed(a)) || (hpOf(a) - hpOf(b)) || String(a.slot).localeCompare(String(b.slot));
}

let entryQueue = 0;       // 하나씩 등장시키기 위한 대기 순번
let entryClock = 0;
const ENTRY_GAP = 650;    // 몬스터 사이 등장 간격(ms)

let ENEMY_SCALE = 1;    // 몬스터 크기 배율 (설정에서 조절)
// 몬스터 크기 기준: 중형 몬스터의 키 = 캐릭터 어깨선(0.15.4)
// 캐릭터 칸 높이(설정의 캐릭터 배율 적용 전)를 기준으로 삼아 마릿수·처치·MID 확인 시점과 상관없이 같다.
const SHOULDER = .51; // 캐릭터 칸 높이 대비 중형 몬스터 칸 높이(그림 여백 포함해서 어깨선에 맞춘 값)
// 크기 기준을 한 번 재면 고정한다: HUD·JPX 창·주소창 등으로 화면 높이가 조금씩 바뀌어도 몬스터 크기는 그대로.
// 창 크기가 크게 바뀌거나(20% 넘게, 화면 회전 등) 설정 배율을 바꿀 때만 다시 잰다.
let sizeRef = 0, sizeCache = null;
function enemySize() {
  const measured = hero.clientHeight > 100 ? hero.clientHeight : Math.min(900, Math.max(240, (stage.clientHeight || innerHeight) * .64));
  const ready = hero.clientHeight > 100 && enemiesEl.clientWidth > 120;
  const changed = !sizeRef || Math.abs(measured - sizeRef) / sizeRef > .2;
  if (sizeCache && !changed && sizeCache.scale === ENEMY_SCALE) return { w: sizeCache.w, h: sizeCache.h, step: 0 };
  const area = enemiesEl.clientWidth > 120 ? enemiesEl.clientWidth : (stage.clientWidth || innerWidth) * .55;
  let h = Math.max(70, measured * SHOULDER);
  // 아주 좁은 화면에서만: 최대 10마리가 겹쳐 서도 한 줄에 들어가게 상한(마릿수와 무관한 고정 상한)
  const tall = stage.clientHeight > stage.clientWidth;
  const maxW = area / (1 + 9 * .18) * (tall ? 1.6 : 1.15);
  if (h / 1.1 > maxW) h = maxW * 1.1;
  // 0.16.40: 설정 배율은 상한을 정한 뒤에 곱한다(전엔 상한에 막혀 키워도 커지지 않았음). 화면 높이의 70%는 넘지 않게.
  h = Math.max(36, Math.min(h * ENEMY_SCALE, (stage.clientHeight || innerHeight) * .7));
  // 화면 배치가 끝난 뒤에 잰 값만 고정한다(배치 전 임시값은 다음에 다시 잰다)
  if (ready) { sizeRef = measured; sizeCache = { w: h / 1.1, h, scale: ENEMY_SCALE }; }
  return { w: h / 1.1, h, step: 0 };
}

function createEnemy(monster) {
  const el = document.createElement('article');
  el.className = 'enemy entering';
  el.innerHTML = '<div class="enemy-shadow"></div><div class="enemy-sprite"><img class="enemy-art" alt=""></div><div class="unit-hp"><span class="unit-hp-fill"></span><b></b></div><div class="nameplate"></div>';
  el.style.setProperty('--idle-delay', `${(Math.random() * 1.6).toFixed(2)}s`);
  el.style.left = '112%';
  const img = el.querySelector('.enemy-art');
  img.addEventListener('load', () => img.classList.toggle('pixel', img.naturalWidth < 200));
  // 등장 순번을 받아 차례대로 걸어 들어온다
  const now = performance.now();
  entryClock = Math.max(entryClock, now);
  const delay = entryClock - now;
  entryClock += ENTRY_GAP;
  entryQueue += 1;
  el._entered = false;
  el._entryTimer = setTimeout(() => {
    el._entryTimer = 0;
    el._entered = true;
    el.classList.remove('entering');
    moveEnemy(el);
    entryQueue = Math.max(0, entryQueue - 1);
  }, delay);
  enemies.set(monster.id, el);
  enemiesEl.append(el);
  return el;
}

function removeEnemy(el) {
  cancelAnimationFrame(el._chargeFrame);
  if (el._entryTimer) { clearTimeout(el._entryTimer); el._entryTimer = 0; entryQueue = Math.max(0, entryQueue - 1); }
  clearTimeout(el._walkTimer); clearTimeout(el._deathTimer);
  for (const a of el.getAnimations({ subtree: true })) { a.onfinish = null; a.oncancel = null; a.cancel(); }
  el.remove();
}

function moveEnemy(el) {
  if (!el._entered || el._target === undefined) return;
  const next = `${el._target}px`;
  if (el.style.left === next) return;
  el.classList.add('walking');
  el.style.left = next;
  clearTimeout(el._walkTimer);
  el._walkTimer = setTimeout(() => el.classList.remove('walking'), 1250);
}

function updateEnemy(el, monster, size, rank, total) {
  // 네임드 크기: S(소형) 0.62 · M(인간 기준) 1 · L(대형) 1.45, 가로 비율은 그림 그대로
  // 한 번 나온 그림·크기는 그 몬스터가 있는 동안 바꾸지 않는다(때리는 도중 바뀌는 문제 방지)
  if (!el._lock && monster.portrait) el._lock = { portrait: monster.portrait, sizeClass: monster.sizeClass, aspect: monster.aspect, name: monster.name, rarity: monster.rarity };
  el._name = monster.name;
  const lock = el._lock || monster;
  el.classList.toggle('enemy--named', isNamed(lock));
  FXP.aura(el, isNamed(lock) && !isDead(monster), true);
  const cls = lock.sizeClass;
  const zoneH = enemiesEl.clientHeight || stage.clientHeight * .7;
  let h = size.h, w = size.w;
  if (cls) {
    h = Math.min(zoneH * (cls === 'L' ? 1.4 : 1.2), size.h * (cls === 'S' ? .62 : cls === 'L' ? 1.3 : 1));
    w = lock.aspect > 0 ? h * lock.aspect : h / 1.1;
  }
  el.classList.toggle('enemy--sized', Boolean(cls));
  el.style.setProperty('--w', `${w}px`);
  el.style.setProperty('--h', `${h}px`);
  el.style.setProperty('--slot', `${Math.min(size.w, size.step) - 4}px`);
  el.style.zIndex = String(100 + total - rank);
  el._target = Math.round((size.offset || 0) + rank * size.step);
  moveEnemy(el);
  const img = el.querySelector('.enemy-art');
  if (lock.portrait && img.getAttribute('src') !== lock.portrait) img.src = lock.portrait;
  const hp = Number.isFinite(monster.hp) ? Math.max(0, Math.min(100, monster.hp)) : null;
  el.querySelector('.unit-hp').style.setProperty('--r', hp === null ? 1 : hp / 100);
  el.querySelector('.unit-hp').classList.toggle('hp-high', hp === null || hp >= 50);
  el.querySelector('.unit-hp').classList.toggle('hp-mid', hp !== null && hp >= 11 && hp < 50);
  el.querySelector('.unit-hp').classList.toggle('hp-low', hp !== null && hp <= 10);
  setText(el.querySelector('.unit-hp b'), hp === null ? '—' : `${hp}%`);
  setText(el.querySelector('.nameplate'), monster.name);
  el.classList.toggle('enemy--warn', hp !== null && hp <= 50 && hp > 30);
  el.classList.toggle('enemy--crit', hp !== null && hp <= 30);
  const dead = isDead(monster);
  el._deadNow = dead;
  // 쓰러짐은 0.35초 뒤에도 그대로일 때만 연출한다(순간적인 오판으로 몬스터가 사라졌다 돌아오는 것 방지)
  if (dead && !el.classList.contains('dead') && !el._dying && !el._deathTimer) {
    el._deathTimer = setTimeout(() => { el._deathTimer = 0; if (el._deadNow && !el._dying && !el.classList.contains('dead')) deathSequence(el, isNamed(el._lock || monster)); }, 350);
  } else if (!dead) {
    if (el._deathTimer) { clearTimeout(el._deathTimer); el._deathTimer = 0; }
    if (el.classList.contains('dead') || el._dying) reviveEnemy(el);
  }
}

// 화면 크기가 바뀌면(퀴즈 뒤 다시 열림, 회전, 창 크기) 마지막 몬스터 목록으로 크기를 다시 계산한다
let lastMonsters = [];
let relayoutTimer = 0;
function relayoutMonsters() { clearTimeout(relayoutTimer); relayoutTimer = setTimeout(() => { if (lastMonsters.length) renderMonsters(lastMonsters); }, 60); }
{ const ro = new ResizeObserver(relayoutMonsters); ro.observe(enemiesEl); ro.observe(hero); }
addEventListener('resize', relayoutMonsters);
for (const t of [300, 1000, 2500]) setTimeout(relayoutMonsters, t);
function renderMonsters(monsters) {
  lastMonsters = monsters;
  const incoming = new Set(monsters.map(m => m.id));
  for (const [id, el] of enemies) if (!incoming.has(id)) { removeEnemy(el); enemies.delete(id); }
  // 같은 칸에 다른 이름이 나오면 새 몬스터로 보고 새로 소환한다
  for (const m of monsters) { const el = enemies.get(m.id); if (el && el._name && el._name !== m.name) { removeEnemy(el); enemies.delete(m.id); } }
  if (!monsters.length) { entryClock = 0; return; }
  const ordered = [...monsters].sort(priority);
  const alive = ordered.filter(m => !isDead(m)).length || 1;
  // 크기는 이번 라운드 전체 마릿수로 정해서, 몬스터가 죽어 줄어도 남은 몬스터가 커지지 않게 한다.
  // 간격만 살아 있는 마릿수에 맞춰 다시 좁힌다.
  const size = enemySize();
  const area = enemiesEl.clientWidth || stage.clientWidth * .58;
  size.step = alive > 1 ? Math.max(size.w * .18, Math.min(size.w * .55, (area - size.w) / (alive - 1))) : 0;
  // 캐릭터에서 멀리: 남는 자리만큼 무리를 오른쪽으로 민다
  const span = size.w + (alive - 1) * size.step;
  size.offset = Math.max(0, (area - span) * .8);
  ordered.forEach((monster, rank) => {
    const el = enemies.get(monster.id) || createEnemy(monster);
    updateEnemy(el, monster, size, rank, ordered.length);
  });
}

// 쓰러짐으로 잘못 읽혔다가 살아 있는 것으로 돌아오면 그림을 원래대로 되돌린다
function reviveEnemy(el) {
  el._dying = false;
  el.classList.remove('dead', 'dying');
  const sprite = el.querySelector('.enemy-sprite');
  sprite?.getAnimations().forEach(a => a.cancel());
  const img = el.querySelector('.enemy-art');
  if (img) img.style.visibility = '';
}

// 처치 연출: 멈칫(히트스톱) → 하얗게 번쩍 → 붉게 튕겨 올라감 → 화면 흔들림·섬광 → 가루로 폭발
function deathSequence(el, named) {
  el._dying = true;
  el.classList.add('dying');
  const sprite = el.querySelector('.enemy-sprite');
  const dur = named ? 620 : 480;
  const anim = sprite.animate([
    // Restrained local hit highlight; no whole-screen death flash.
    { transform: 'none', filter: 'brightness(1.25) saturate(.8)' },
    { transform: 'translate(-3px,1px)', filter: 'brightness(1.12) sepia(.6) saturate(2) hue-rotate(-35deg)', offset: .22 },
    { transform: 'translate(14px,-18px) rotate(7deg)', filter: 'sepia(1) saturate(5) hue-rotate(-35deg)', offset: .62 },
    { transform: 'translate(18px,-12px) rotate(10deg)', filter: 'sepia(1) saturate(4) hue-rotate(-20deg) brightness(.9)' },
  ], { duration: dur, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
  playSfx('thud');
  setTimeout(() => shake(3), dur * .22);
  anim.onfinish = () => {
    if (!el._deadNow) { reviveEnemy(el); return; }
    const box = el.getBoundingClientRect(), host = stage.getBoundingClientRect();
    const cx = box.left - host.left + box.width / 2, cy = box.top - host.top + box.height * .45;
    disintegrate(el, named);
    el.classList.add('dead');
    el._dying = false;
    FXP.aura(el, false);
    FXP.kill({ el: null, at: { x: cx, y: cy, w: box.width, h: box.height, floor: box.bottom - host.top }, elem: el._elem || 'phys', last: ![...enemies.values()].some(o => o !== el && !o.classList.contains('dead') && !o._dying && !o._deadNow) });
    shake(named ? 7 : 6);
    playSfx('kill');
    // 0.16.51: 처치 때 화면 번쩍임(death-flash) 제거
    const wave = spawn('death-wave' + (named ? ' death-wave--named' : ''), '', cx, cy, 900);
    wave.style.setProperty('--size', `${Math.min(420, Math.max(box.width, box.height) * (named ? 1.3 : 1.1))}px`);
    for (let i = 0; i < (named ? 8 : 7); i++) {
      const s = spawn('death-ember', '', cx, cy, 1300);
      const ang = Math.random() * Math.PI * 2, dist = 40 + Math.random() * (named ? 90 : 80);
      s.style.setProperty('--dx', `${Math.cos(ang) * dist}px`); s.style.setProperty('--dy', `${Math.sin(ang) * dist - 60}px`);
      s.style.animationDelay = `${Math.random() * .08}s`;
    }
    dropGems(cx, cy, named);
    spawn('kill' + (named ? ' kill--named' : ''), named ? 'ELITE DOWN' : 'KILL', cx, box.top - host.top - 6, 1500);
  };
}

// 처치 연출: 스프라이트를 작은 조각으로 나눠 가루처럼 흩날리며 사라지게 한다
function disintegrate(el, named = false) {
  const img = el.querySelector('.enemy-art');
  if (!img || !img.complete || !img.naturalWidth) return;
  const box = img.getBoundingClientRect(), host = stage.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const W = Math.round(box.width), H = Math.round(box.height);
  const src = document.createElement('canvas'); src.width = W; src.height = H;
  const sctx = src.getContext('2d');
  // object-fit: contain 과 같은 위치로 그린다
  const ratio = Math.min(W / img.naturalWidth, H / img.naturalHeight);
  const dw = img.naturalWidth * ratio, dh = img.naturalHeight * ratio;
  sctx.drawImage(img, (W - dw) / 2, H - dh, dw, dh);
  let data;
  try { data = sctx.getImageData(0, 0, W, H).data; } catch { return; }
  const cell = Math.max(3, Math.round(Math.min(W, H) / 60));
  const parts = [];
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
    const i = ((y + (cell >> 1)) * W + (x + (cell >> 1))) * 4;
    if (data[i + 3] > 90) parts.push({ x, y, c: `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`,
      vx: 20 + Math.random() * (named ? 90 : 70), vy: -(15 + Math.random() * (named ? 80 : 60)), d: (1 - y / H) * .25 + (x / W) * .35 + Math.random() * .15 });
  }
  const cv = document.createElement('canvas');
  const pad = named ? 160 : 120;
  cv.width = W + pad * 2; cv.height = H + pad * 2;
  Object.assign(cv.style, { position: 'absolute', left: `${box.left - host.left - pad}px`, top: `${box.top - host.top - pad}px`, pointerEvents: 'none', zIndex: 7 });
  fx.append(cv);
  img.style.visibility = 'hidden';
  if (FX.dust) { const holder = spawn('impact', '', box.left - host.left + W / 2, box.top - host.top + H * .55, 1400); fxImage(holder, FX.dust, Math.min(360, Math.max(W, H) * .8), 'fx-dust', 120); }
  const ctx = cv.getContext('2d');
  const t0 = performance.now(), life = named ? 2 : 1.6;
  (function frame(now) {
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, cv.width, cv.height);
    let alive = false;
    for (const p of parts) {
      const k = Math.max(0, t - p.d);                 // 오른쪽 위부터 차례로 부서지기 시작
      const a = k <= 0 ? 1 : Math.max(0, 1 - k / (life - p.d));
      if (a <= 0) continue;
      alive = true;
      ctx.globalAlpha = a;
      ctx.fillStyle = k > .05 ? (Math.random() < .25 ? '#ffe9b0' : p.c) : p.c;
      const sz = cell * (k > 0 ? Math.max(.35, a) : 1);
      ctx.fillRect(pad + p.x + p.vx * k + Math.sin(k * 9 + p.y) * 4, pad + p.y + p.vy * k - 30 * k * k, sz, sz);
    }
    if (alive && t < life + .4) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

function spawn(className, text, x, y, life) {
  const el = document.createElement('div');
  el.className = className;
  if (text) el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  fx.append(el);
  setTimeout(() => el.remove(), life);
  return el;
}

// 처치 보석은 전투 보상을 흉내 내는 장식 연출이며 실제 게임 경험치·아이템 값은 바꾸지 않는다.
function dropGems(x, y, named = false) {
  const target = centerOf(heroArt, .5, .68);
  const count = named ? 5 : 4;
  const travel = named ? 920 : 800;
  for (let i = 0; i < count; i++) {
    const gem = spawn(`xp-gem${named ? ' xp-gem--named' : ''}`, '', x, y, travel + i * 52 + 180);
    const dx = (Math.random() - .5) * (named ? 108 : 82);
    const dy = -(24 + Math.random() * (named ? 78 : 58));
    const homeX = target.x - x, homeY = target.y - y;
    const at = (px, py, scale, rotate) => `translate(calc(-50% + ${px.toFixed(1)}px),calc(-50% + ${py.toFixed(1)}px)) scale(${scale}) rotate(${rotate}deg)`;
    const animation = gem.animate([
      { opacity: 0, transform: at(0, 0, .2, 0), offset: 0 },
      { opacity: 1, transform: at(dx * .58, dy * .58, 1.18, 125), offset: .18, easing: 'cubic-bezier(.15,.8,.25,1)' },
      { opacity: 1, transform: at(dx, dy, .92, 220), offset: .34, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { opacity: .95, transform: at(homeX, homeY, .18, 720), offset: 1 },
    ], { duration: travel + Math.random() * 140, delay: i * 52, easing: 'cubic-bezier(.35,0,.2,1)', fill: 'forwards' });
    animation.onfinish = () => {
      gem.remove();
      if (i === count - 1) {
        const now = centerOf(heroArt, .5, .68);
        spawn(`gem-absorb${named ? ' gem-absorb--named' : ''}`, '', now.x, now.y, 520);
        playSfx('gem', { heavy: named });
      }
    };
  }
}

// 피해 숫자는 짧게만 간격을 두고 겹침을 줄이며, 타격 지점에서 위로 떠오른다.
let dmgQueue = new WeakMap();
function damageAt(el, amount, critical, kind, pos) {
  const now = performance.now(), prev = dmgQueue.get(el);
  // Stagger simultaneous hits, but never accumulate 55 ms per hit.
  const at = Math.min(now + 84, Math.max(now, (prev?.at ?? -Infinity) + 12));
  const lane = prev && now - prev.time < 240 ? (prev.lane + 1) % 6 : 0;
  dmgQueue.set(el, { at, lane, time: now });
  const generation = dmgQueue;
  const show = () => {
    if (generation !== dmgQueue || !el.isConnected) return;
    const box = pos || FXP.hitBox(el, [el]);
    const spread = Math.min(27, box.w * .19);
    const x = box.x + [0,-1,1,-.55,.55,0][lane] * spread;
    const y = box.y - (kind === 'taken' && app.classList.contains('pv') ? -.05 : .38) * box.h - [0,1,1,2,2,3][lane] * Math.min(19,box.h * .14);
    const d = spawn(`dmg-float${critical ? ' is-crit' : ''}${kind === 'taken' ? ' is-taken' : ''}`, '', x, y, 1050);
    if (critical) {
      const label = document.createElement('span');
      label.className = 'dmg-label';
      label.textContent = 'CRITICAL';
      d.append(label);
    }
    const value = document.createElement('span');
    value.className = 'dmg-value';
    value.textContent = fmt(amount);
    d.append(value);
    d.style.setProperty('--rise', `${Math.min(58, Math.max(34, box.h * .14))}px`);
  };
  if (at === now) show(); else setTimeout(show, at - now);
  if (kind === 'taken') takenFx();
}

function resolveAssets(state) {
  if (state.player?.artKey) state.player.art = assets.get(state.player.artKey) || '';
  (state.monsters || []).forEach(m => { if (m.portraitKey) m.portrait = assets.get(m.portraitKey) || ''; m.card = (m.cardKey && assets.get(m.cardKey)) || m.portrait || ''; });
}

function applyState(state) {
  resolveAssets(state);
  app.classList.toggle('player-turn', Boolean(state.playerTurn));
  setText($('#battle-type'), state.battleType || 'HentaiVerse');
  setText($('#round-label'), state.round ? `라운드 ${state.round}${state.total ? ` / ${state.total}` : ''}` : (state.battleActive ? '전투 중' : '전투 대기'));
  // 가운데 위: 랜덤 인카운터 남은 시간 / 가운데 아래: 스태미나
  const enc = state.encounter || '';
  setText($('#encounter-time'), enc ? enc.replace(/^ready/i, '준비 완료') : '—');
  $('#encounter').classList.toggle('ready', /^ready/i.test(enc));
  setText($('#stamina'), state.stamina || '—');
  { const si = state.staminaInfo || {}, st = $('#stamina')?.parentElement;
    if (st) st.title = si.base == null ? '스태미나가 보이는 핸버스 화면(메인 등)을 한 번 열면 그 값을 기준으로 계산해요'
      : `기준 ${si.base} − 라운드 ${si.rounds}회 × ${si.cost} (라운드마다 자동 계산, 스태미나가 보이면 실제 값으로 다시 맞춤)`; }
  app.style.setProperty('--dock', `${Number(state.dock) || 0}px`);
  app.classList.toggle('menu-open', Boolean(state.menuOpen));
  for (const cmd of state.commands || []) {
    const button = document.querySelector(`.act[data-cmd="${cmd.key}"]`);
    if (!button) continue;
    button.disabled = !cmd.available;
    button.classList.toggle('is-active', Boolean(cmd.active));
  }
  renderQuickbar(state.quick || []);
  renderBuffs(state.buffs || []);
  // 설정: 몬스터·캐릭터 크기
  const sc = state.scale || {};
  const ms = Number(sc.monster) || 1, hs = Number(sc.hero) || 1;
  if (ms !== ENEMY_SCALE) { ENEMY_SCALE = ms; relayoutMonsters(); }
  app.style.setProperty('--hero-scale', hs * (Number(state.player?.size) || 1));
  if (!settingsDragging) {
    $('#monster-scale').value = Math.round(ms * 100); setText($('#monster-scale-text'), `${Math.round(ms * 100)}%`);
    $('#hero-scale').value = Math.round(hs * 100); setText($('#hero-scale-text'), `${Math.round(hs * 100)}%`);
    setText($('#monster-scale-mini'), `${Math.round(ms * 100)}%`); setText($('#hero-scale-mini'), `${Math.round(hs * 100)}%`);
  }
  // 큰 JPX 버튼: 수동/자동과 네트워크 지연(ms)
  const jpx = state.jpx;
  const jb = $('#jpx-main');
  // 진짜 JPX 글자가 이 버튼 위에 투명하게 겹쳐 있어서, 이 버튼을 누르면 실제로 JPX가 눌린다
  const panelOpen = state.jpxPanel?.view === 'full';
  updateActions(jpx, state.jpxPanel);
  jb.hidden = !jpx; $('#jpx-panel').hidden = !state.jpxPanel;
  setText($('#jpx-panel span'), panelOpen ? 'JPX 창 닫기' : 'JPX 창');
  reportJpxRect();
  if (jpx) {
    const mode = /AUTO/.test(jpx.mode) ? 'AUTO' : /MANUAL/.test(jpx.mode) ? 'MANUAL' : 'JPX';
    setText($('#jpx-mode'), mode);
    setText($('#jpx-delay'), jpx.delay ? `${jpx.delay}ms` : '—');
    jb.classList.toggle('mode-auto', mode === 'AUTO');
    jb.classList.toggle('mode-manual', mode === 'MANUAL');
    // 0.16.16: JPX가 멈춰 있으면(예: 스피릿 엘릭서를 못 써서) 버튼을 빨갛게 하고 이유를 띄운다
    const stop = String(jpx.stop || '').trim();
    jb.classList.toggle('jpx-stop', !!stop);
    if (stop) {
      const why = stop.replace(/^Can'?t use\s+(.+)$/i, '$1 사용 불가').replace(/^Can'?t\s+(.+)$/i, '$1 불가').replace(/^Out of\s+(.+)$/i, '$1 부족')
        .replace(/^No\s+(.+)$/i, '$1 없음').replace(/^Waiting(?: for)?\s*(.*)$/i, (m, x) => x ? `${x} 기다리는 중` : '기다리는 중').replace(/^Paused$/i, '일시정지');
      setText($('#jpx-delay'), `멈춤 · ${why}`);
      jb.title = `JPX 멈춤: ${stop}`;
    } else jb.title = 'JPX 수동/자동 전환';
  }
  soundEnabled = state.soundEnabled !== false;
  hitVoiceOn = state.hitVoice !== false; heroStyleNow = state.player?.style || heroStyleNow;
  { const hv = $('#hit-voice'); if (hv && hv.checked !== hitVoiceOn) hv.checked = hitVoiceOn; }
  applyQuality(state.quality);
  applyMap(state.map, state.mapSetting); if (performance.now() > bgmLocalUntil) setBgmVol(state.bgm);   // 0.16.42: 방금 직접 바꾼 음량을 이전 상태가 되돌리지 않게
  if (state.soundPack) setSoundPack(state.soundPack);
  renderMapButtons(state.maps, state.mapSetting); renderSfxList(state.sfxPacks, state.soundPackNow);
  if (state.res) renderRes(state.res);
  updateSoundHint();
  updateHeroLevel(state.player?.level);
  const spiritActive = Boolean(state.commands?.find(c => c.key === 'spirit')?.active || state.buffs?.some(b => /spirit|스피릿/i.test(b.name || '')));
  hero.classList.toggle('spirit-active', spiritActive);
  const auraColors = { 'fire-mage':'#ff793d', 'lightning-mage':'#ffe66d', 'wind-mage':'#8effc1', 'ice-mage':'#78dcff', 'dark-witch':'#bd82ff', saint:'#fff0a8' };
  hero.style.setProperty('--spirit-aura-color', auraColors[state.player?.char] || '#78dcff');
  saintMode = state.player?.char === 'saint';
  if (state.player?.name) { setText($('#hero-name'), state.player.name); setText(hero.querySelector('.nameplate'), state.player.name); }
  if (state.player?.frameKeys) setHeroFrames(state.player.frameKeys, state.player.hp?.ratio);
  if (state.heroOptions) renderHeroOptions(state.heroOptions, state.heroSetting || {});
  setVital('#vital-hp', state.player?.hp);
  setVital('#vital-mp', state.player?.mp);
  setVital('#vital-sp', state.player?.sp);
  const hpRatio = state.player?.hp?.ratio;
  if (Number.isFinite(hpRatio)) { FXP.ghost($('#vital-hp .vital-bar'), hpRatio); FXP.ghost($('#hero-hp-fill').parentElement, hpRatio); }
  FXP.crisis(Number.isFinite(hpRatio) && hpRatio > 0 && hpRatio <= .3);
  $('#hero-hp-fill').parentElement.style.setProperty('--r', Number.isFinite(hpRatio) ? hpRatio : 1);
  $('#hero-hp-fill').parentElement.classList.toggle('hp-high', !Number.isFinite(hpRatio) || hpRatio >= .5);
  $('#hero-hp-fill').parentElement.classList.toggle('hp-mid', Number.isFinite(hpRatio) && hpRatio >= .11 && hpRatio < .5);
  $('#hero-hp-fill').parentElement.classList.toggle('hp-low', Number.isFinite(hpRatio) && hpRatio <= .10);
  setText($('#hero-hp-text'), state.player?.hp?.text || '—');
  $('#sound-toggle').classList.toggle('is-off', state.soundEnabled === false);
  setText($('#sound-toggle'), state.soundEnabled === false ? '🔇' : '🔊');

  if (state.round && state.round !== lastRound) {
    if (lastRound) showBanner(`라운드 ${state.round}`);
    lastRound = state.round; FXP.clearTransient(); FXP.clearDecals();
    dmgQueue = new WeakMap();
    cancelAnimationFrame(comboFrame); comboFrame = 0; combo = 0; clearTimeout(comboTimer);
    fxLastElec = null;
    clearNamedIntros();
    // 라운드가 바뀌면 화면의 몬스터·이펙트를 싹 비우고 새로 소환한다
    for (const el of enemies.values()) removeEnemy(el);
    enemies.clear(); lastMonsters = [];
    fx.querySelectorAll('.bolt,.shot-pillar,.cc,.elfx,.impact,.dmg,.dmg-float,.combo,.fx-sky-bolt,.crit-line,.fxb,.fx-dark-ring').forEach(n => n.remove());
    entryClock = 0;
    attackCount = 0;
  }
  renderRoster(state.monsters || []);
  renderMonsters(Array.isArray(state.monsters) ? state.monsters : []);

  // 결과창: 같은 문구라도 라운드가 다르면 새 결과로 본다(예전엔 매 라운드 'You are Victorious'가 같아서 두 번째부터 안 뜨던 문제)
  const ckey = state.completion ? `${state.round || 0}|${state.completion}` : '';
  if (ckey && ckey !== resultDismissedFor) {
    if (ckey !== lastCompletion) {
      lastCompletion = ckey;
      setText($('#result-title'), /defeat|lose|fled|패배/i.test(state.completion) ? '전투 종료' : '승리!');
      setText($('#result-text'), state.completion);
    }
    setText($('#result-close'), state.completionAction === 'next' ? '다음 라운드' : '전투 마치기');
    if (result.hidden) { result.hidden = false; placeResult(); }
  } else if (!ckey) {
    result.hidden = true;
    resultDismissedFor = '';
  }
  if (!state.battleActive && !state.completion && !(state.monsters || []).length) setText(logLine, '전투를 기다리는 중');
  else if (logLine.textContent === '전투를 기다리는 중') setText(logLine, '전투 중');
}

// ── 타격 연출 (메이플·테일즈위버 느낌을 참고한 자체 연출) ──
function centerOf(el, fx = .5, fy = .5) {
  const b = el.getBoundingClientRect(), h = stage.getBoundingClientRect();
  return { x: b.left - h.left + b.width * fx, y: b.top - h.top + b.height * fy };
}
function shake(strength = 6) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const k = Math.min(3.5, Math.max(0, strength * .5));
  stage.animate([
    { translate:'0 0' }, { translate:`${k}px ${-k * .4}px`, offset:.22 },
    { translate:`${-k * .6}px ${k * .25}px`, offset:.5 }, { translate:'0 0' },
  ], { duration:180, easing:'ease-out', composite:'add' });
}
// 속성별 시전 마법진: 불은 기존 마법진 그림, 나머지는 각자 다른 모양(CSS)
function castCircle(x, y, element, onMonster = false) {
  if (!FXP.detail('cast', { x, y })) return;
  const root = spawn(`cc cc--${element}${onMonster ? ' cc--under' : ''}`, '', x, y, 1000);
  let html = '<i class="floor"><b class="r1"></b><b class="r2"></b><b class="mark"></b></i><i class="rise"></i>';
  const n = { cold: 6, elec: 5, wind: 4, holy: 7, dark: 6 }[element] || 5;
  for (let k = 0; k < n; k++) html += `<i class="p" style="--k:${k};--x:${Math.round((Math.random() - .5) * 150)}px;animation-delay:${(Math.random() * .25).toFixed(2)}s"></i>`;
  root.innerHTML = html;
}
// 속성 이펙트: 이미지 없이 CSS로만 그려 가볍다
function elementFx(x, y, element, critical, width = 0) {
  const root = spawn(`elfx elfx--${element}${critical ? ' elfx--crit' : ''}`, '', x, y, 900);
  // 이펙트는 맞은 몬스터 좌우 폭보다 넓게(폭의 1.5배 이상)
  root.style.setProperty('--fs', Math.max(1.2, width * 1.5 / 110).toFixed(2));
  const n = FXP.detail('accent', { x, y }) ? ({ fire: 9, cold: 7, elec: 3, wind: 3, holy: 6, dark: 6 }[element] || 6) : 2;
  const colors = { fire: '#ffb040', cold: '#bfeaff', elec: '#fff27a', wind: '#a8ffd0', holy: '#ffe7a0', dark: '#c48aff' };
  FXP.ring({ x, y }, 8, Math.max(50, width * .65), colors[element] || '#ffd36a', .42, critical ? 4 : 3);
  let html = '<i class="core"></i>';
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * 360 + Math.random() * 30, dist = 30 + Math.random() * 50;
    html += `<i class="bit" style="--a:${ang}deg;--d:${dist}px;--s:${(.6 + Math.random() * .8).toFixed(2)};animation-delay:${(Math.random() * .08).toFixed(2)}s"></i>`;
  }
  root.innerHTML = html;
}
function impact(x, y, kind, critical, width = 0) {
  const magic = kind === 'magic' || kind === 'skill' || kind === 'physicalSkill';
  const root = spawn(`impact ${magic ? 'impact--fire' : 'impact--hit'} ${critical ? 'impact--crit' : ''}`, '', x, y, 800);
  root.style.setProperty('--fs', Math.max(1, width * 1.4 / (magic ? 230 : 170)).toFixed(2));
  FXP.ring({ x, y }, 8, Math.max(50, width * .6), magic ? '#ffb35c' : '#fff7d6', .38, 3);
  // 이미지 이펙트: 마법은 폭발, 일반 공격은 베기 + 섬광
  const size = (magic ? 230 : 170) * (critical ? 1.45 : 1);
  if (magic) fxImage(root, FX.explosion, size, 'fx-burst', 0);
  else { fxImage(root, FX.slash, size * 1.15, 'fx-slash', 0); fxImage(root, FX.hitspark, size * .9, 'fx-burst', 40); }
  const accent = FXP.detail('accent', { x, y });
  if (critical && accent) fxImage(root, FX.hitspark, size * 1.3, 'fx-burst', 0);
  const count = accent ? (magic ? 10 : 7) : 2;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = 'spark';
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * (magic ? 70 : 45);
    p.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    p.style.setProperty('--dy', `${Math.sin(a) * d - 10}px`);
    p.style.animationDelay = `${Math.random() * 60}ms`;
    root.append(p);
  }
  if (critical) shake(magic ? 9 : 7);
}
function fxImage(parent, src, size, cls, delay) {
  if (!src) return null;
  const img = document.createElement('img');
  img.className = `fx-img ${cls}`; img.src = src; img.alt = '';
  img.style.width = img.style.height = `${size}px`;
  img.style.setProperty('--rot', `${Math.round(Math.random() * 360)}deg`);
  if (delay) img.style.animationDelay = `${delay}ms`;
  parent.append(img);
  return img;
}
function projectile(to, kind, onHit, element = 'phys') {
  // 0.15.14: 날아가는 구슬(빙글빙글 불덩이 등) 없이, 몬스터 발밑에서 이펙트가 터진다
  const elem = element && element !== 'phys' ? element : '';
  const magic = kind === 'magic' || kind === 'skill' || kind === 'physicalSkill';
  if (magic || elem) castCircle(to.x, to.feet ?? to.y, elem || 'arcane', true);
  if (elem === 'holy') { const pil = spawn('shot-pillar', '', to.x, to.feet ?? to.y, 700); pil.style.width = `${Math.max(70, to.w * 1.5)}px`; }
  setTimeout(onHit, elem === 'holy' ? 70 : magic || elem ? 160 : 60);
}
let combo = 0, comboTimer, comboFrame = 0;
// 0.16.42: 콤보 글자가 몬스터 카드·'N차 공격' 띠·맵 창과 겹치면 그 아래로 내린다(글자가 커져도, 카드 줄이 늘어도)
function clearOfBoxes(el) {
  const st = stage.getBoundingClientRect(), h = el.offsetHeight || 40, w = el.offsetWidth || 200;
  const boxes = [...document.querySelectorAll('#roster > *, #map-opts, .hud-tc .encounter, #pv-map, #pv-mid .hud-roster > *')];
  if (banner.classList.contains('show')) boxes.push(banner);
  const rects = boxes.filter(b => b.offsetParent || b === banner).map(b => b.getBoundingClientRect()).filter(r => r.width && r.height);
  let top = parseFloat(el.style.top) || 0;
  const left = st.left + (parseFloat(el.style.left) || 0) - w / 2;
  for (let i = 0; i < 6; i++) {
    const y0 = st.top + top - 14, y1 = st.top + top + h + 8;   // 떠오르는 14px·확대 여유 포함
    const hit = rects.filter(r => r.bottom > y0 && r.top < y1 && r.right > left && r.left < left + w);
    if (!hit.length) break;
    top = Math.max(...hit.map(r => r.bottom)) - st.top + 18;
  }
  top = Math.min(top, st.height * .78 - h);
  el.style.top = `${Math.round(top)}px`;
}
function bumpCombo() {
  combo += 1;
  clearTimeout(comboTimer);
  comboTimer = setTimeout(() => { combo = 0; }, 2200);
  if (combo >= 3 && !comboFrame) comboFrame = requestAnimationFrame(() => {
    comboFrame = 0;
    if (combo < 3) return;
    const current = fx.querySelector('.combo');
    if (current && performance.now() - current._shownAt < 450) {
      setText(current, `${combo} COMBO`);
      return;
    }
    current?.remove();
    const el = spawn('combo', `${combo} COMBO`, stage.clientWidth * .5, comboY(), 900);
    el._shownAt = performance.now();
    el.style.fontSize = `${Math.min(42, 22 + combo * 2) * (app.classList.contains('pv') ? (parseFloat(getComputedStyle(app).getPropertyValue('--pvz')) || 1) : 1)}px`;
    clearOfBoxes(el);
  });
}
let lastAction = 'attack';

// ── 캐릭터 프레임: 1·2 대기, 3 스킬, 4 피격, 5·6 패배 직전(체력 30% 이하) ──
let heroKeys = [], heroWounded = false, heroMode = 'idle', heroTick = 0, heroModeUntil = 0, heroKeySig = '';
const heroSrc = i => assets.get(heroKeys[Math.min(i, heroKeys.length - 1)]) || '';
const portraitCache = new Map();
let portraitSignature = '';
// 얼굴 아이콘 자르기 위치 [가로 중심, 세로 중심, 한 변] — 808×561 서브컬처 프레임의 얼굴 중앙 기준(0.15.26)
const portraitCrop = {
  'subculture': {
    'fire-mage':[.488,.303,.25], 'lightning-mage':[.537,.285,.25], 'wind-mage':[.506,.269,.25], 'dark-witch':[.481,.348,.25], 'ice-mage':[.506,.308,.25],
    saint:[.475,.328,.25], 'shield-knight':[.494,.348,.25], 'katana-warrior':[.488,.299,.25], 'dagger-rogue':[.5,.365,.25], 'mace-warrior':[.506,.405,.25],
  },
};
function setHeroPortrait(src) {
  if (!src || !heroKeys[0]) return;
  const [, style, job] = heroKeys[0].split(':');
  const signature = `${style}:${job}:${src}`;
  if (signature === portraitSignature) return;
  portraitSignature = signature;
  if (portraitCache.has(signature)) { heroFace.src = portraitCache.get(signature); return; }
  const image = new Image();
  image.onload = () => {
    if (portraitSignature !== signature || !image.naturalWidth || !image.naturalHeight) return;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const preset = portraitCrop[style]?.[job];
    const [cxRatio, cyRatio, sideRatio] = preset || (style === 'hanrorong' ? [.5,.48,.86] : [.5,.23,.34]);
    const side = Math.max(1, Math.min(image.naturalWidth, image.naturalHeight, image.naturalHeight * sideRatio));
    const sx = Math.max(0, Math.min(image.naturalWidth - side, image.naturalWidth * cxRatio - side / 2));
    const sy = Math.max(0, Math.min(image.naturalHeight - side, image.naturalHeight * cyRatio - side / 2));
    ctx.drawImage(image, sx, sy, side, side, 0, 0, 128, 128);
    const portrait = canvas.toDataURL('image/png');
    portraitCache.set(signature, portrait);
    if (portraitSignature === signature) heroFace.src = portrait;
  };
  image.src = src;
}
const heroFootCache = new Map();
function opaqueBottom(src) {
  if (heroFootCache.has(src)) return heroFootCache.get(src);
  const measured = new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try {
        const w = image.naturalWidth, h = image.naturalHeight;
        if (!w || !h || w * h > 1800000) return resolve(null);
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        const alpha = ctx.getImageData(0, 0, w, h).data;
        let bottom = h - 1;
        for (; bottom >= 0; bottom--) {
          let visible = false;
          for (let x = 0; x < w; x++) if (alpha[(bottom * w + x) * 4 + 3] > 12) { visible = true; break; }
          if (visible) break;
        }
        resolve(bottom >= 0 ? { bottom, width: w, height: h } : null);
      } catch { resolve(null); }
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
  heroFootCache.set(src, measured);
  return measured;
}
async function alignHeroFoot(src) {
  if (!src) return;
  const currentBox = await opaqueBottom(src);
  if (heroArt.getAttribute('src') !== src || !currentBox) return;
  const scale = Math.min(heroArt.clientWidth / currentBox.width, heroArt.clientHeight / currentBox.height);
  const frameScale = hero.classList.contains('hero--small-set') ? .54 : 1;
  const shift = Math.max(0, (currentBox.height - 1 - currentBox.bottom) * scale * frameScale);
  heroArt.style.setProperty('--hero-foot-shift', `${shift.toFixed(1)}px`);
}
function setHeroFrames(keys, hpRatio) {
  const sig = keys.join('|');
  if (sig !== heroKeySig) { heroKeySig = sig; heroKeys = keys; heroTick = 0; heroArt.style.setProperty('--hero-foot-shift', '0px'); hero.classList.toggle('hero--small-set', keys.length < 6); }
  heroWounded = Number.isFinite(hpRatio) && hpRatio <= .3 && heroKeys.length >= 6;
  setHeroPortrait(heroSrc(0));
  drawHero();
}
// 가로로 넓은 프레임(서브컬처 808×561)은 높이에 맞춰 그리고, 골반(프레임 가운데)을 캐릭터 칸 가운데에 둔다
function fitWideHero() {
  const w = heroArt.naturalWidth, h = heroArt.naturalHeight;
  if (!w || !h || w / h < 1.2) { heroArt.classList.remove('hero-art--wide'); heroArt.style.removeProperty('--wide-w'); return; }
  heroArt.classList.add('hero-art--wide');
  const boxH = hero.clientHeight * .96;
  heroArt.style.setProperty('--wide-w', `${(boxH * w / h).toFixed(1)}px`);
  heroArt.style.setProperty('--wide-h', `${boxH.toFixed(1)}px`);
}
heroArt.addEventListener('load', fitWideHero);
addEventListener('resize', fitWideHero);
function drawHero() {
  if (!heroKeys.length) return;
  const six = heroKeys.length >= 6;
  if (heroMode !== 'idle' && performance.now() > heroModeUntil) heroMode = 'idle';
  let i;
  if (heroMode === 'skill') i = 2;
  else if (heroMode === 'hit') i = six ? 3 : 1;
  else i = heroWounded ? 4 + (heroTick % 2) : (heroTick % 2);
  const src = heroSrc(i);
  if (src) {
    if (heroArt.getAttribute('src') !== src) heroArt.src = src;
    alignHeroFoot(src);
  }
}
function heroPose(mode, ms) { heroMode = mode; heroModeUntil = performance.now() + ms; drawHero(); setTimeout(drawHero, ms + 20); }
setInterval(() => { heroTick++; drawHero(); }, 480);

// ── 역동적인 몬스터: 가끔 점프하고, 불법사에게 돌진해 부딪히면 튕겨 나간다 ──
const busy = new WeakSet();
function heroHurt() {
  restart(hero, 'hurt', 420);
  heroPose('hit', 380);
}
function hop(el, height = 34) {
  if (busy.has(el)) return;
  busy.add(el);
  el.animate([
    { transform: 'translate(0,0) scale(1,1)' }, { transform: 'translate(0,2px) scale(1.06,.92)', offset: .12 },
    { transform: `translate(0,-${height}px) scale(.96,1.06)`, offset: .5 }, { transform: 'translate(0,0) scale(1.05,.94)', offset: .88 },
    { transform: 'translate(0,0) scale(1,1)' },
  ], { duration: 560, easing: 'ease-in-out' }).onfinish = () => busy.delete(el);
}
function charge(el, onContact) {
  if (busy.has(el) || el.classList.contains('dead') || el.classList.contains('entering')) { onContact?.(); return; }
  busy.add(el);
  playBuf('monsterSwing', .45);
  // Walking and rank changes animate left independently. Recompute the available
  // distance from the current slot so a charge cannot carry the enemy past the hero.
  const start = performance.now();
  let landed = false;
  el.classList.add('charging');
  function step(now) {
    if (!el.isConnected) return;
    const elapsed = Math.max(0, now - start);
    if (!landed && elapsed >= 560) {
      landed = true;
      heroHurt();
      const c = centerOf(heroArt, .7, .5);
      impact(c.x, c.y, 'hit', false);
      onContact?.();
    }
    if (elapsed >= 1180) {
      el.style.removeProperty('translate');
      el.classList.remove('charging');
      busy.delete(el);
      return;
    }
    const t = landed ? (elapsed - 560) / 620 : elapsed / 560;
    const travel = landed ? (1 - t) ** 2 : t * (.35 + .65 * t);
    const jump = landed ? 46 * Math.sin(Math.PI * t) : (34 - 20 * t) * Math.abs(Math.sin(2 * Math.PI * t));
    const front = hero.offsetLeft + hero.offsetWidth * .72;
    const slot = enemiesEl.offsetLeft + el.offsetLeft;
    const dx = Math.min(0, front - slot);
    el.style.translate = `${dx * travel}px ${-jump}px`;
    el._chargeFrame = requestAnimationFrame(step);
  }
  el._chargeFrame = requestAnimationFrame(step);
}
function aliveEnemies() {
  return [...enemies.values()].filter(el => !el.classList.contains('dead') && !el.classList.contains('entering') && el._entered)
    .sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex));
}
setInterval(() => {
  if (document.hidden) return;
  const list = aliveEnemies();
  list.forEach((el, rank) => {
    const r = Math.random();
    if (rank < 3 && r < .05) charge(el);          // 앞쪽 몬스터가 가끔 돌진
    else if (r < .16) hop(el, 20 + Math.random() * 30);  // 아무나 가끔 점프
  });
}, 900);

// ── 효과음 (전투 화면에서 직접 재생). 브라우저는 사용자가 화면을 한 번 눌러야 소리를 허용한다. ──
let audio, noiseBuf, soundEnabled = true;
const lastSfx = new Map();
function unlockAudio(event) {
  // Keep the hint under the finger until click so a slot below cannot receive the tap.
  if (event?.target?.id === 'sound-hint' && event.type !== 'click') return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audio || audio.state === 'closed') audio = new Ctx();
  if (audio.state === 'suspended') audio.resume().then(updateSoundHint).catch(() => {});
  updateSoundHint();
  warmPack();
  prepareReverb();
}
setTimeout(warmSounds, 400); // 화면이 열리면 쉬는 시간에 효과음 데이터를 하나씩 만든다
function updateSoundHint() {
  const locked = soundEnabled && (!audio || audio.state !== 'running');
  $('#sound-hint').hidden = !locked;
}
// 터치 기기는 pointerdown만으로는 소리 재생 허락이 안 나서, 손을 뗄 때(pointerup/touchend/click)에도 켠다.
// 첫 터치가 버튼이어도 그 버튼은 그대로 눌리고 소리도 같이 켜진다.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown']) document.addEventListener(type, unlockAudio, true);
function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = audio.createBuffer(1, audio.sampleRate * .8, audio.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function bus(vol, at) { const g = audio.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.linearRampToValueAtTime(vol, at + .004); g.connect(master()); return g; }
let masterGain;
function master() {
  if (masterGain) return masterGain;
  const comp = audio.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
  // 0.16.27: 효과음 전체를 압축기 뒤에서 약 -6dB 낮춰 배경음악(압축기·이 게인 우회)이 확실히 앞에 오게
  const sfxOut = audio.createGain(); sfxOut.gain.value = .575;   // 0.16.28: 15% 키움
  masterGain = audio.createGain(); masterGain.gain.value = .9; masterGain.connect(comp).connect(sfxOut).connect(audio.destination);
  return masterGain;
}
function tone(type, f0, f1, at, dur, vol) {
  const o = audio.createOscillator(), g = bus(vol, at);
  o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
  g.gain.exponentialRampToValueAtTime(.0001, at + dur); o.connect(g); o.start(at); o.stop(at + dur + .02);
}
function hiss(type, f0, f1, q, at, dur, vol) {
  const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = bus(vol, at);
  src.buffer = noise(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + dur);
  g.gain.exponentialRampToValueAtTime(.0001, at + dur); src.connect(f).connect(g); src.start(at, Math.random() * .3, dur + .05);
}
// ── 미리 만들어 둔 효과음(버퍼): 타격음은 데미지 숫자가 뜰 때마다 나므로 재생할 때 노드 2개만 쓴다 ──
const SR = 22050; // 효과음 버퍼는 22kHz로 만든다(만드는 시간 절반, 소리 차이는 거의 없음)
let bank = null;
function makeBuf(dur, fn) {
  // 소리 데이터만 만든다(오디오 장치 없이도 가능 → 화면이 열리자마자 쉬는 시간에 미리 만들어 둠)
  const d = new Float32Array(Math.round(dur * SR)); let st = {};
  for (let i = 0; i < d.length; i++) d[i] = fn(i / SR, st);
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v)); if (peak > 0) for (let i = 0; i < d.length; i++) d[i] /= peak;
  return d;
}
const rnd = () => Math.random() * 2 - 1;
const env = (t, a, d) => t < a ? t / a : Math.exp(-(t - a) / d);
const sat = x => Math.tanh(x * 1.6);
function sweep(st, key, f, t) { st[key] = (st[key] || 0) + 2 * Math.PI * f / SR; return Math.sin(st[key]); }
let recipes = null;
function buildBank() {
  // 게임에서 흔히 쓰는 결: 짧은 노이즈 '탁' + 낮은 '쿵', 고음은 걸러서 둔탁하게
  const lp = (st, k, x, c) => (st[k] = (st[k] || 0) + c * (x - (st[k] || 0)));
  const hp = (st, k, x, c) => x - lp(st, k, x, c);
  const thump = (s, k, t, f0, f1, rate, dec) => sweep(s, k, f1 + (f0 - f1) * Math.exp(-t * rate), t) * env(t, .002, dec);
  const crack = (s, k, t, cut, dec) => lp(s, k, rnd(), cut) * env(t, .0005, dec);
  // 라그나로크 마법사 계열 느낌(새로 만든 소리): 시전할 때 '우웅~' 올라가는 영창 + 속성 소리
  const chant = (s, t, len, f0, f1) => (sweep(s, 'c1', f0 + (f1 - f0) * Math.min(1, t / len), t) * .6 + sweep(s, 'c2', (f0 + (f1 - f0) * Math.min(1, t / len)) * 1.5, t) * .3) * (.75 + .25 * Math.sin(t * 2 * Math.PI * 9)) * Math.min(1, t / .1) * Math.exp(-Math.max(0, t - len) * 9);
  // ── 목소리(애니메 여성 캐릭터풍 짧은 피격 소리) — 성대 떨림 + 모음 공명으로 새로 합성 ──
  const bqr = (f, x) => { const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; };
  // 미소녀(일본 애니풍) 짧은 비명: 높고 맑은 목소리, 올라갔다 떨어지는 억양, 끝은 'っ'처럼 딱 끊김
  const voice = ({ dur, f0, F, A, burst = 0, breath = .04, rel = .018, oq = .42 }) => () => {
    const fl = [0, 1, 2].map(() => ({ x1: 0, x2: 0, y1: 0, y2: 0 })); const Q = [7, 10, 13]; let ph = 0, jit = 0;
    const set = (f, fr, q) => { const w0 = 2 * Math.PI * fr / SR, al = Math.sin(w0) / (2 * q), a0 = 1 + al; f.b0 = al / a0; f.b2 = -al / a0; f.a1 = -2 * Math.cos(w0) / a0; f.a2 = (1 - al) / a0; };
    return makeBuf(dur + .02, t => {
      const u = Math.min(1, t / dur);
      jit += (Math.random() - .5) * .003; jit *= .99;
      ph = (ph + f0(u) * (1 + jit) / SR) % 1;
      const glot = (ph < oq ? Math.sin(Math.PI * ph / oq) ** 2 : 0) - oq / 2;  // 성대 펄스(짧게 열려 밝은 소리)
      const env = Math.min(1, t / .008) * (t > dur - rel ? Math.max(0, (dur - t) / rel) : 1);
      const src = glot + rnd() * breath;
      const Fs = F(u); let v = 0;
      for (let k = 0; k < 3; k++) { set(fl[k], Fs[k], Q[k]); v += bqr(fl[k], src) * A[k]; }
      const b = burst && t < burst ? rnd() * (1 - t / burst) * .55 : 0;
      return v * env + b;
    });
  };
  const arc = (a, peak, b) => u => u < .3 ? a + (peak - a) * (u / .3) : peak + (b - peak) * ((u - .3) / .7);
  recipes = {
    // 몬스터가 캐릭터를 칠 때: 묵직한 '퍽' + 짧은 긁힘(발톱·몸통 박치기)
    monsterHit: () => makeBuf(.32, (t, s) => sat(thump(s, 'p', t, 95, 38, 18, .11) * 1.6 + lp(s, 'l', rnd(), .18) * env(t, .001, .03) * 1.6 + hp(s, 'h', rnd(), .35) * (t > .015 && t < .09 ? Math.sin(Math.PI * (t - .015) / .075) : 0) * .35)),
    // 몬스터 돌진 바람
    monsterSwing: () => makeBuf(.3, (t, s) => lp(s, 'l', hp(s, 'h', rnd(), .04), .05 + .2 * Math.sin(Math.PI * Math.min(1, t / .3))) * Math.sin(Math.PI * Math.min(1, t / .3)) * 2.2),
    // 내 일반 공격 휘두름: '휙'
    swing: () => makeBuf(.22, (t, s) => hp(s, 'h', lp(s, 'l', rnd(), .12 + .55 * Math.sin(Math.PI * Math.min(1, t / .18))), .1) * Math.sin(Math.PI * Math.min(1, t / .2)) * 1.6),
    // 몬스터 쓰러짐: '털썩'
    thud: () => makeBuf(.3, (t, s) => sat(thump(s, 'p', t, 80, 34, 14, .1) * 1.3 + lp(s, 'l', rnd(), .08) * env(t, .003, .05) * 1.4)),
    // 처치: 부드러운 '펑' + 맑은 A장조 반짝임
    kill: () => makeBuf(.8, (t, s) => sat(lp(s, 'l', rnd(), .06 + .3 * Math.exp(-t * 12)) * env(t, .004, .12) * 1.6 + thump(s, 'p', t, 70, 30, 10, .15) * 1.1) * .8 + [880, 1108.7, 1318.5].reduce((v, f, k) => v + (t > .06 + k * .05 ? Math.sin(2 * Math.PI * f * (t - .06 - k * .05)) * Math.exp(-(t - .06 - k * .05) * 6) * .14 : 0), 0)),
    // 라운드 시작: 짧은 A장조 두 음 '띵-딩'
    round: () => makeBuf(.9, t => [[0, 659.3], [.12, 880]].reduce((v, [t0, f]) => v + (t > t0 ? (Math.sin(2 * Math.PI * f * (t - t0)) + .3 * Math.sin(4 * Math.PI * f * (t - t0))) * Math.exp(-(t - t0) * 4.5) * Math.min(1, (t - t0) / .006) : 0), 0) * .5),
    // 피격 목소리(미소녀 일본 애니풍): 'あっ'(앗) · 'んっ'(응읏) · 'いたっ'(이탓) · 세게 맞으면 'きゃっ'(꺄앗)
    voiceAh: voice({ dur: .15, f0: arc(800, 930, 700), F: () => [1100, 1800, 3400], A: [1, .6, .3] }),
    voiceUt: voice({ dur: .13, f0: arc(720, 800, 640), F: () => [320, 2400, 3300], A: [1, .12, .08], oq: .5 }),
    voiceIta: voice({ dur: .2, f0: arc(860, 960, 760), F: u => u < .4 ? [380, 2900, 3600] : [1100, 1800, 3400], A: [1, .55, .3] }),
    voiceKya: voice({ dur: .24, f0: arc(950, 1120, 820), F: u => [400 + 700 * Math.min(1, u / .3), 2700 - 900 * Math.min(1, u / .3), 3500], A: [1, .65, .3], burst: .014 }),
    // 포션: 마시는 소리 — 입술 '쪽' 떼는 소리 없이, 낮고 둥근 목 넘김 '꿀꺽' 두 번 + 병 속 물 출렁임(고음·숨소리 없음)
    potion: () => makeBuf(.9, (t, s) => {
      let v = 0;
      for (const g0 of [.05, .4]) {
        const u = t - g0;
        if (u >= 0 && u < .22) {
          v += Math.sin(2 * Math.PI * (150 + 140 * Math.min(1, u / .05)) * u) * Math.min(1, u / .01) * Math.exp(-u * 16) * .9;   // '꿀' 낮게 올라가는 울림
          if (u > .05) { const w = u - .05; v += Math.sin(2 * Math.PI * 230 * w) * Math.min(1, w / .005) * Math.exp(-w * 30) * .55; }  // '꺽' 짧게 닫힘
          v += lp(s, 'n' + g0, rnd(), .06) * Math.exp(-u * 25) * .8;
        }
      }
      const pour = lp(s, 'p2', lp(s, 'p1', rnd(), .05), .05) * (1 + .6 * Math.sin(t * 2 * Math.PI * 9)) * Math.sin(Math.PI * Math.min(1, t / .75)) * (t < .75 ? 1 : 0) * 1.4;
      return sat(v + pour);
    }),
    // 스크롤: '사락' 종이 펼침 + 위로 번지는 마법 반짝임
    scroll: () => makeBuf(1.1, (t, s) => {
      const rustle = t < .35 ? lp(s, 'l', hp(s, 'h', rnd(), .15), .5) * (Math.random() < .35 ? 1 : .25) * Math.sin(Math.PI * t / .35) * .9 : 0;
      let sh = 0; [440, 554.4, 659.3, 880, 1108.7, 1318.5].forEach((f, k) => { const t0 = .25 + k * .06; if (t > t0) { const u = t - t0; sh += Math.sin(2 * Math.PI * f * u) * Math.exp(-u * 4.5) * Math.min(1, u / .01) * .14; } });
      const air = t > .2 ? lp(s, 'a', rnd(), .03) * Math.sin(Math.PI * Math.min(1, (t - .2) / .9)) * .8 : 0;
      return rustle + sh + air;
    }),
    // 물리: 고기 때리는 듯한 둔탁한 타격
    hit: () => makeBuf(.2, (t, s) => sat(crack(s, 'n', t, .35, .012) * 1.6 + thump(s, 'p', t, 150, 48, 30, .07) * 1.3 + thump(s, 'q', t, 320, 140, 40, .025) * .35)),
    hitHeavy: () => makeBuf(.26, (t, s) => sat(crack(s, 'n', t, .25, .018) * 1.8 + thump(s, 'p', t, 120, 40, 22, .1) * 1.5)),
    // 크리티컬: 묵직한 저음 + 짧은 금속성 '캉'(낮은 음, 금방 사라짐)
    // 크리티컬: 날카로운 금속 '카캉' + 묵직한 쿵(검사·도적 크리 느낌)
    crit: () => makeBuf(.5, (t, s) => sat(crack(s, 'n', t, .5, .015) * 1.6 + thump(s, 'p', t, 120, 40, 16, .12) * 1.5) + (sweep(s, 'a', 1480, t) + sweep(s, 'b', 2217.5, t) * .7 + sweep(s, 'c', 3520, t) * .35) * env(t, .001, .07) * .5 + (t > .045 ? (sweep(s, 'd', 1760, t) + sweep(s, 'e', 2637, t) * .6) * env(t - .045, .001, .06) * .4 : 0)),
    // 불: '퍼엉' 폭발
    // 불(파이어 볼트풍): '화악' 불꽃이 터지며 타닥
    fire: () => makeBuf(.5, (t, s) => sat(lp(s, 'l', rnd(), .08 + .4 * Math.exp(-t * 10)) * env(t, .004, .14) * 3 + thump(s, 'p', t, 110, 40, 14, .1) * 1.1 + (Math.random() < .012 * Math.exp(-t * 4) ? rnd() * 1.5 : 0))),
    // 얼음: '쩍' 깨지는 소리 + 둔탁한 몸통
    // 얼음(프로스트 다이버풍): '쩡' 얼어붙는 유리 소리 + 부서지는 결정
    cold: () => makeBuf(.5, (t, s) => sat(hp(s, 'h', rnd(), .3) * env(t, .0005, .025) * 1.1 + thump(s, 'p', t, 200, 80, 30, .05) * .8) + (sweep(s, 'a', 2217.5, t) + sweep(s, 'b', 3520, t) * .6 + sweep(s, 'c', 4435, t) * .3) * env(t, .001, .12) * .3 + (t > .08 && Math.random() < .03 * Math.exp(-(t - .08) * 8) ? rnd() * .8 : 0)),
    // 전기: '파직'
    // 전기(라이트닝 볼트풍): '빠지직-쾅' 번개 꽂힘
    elec: () => makeBuf(.45, (t, s) => sat(hp(s, 'h', rnd(), .3) * (Math.random() < .5 - t ? 1.4 : .1) * env(t, .001, .12) + lp(s, 'l', rnd(), .1) * env(t, .002, .15) * 2 + thump(s, 'p', t, 100, 35, 12, .12) * 1.2)),
    // 바람: '휙' 베는 바람
    // 바람(칼바람풍): '쉭-' 날카롭게 베고 지나감
    wind: () => makeBuf(.35, (t, s) => hp(s, 'h', lp(s, 'l', rnd(), .2 + .5 * Math.sin(Math.PI * Math.min(1, t / .2))), .15) * Math.sin(Math.PI * Math.min(1, t / .25)) * 2 + thump(s, 'p', t, 150, 60, 30, .04) * .6),
    // 신성: 둔탁한 타격 + 낮고 부드러운 종소리
    // 신성 타격: 부드러운 '팅' 종소리 + 가벼운 몸통
    // 신성 타격: 빛이 꽂히는 '촤앙' — 위로 쓸리는 밝은 바람 + 맑은 종 + 가벼운 몸통
    holy: () => makeBuf(.6, (t, s) => sat(hp(s, 'h', lp(s, 'l', rnd(), .15 + .5 * Math.min(1, t / .08)), .2) * env(t, .01, .06) * 1.2 + thump(s, 'p', t, 140, 60, 26, .05) * .7) + (sweep(s, 'a', 1760, t) + sweep(s, 'b', 2637, t) * .5 + sweep(s, 'c', 3520, t) * .2) * Math.min(1, t / .004) * Math.exp(-t * 7) * .22),
    // 암흑: 깊은 '쿠웅'
    // 암흑(소울 스트라이크·네이팜 비트풍): '우웅-퍽' 영혼이 꽂히는 으스스한 소리
    dark: () => makeBuf(.55, (t, s) => sat(thump(s, 'p', t, 90, 32, 10, .16) * 1.4 + lp(s, 'l', rnd(), .04) * env(t, .002, .08) * 2.2) + sweep(s, 'g', 220 * (1 + .015 * Math.sin(t * 40)), t) * env(t, .02, .2) * .35),
    // 시전음: 기를 모으는 '우웅~' 결에 속성 색만 다르게 (고음 비프 없음)
    castFire: () => makeBuf(.75, (t, s) => chant(s, t, .45, 164.8, 329.6) * .55 + sat(lp(s, 'l', rnd(), .03 + .15 * Math.min(1, t / .5)) * Math.min(1, t / .35) * Math.exp(-Math.max(0, t - .45) * 9) * 2.2)),
    castCold: () => makeBuf(.75, (t, s) => chant(s, t, .45, 220, 440) * .5 + [1760, 2217.5, 2637, 3520].reduce((v, f, k) => v + (t > .1 + k * .07 ? sweep(s, 'k' + k, f, t) * Math.exp(-(t - .1 - k * .07) * 8) : 0), 0) * .14 + hp(s, 'h', rnd(), .2) * Math.min(1, t / .3) * Math.exp(-Math.max(0, t - .45) * 9) * .25),
    castElec: () => makeBuf(.7, (t, s) => chant(s, t, .45, 185, 370) * .5 + sat(hp(s, 'h', rnd(), .3) * (Math.random() < .08 + .4 * Math.min(1, t / .45) ? 1 : 0) * Math.exp(-Math.max(0, t - .45) * 10) * .8)),
    castWind: () => makeBuf(.75, (t, s) => chant(s, t, .45, 220, 440) * .45 + lp(s, 'l', rnd(), .03 + .15 * Math.sin(Math.PI * Math.min(1, t / .7))) * Math.sin(Math.PI * Math.min(1, t / .7)) * 2.2),
    // 성녀(신성) 시전: 위로 올라가는 맑은 종소리 '뾰로롱' + 은은한 화음 바탕
    // 성녀(신성) 시전: 낮은 오르간 화음 + 은은한 합창 숨결 + 멀리서 울리는 성당 종(중후하고 성스럽게)
    // 성녀(신성) 시전: 라그나로크 프리스트풍(새로 만든 소리) — 천사 합창 "아~" 화음 + 하프처럼 올라가는 반짝임 + 따뜻한 종
    castHoly: () => {
      const w = 1 / SR, chord = [220, 277.2, 329.6, 440], ph = new Float64Array(8);
      // 모음 '아' 공명(800Hz, 1150Hz) — 간단한 2차 대역 통과 필터
      const bq = (f, q) => { const w0 = 2 * Math.PI * f / SR, al = Math.sin(w0) / (2 * q), a0 = 1 + al; return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 }; };
      const run = (f, x) => { const y = f.b0 * x + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; };
      const F1 = bq(800, 5), F2 = bq(1150, 6), F3 = bq(2900, 8);
      const harp = [440, 554.4, 659.3, 880, 1108.7, 1318.5, 1760], hp2 = new Float64Array(7);
      const BF = [880, 1760.9, 2637, 1318.5], bp = new Float64Array(4);
      return makeBuf(1.5, (t) => {
        const vib = 1 + .004 * Math.sin(t * 2 * Math.PI * 5.2) * Math.min(1, t / .3);
        let saw = 0;
        for (let k = 0; k < 4; k++) for (let d = 0; d < 2; d++) {
          const i = k * 2 + d; ph[i] = (ph[i] + chord[k] * (d ? 1.004 : .997) * vib * w) % 1; saw += ph[i] * 2 - 1;
        }
        const choir = (run(F1, saw) * 1 + run(F2, saw) * .7 + run(F3, saw) * .25) * Math.min(1, t / .18) * Math.exp(-Math.max(0, t - .7) * 3.5);
        let gl = 0;
        for (let k = 0; k < 7; k++) { const t0 = .08 + k * .045; if (t > t0) { const u = t - t0; hp2[k] += 2 * Math.PI * harp[k] / SR; gl += Math.sin(hp2[k]) * Math.exp(-u * 6) * Math.min(1, u / .003); } }
        let bell = 0;
        if (t > .02) { const u = t - .02; for (let k = 0; k < 4; k++) { bp[k] += 2 * Math.PI * BF[k] / SR; bell += [1, .45, .2, .35][k] * Math.sin(bp[k]); } bell *= Math.exp(-u * 3) * Math.min(1, u / .004); }
        return choir * .9 + gl * .13 + bell * .16;
      });
    },
    castDark: () => makeBuf(.85, (t, s) => chant(s, t, .5, 146.8, 110) * .6 + sat(sweep(s, 'a', 55 + 15 * Math.sin(t * 7), t) * Math.min(1, t / .25) * Math.exp(-Math.max(0, t - .5) * 7) + lp(s, 'l', rnd(), .02) * Math.min(1, t / .3) * Math.exp(-Math.max(0, t - .5) * 7) * 2)),
    // 스킬 발동(검사·기사 스킬풍): 기를 모으는 '우웅' + 칼날 '스릉' + 마무리 '쿵'
    castPhys: () => makeBuf(.6, (t, s) => lp(s, 'l', rnd(), .02 + .2 * Math.min(1, t / .3)) * Math.min(1, t / .3) * Math.exp(-Math.max(0, t - .3) * 12) * 1.6 + (t > .18 ? (sweep(s, 'a', 2637, t) + sweep(s, 'b', 3520, t) * .5) * Math.exp(-(t - .18) * 9) * Math.min(1, (t - .18) / .004) * .22 + hp(s, 'h', rnd(), .3) * Math.exp(-(t - .18) * 25) * .4 : 0) + (t > .3 ? sat(thump(s, 'p', t - .3, 110, 45, 16, .1) * 1.2) : 0)),
  };
}
// 공간감: 짧은 잔향 하나를 모든 효과음이 함께 쓴다(노드 1개)
// Build the stereo impulse in small idle slices. Never make the first hit wait.
let verb = null, preparingVerb = null;
function prepareReverb() {
  const ctx = audio;
  if (!ctx || !soundEnabled || verb?.context === ctx || preparingVerb === ctx) return;
  preparingVerb = ctx;
  const schedule = fn => window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 160 }) : setTimeout(fn, 12);
  const len = Math.round(ctx.sampleRate * .7);
  let ir, channel = 0, index = 0, low = 0;
  function step() {
    if (ctx !== audio || ctx.state === 'closed') return;
    ir ||= ctx.createBuffer(2, len, ctx.sampleRate);
    const data = ir.getChannelData(channel), end = Math.min(len, index + 3072);
    for (; index < end; index++) {
      low += .25 * (Math.random() * 2 - 1 - low);
      const t = 1 - index / len;
      data[index] = low * t * t * t;
    }
    if (index === len) { index = 0; low = 0; channel++; }
    if (channel < 2) { schedule(step); return; }
    const conv = ctx.createConvolver(); conv.buffer = ir;
    const send = ctx.createGain(); send.gain.value = .15;
    send.connect(conv).connect(master());
    verb = send; preparingVerb = null;
  }
  schedule(step);
}
// 소리는 처음 쓸 때 하나씩 만들고, 남은 것은 쉬는 시간에 하나씩 미리 만든다(라운드 시작 순간 렉 방지)
const pcm = {};
const predecoded = new Map();
// ── 효과음 묶음: 선택한 묶음에 그 이름의 파일이 있으면 파일 소리, 없으면 코드 합성음 ──
let soundPack = SOUND_PACKS.v2 ? 'v2' : 'v1';
const packBufs = new Map();      // '묶음:이름' → AudioBuffer
const packLoading = new Set();
function packFile(name) { return SOUND_PACKS[soundPack]?.files?.[name]; }
function loadPackSound(name) {
  const url = packFile(name), key = `${soundPack}:${name}`;
  if (!url || !audio || packBufs.has(key) || packLoading.has(key)) return;
  packLoading.add(key);
  const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  audio.decodeAudioData(bytes.buffer).then(buf => packBufs.set(key, buf)).catch(() => {}).finally(() => packLoading.delete(key));
}
function warmPack() { if (audio) Object.keys(SOUND_PACKS[soundPack]?.files || {}).forEach(loadPackSound); }
function setSoundPack(id) {
  if (!SOUND_PACKS[id] || id === soundPack) return;
  soundPack = id; warmPack();
  const sel = $('#sound-pack'); if (sel && sel.value !== id) sel.value = id;
}
function packVolume(name) { const v = SOUND_PACKS[soundPack]?.volume?.[name]; return typeof v === 'number' ? v : 1; }
function sound(name) {
  if (packFile(name)) {
    const buf = packBufs.get(`${soundPack}:${name}`);
    if (buf) return buf;
    loadPackSound(name);
    if (soundPack !== 'v1') return null;     // 다른 묶음은 풀리기 전엔 조용히(합성음이 섞여 나오지 않게)
  }
  if (!recipes) buildBank();
  if (!bank) bank = {};
  if (!bank[name]) {
    if (!pcm[name] && recipes[name]) pcm[name] = recipes[name]();
    if (!pcm[name] || !audio) return null;
    const b = audio.createBuffer(1, pcm[name].length, SR); b.copyToChannel(pcm[name], 0); bank[name] = b;
  }
  return bank[name];
}
function warmSounds() {
  if (!recipes) buildBank();
  if (!bank) bank = {};
  const left = Object.keys(recipes).filter(k => !pcm[k]);
  if (!left.length) return;
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 120));
  idle(() => { pcm[left[0]] = recipes[left[0]](); warmSounds(); }, { timeout: 3000 });
}
let voices = 0;
// 겹쳐도 예쁘게: 음이 있는 소리는 모두 A장조 음으로 맞추고, 음높이를 흔들지 않으며,
// 시전음은 한 번에 하나(새 시전이 오면 앞의 것을 부드럽게 줄임), 동시에 많이 날수록 하나하나 작게.
const TONAL = new Set(['potion', 'scroll', 'voiceAh', 'voiceUt', 'voiceIta', 'voiceKya', 'round', 'kill', 'holy', 'cold', 'crit', 'castHoly', 'castCold', 'castFire', 'castElec', 'castWind', 'castDark']);
let castVoice = null;
function playBuf(name, vol = .8, rate = 1) {
  if (!soundEnabled || !audio || audio.state !== 'running') return;
  if (voices >= 8) return;
  const now = audio.currentTime, isCast = name.startsWith('cast');
  const gap = isCast ? .25 : name.startsWith('voice') ? .5 : TONAL.has(name) ? .09 : .035;
  if (now - (lastSfx.get('buf:' + name) ?? -1) < gap) return;
  const buf = sound(name); if (!buf) return;
  lastSfx.set('buf:' + name, now);
  if (isCast && castVoice) { try { castVoice.g.gain.cancelScheduledValues(now); castVoice.g.gain.setTargetAtTime(0, now, .04); castVoice.src.stop(now + .2); } catch (_) {} }
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = buf; src.playbackRate.value = name.startsWith('voice') ? rate * (.97 + Math.random() * .06) : TONAL.has(name) ? rate : rate * (.96 + Math.random() * .08);
  g.gain.value = vol * packVolume(name) / Math.sqrt(1 + voices * .35);
  src.connect(g); g.connect(master());
  if (verb) g.connect(verb); else prepareReverb();
  voices++;
  src.onended = () => { voices--; g.disconnect(); if (castVoice?.src === src) castVoice = null; };
  if (isCast) castVoice = { src, g };
  src.start(now);
}
function hitSound(element, critical, heavy) {
  if (critical) playBuf('crit', .75);
  const name = element && element !== 'phys' ? element : heavy ? 'hitHeavy' : 'hit';
  playBuf(name, element && element !== 'phys' ? .6 : .7);
}
function castSound(element) {
  if (saintMode && packFile('holy1')) return;   // 성녀는 전용 스킬음을 사용한다
  const map = { fire:'castFire', cold:'castCold', elec:'castElec', wind:'castWind', holy:'castHoly', dark:'castDark' };
  playBuf(map[element] || 'castPhys', element === 'holy' ? .7 : .5);
}

function playSfx(name, opts = {}) {
  if (name === 'swing' && saintMode && packFile('holy1')) return;
  if (!soundEnabled || !audio || audio.state !== 'running') return;
  const now = audio.currentTime;
  if (now - (lastSfx.get(name) ?? -1) < .04) return;
  lastSfx.set(name, now);
  const t = now + (opts.delay || 0);
  // 예전 합성음 대신 새 버퍼 소리(라그풍)로 낸다. 타격·시전·피격은 화면 이벤트에서 따로 낸다.
  if (['swing', 'thud', 'kill', 'round'].includes(name)) { setTimeout(() => playBuf(name, name === 'round' ? .7 : .6), (opts.delay || 0) * 1000); return; }
  if (['cast', 'hit', 'boom', 'crit', 'hurt'].includes(name)) return;
  switch (name) {
    case 'swing': hiss('bandpass', 600, 3000, 1.1, t, .18, .3); break;
    case 'cast':
      [523, 659, 784, 1047, 1319].forEach((f, k) => tone('triangle', f, f * 1.01, t + k * .04, .26, .09));
      hiss('bandpass', 300, 3600, .7, t + .1, .38, .22); break;
    case 'hit':
      hiss('highpass', 3200, 1600, .7, t, .05, .55);
      tone('square', 1500, 600, t, .07, .12);
      tone('sine', opts.heavy ? 160 : 240, 60, t, .12, opts.heavy ? .55 : .3); break;
    case 'boom':
      hiss('lowpass', 2200, 120, .6, t, .45, .7);
      tone('sine', 120, 38, t, .38, .7);
      tone('triangle', 900, 260, t, .14, .1); break;
    case 'crit':
      tone('sine', 2093, 2093, t, .32, .16); tone('sine', 3136, 3136, t + .03, .28, .11); tone('sine', 4186, 4186, t + .06, .22, .06); break;
    case 'hurt': tone('sawtooth', 240, 70, t, .18, .22); hiss('lowpass', 1000, 200, .5, t, .14, .35); break;
    case 'kill':
      tone('sine', 90, 28, t, .7, .8); hiss('lowpass', 3000, 90, .7, t, .9, .7);
      tone('sine', 900, 260, t, .22, .3);
      hiss('bandpass', 5200, 700, 1.4, t + .05, 1.1, .28);
      hiss('highpass', 7000, 3500, .7, t + .15, .8, .09);
      [1568, 2093, 2637].forEach((f, k) => tone('triangle', f, f, t + .12 + k * .09, .25, .08)); break;
    case 'thud': tone('sine', 180, 40, t, .22, .6); hiss('lowpass', 1800, 300, .6, t, .12, .4); break;
    case 'round': [523, 659, 784, 1047].forEach((f, k) => tone('square', f, f, t + k * .07, .12, .07)); break;
    case 'named':
      if (packFile('named')) { playBuf('named', .6); break; }
      tone('sine', 392, 392, t, .35, .12); tone('sine', 311.1, 311.1, t + .32, .5, .12); break;
    case 'gem':
      if (packFile('gem')) { playBuf('gem', opts.heavy ? .7 : .55, opts.heavy ? .9 : 1); break; }
      tone('sine', opts.heavy ? 1397 : 1175, opts.heavy ? 1760 : 1568, t, .13, .14);
      tone('triangle', opts.heavy ? 2093 : 1976, opts.heavy ? 2093 : 1976, t + .045, .17, .11); break;
  }
}

let rosterSignature = '';
function renderRoster(list) {
  // 실제 전장과 같은 왼쪽→오른쪽 우선순위로 카드도 배치한다.
  const items = [...list].sort(priority);
  const sig = JSON.stringify(items.map(m => [m.id, m.name, m.hp, isDead(m), m.cardKey, Boolean(m.card), m.rarity]));
  if (sig === rosterSignature) return;
  rosterSignature = sig;
  $('#roster').replaceChildren(...items.map(m => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `roster-card${isNamed(m) ? ' is-named' : ''}${isDead(m) ? ' is-dead' : ''}`;
    b.title = m.name || '';
    const hp = Number.isFinite(m.hp) ? Math.max(0, Math.min(100, m.hp)) : (isDead(m) ? 0 : 100);
    b.style.setProperty('--r', hp / 100);
    b.classList.toggle('is-low', hp <= 30);
    const img = document.createElement('img'); img.alt = ''; if (m.card) img.src = m.card;
    const name = document.createElement('span'); name.className = 'roster-name'; name.textContent = m.name || '몬스터';
    const bar = document.createElement('span'); bar.className = 'roster-hp'; bar.innerHTML = '<i></i>';
    const pct = document.createElement('b'); pct.textContent = isDead(m) ? '' : `${hp}`;
    b.append(img, name, pct, bar);
    b.addEventListener('click', () => {
      if (!isDead(m)) parent.postMessage({ type:'hv-side-scroll:target', id: m.id }, '*');
    });
    return b;
  }));
}

let buffSignature = '';
function renderBuffs(list) {
  const sig = JSON.stringify(list);
  if (sig === buffSignature) return;
  buffSignature = sig;
  $('#buffs').replaceChildren(...list.map(b => {
    const el = document.createElement('div');
    el.className = `buff${String(b.turns).trim() === '1' ? ' fxp-exp' : ''}`; el.title = b.name || '';
    const img = document.createElement('img'); img.src = b.src; img.alt = ''; img.referrerPolicy = 'no-referrer';
    const t = document.createElement('span'); t.textContent = b.turns || '';
    el.append(img, t);
    return el;
  }));
}
// 캐릭터 스타일·캐릭터 선택
let heroOptSig = '';
function renderHeroOptions(options, current) {
  const sig = JSON.stringify([options.map(o => [o.k, o.chars.length]), current.style, current.char]);
  if (sig === heroOptSig) return;
  heroOptSig = sig;
  const st = $('#hero-style'), ch = $('#hero-char');
  st.replaceChildren(...options.map(o => new Option(o.label, o.k, false, o.k === current.style)));
  const pack = options.find(o => o.k === current.style) || options[0];
  ch.replaceChildren(new Option('자동 (JPX 직업)', 'auto'), ...pack.chars.map(c => new Option(c.label, c.id)));
  ch.value = pack.chars.some(c => c.id === current.char) ? current.char : 'auto';
}
$('#hero-style').addEventListener('change', e => parent.postMessage({ type:'hv-side-scroll:setting', key:'heroStyle', value:e.target.value }, '*'));
$('#hero-char').addEventListener('change', e => parent.postMessage({ type:'hv-side-scroll:setting', key:'heroChar', value:e.target.value }, '*'));
// 새로고침: 핸버스 페이지 전체를 다시 불러온다(횡스크롤·JPX 연결 포함 재시작)
$('#refresh-button').addEventListener('click', () => { $('#refresh-button').classList.add('spinning'); parent.postMessage({ type:'hv-side-scroll:refresh' }, '*'); });
// 0.16.44: 세로 화면은 위 버튼 줄이 프로필과 겹치지 않게 ⟳를 ⚙ 설정 안으로 옮긴다
$('#settings-refresh')?.addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:refresh' }, '*'));
// 설정 패널
// HUD 크기: 1280×760 기준으로 작은 화면에서는 줄인다
function isMobileLand() { return innerWidth > innerHeight && innerHeight < 600 && (matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0); }
function fitUi() {
  const tall = innerHeight > innerWidth;
  // 0.16.37: 휴대폰 가로(터치 + 낮은 화면)는 높이 기준 배율로 따로 배치
  if (isMobileLand()) { document.documentElement.style.setProperty('--ui', Math.max(.55, Math.min(1.6, innerHeight / 330, innerWidth / 1150)).toFixed(3)); return; }
  const s = tall ? 1 : Math.max(.5, Math.min(1, innerWidth / 1280, innerHeight / 760));
  document.documentElement.style.setProperty('--ui', s.toFixed(3));
}
addEventListener('resize', fitUi); fitUi();
let settingsDragging = false;
// 프로필 아래 크기 조절(−/+): 설정 패널 슬라이더와 같은 값을 바꾼다
document.querySelectorAll('.opt-step').forEach(box => box.addEventListener('click', e => {
  const d = Number(e.target.dataset?.d); if (!d) return;
  const key = box.dataset.key, input = $(key === 'heroScale' ? '#hero-scale' : '#monster-scale');
  const v = Math.min(Number(input.max), Math.max(Number(input.min), Number(input.value) + d));
  input.value = v; input.dispatchEvent(new Event('input')); settingsDragging = false;
  setText($(key === 'heroScale' ? '#hero-scale-mini' : '#monster-scale-mini'), `${v}%`);
}));
$('#settings-button').addEventListener('click', () => {
  const panel = $('#settings-panel'); panel.hidden = !panel.hidden;
  $('#settings-button').setAttribute('aria-expanded', String(!panel.hidden));
});
for (const [id, key] of [['monster-scale', 'monsterScale'], ['hero-scale', 'heroScale']]) {
  const input = $(`#${id}`);
  input.addEventListener('input', () => {
    settingsDragging = true;
    setText($(`#${id}-text`), `${input.value}%`);
    if (key === 'heroScale') app.style.setProperty('--hero-scale', input.value / 100);
    else { ENEMY_SCALE = input.value / 100; }
    parent.postMessage({ type:'hv-side-scroll:setting', key, value: input.value / 100 }, '*');
  });
  input.addEventListener('change', () => { settingsDragging = false; });
}
$('#settings-reset').addEventListener('click', () => {
  settingsDragging = false;
  bgmLocalUntil = 0;
  setBgmVol(.5);
  syncBgmToggle();
  for (const key of ['monsterScale', 'heroScale']) parent.postMessage({ type:'hv-side-scroll:setting', key, value: 1 }, '*');
  parent.postMessage({ type:'hv-side-scroll:setting', key:'quality', value:'quality' }, '*');
  parent.postMessage({ type:'hv-side-scroll:setting', key:'bgm', value:.5 }, '*');
});

let quickSignature = '';
function renderQuickbar(list) {
  const sig = JSON.stringify(list);
  if (sig === quickSignature) return;
  quickSignature = sig;
  const bar = $('#quickbar');
  bar.replaceChildren(...list.map((q, index) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'quick'; b.title = q.title || `단축 ${index + 1}`;
    const img = document.createElement('img'); img.alt = q.title || ''; img.src = q.src; img.referrerPolicy = 'no-referrer';
    b.append(img);
    b.addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:quick', id:q.id, src:q.src }, '*'));
    return b;
  }));
}

function onEvent(event) {
  if (event.kind === 'player-action') {
    lastAction = event.action;
    heroPose('skill', event.action === 'skill' ? (saintMode ? 200 : 300) : 170);  // 짧게 치고 바로 대기 자세로(타격감)
    if (event.action === 'skill') castSound(event.element);
    if (event.action === 'skill') {
      restart(hero, 'casting', saintMode ? 340 : 560);
      const p = centerOf(heroArt, .5, .95);
      const ce = event.element && event.element !== 'phys' ? event.element : 'arcane';
      castCircle(p.x, p.y, ce);
    }
    else restart(hero, 'attacking', 360);
    attackCount += 1;
    showBanner(event.action === 'skill' ? '스킬' : `${attackCount}차 공격`);
    return;
  }
  if (event.kind === 'item') {
    if (event.item === 'potion' && voiceRaw.potion.length) playVoice('potion', true); else playBuf(event.item === 'scroll' ? 'scroll' : 'potion', .7);
    const p = centerOf(heroArt, .5, .55);
    spawn(`item-fx item-fx--${event.item}`, '', p.x, p.y, 1000);
    setText(logLine, `${event.item === 'scroll' ? '스크롤' : '포션'} 사용 · ${event.name || ''}`);
    return;
  }
  if (event.kind === 'player-hit') {
    // 공격한 몬스터(모르면 맨 앞 몬스터)가 돌진해 부딪히는 순간 피해를 보여 준다
    const attacker = enemies.get(event.attackerId) || aliveEnemies()[0];
    const roundQueue = dmgQueue;
    const land = () => {
      if (roundQueue !== dmgQueue) return;
      damageAt(heroArt, event.amount, event.critical, 'taken'); if (event.critical) shake(8);
      playBuf('monsterHit', .7);
      // 피격 목소리: 세게 맞거나 체력이 적으면 '꺄앗', 아니면 '앗'/'읏'
      const low = heroWounded;
      // 내 목소리 파일이 있으면 재생(합성 목소리는 사람 소리처럼 안 나서 쓰지 않음)
      playVoice(event.critical || low ? 'heavy' : 'light').then(played => { if (!played) hitVoice03(); });
    };
    if (attacker) charge(attacker, land); else { heroHurt(); land(); }
    setText(logLine, `피격 · ${fmt(event.amount)} 피해`);
    return;
  }
  if (event.kind === 'monster-hit') {
    const el = enemies.get(event.id);
    if (!el) return;
    const sprite = el.querySelector('.enemy-sprite');
    const to = targetBox(sprite);
    projectile(to, event.action, () => {
      if (!sprite.isConnected || enemies.get(event.id) !== el) return;
      const pos = targetBox(sprite), now = performance.now();
      const key = event.element || 'phys';
      const duplicate = el._paintKey === key && now - el._paintAt < 65 && (!event.critical || el._paintCrit);
      if (!duplicate) {
        el._paintKey = key; el._paintAt = now; el._paintCrit = event.critical;
        restart(el, 'hit', 400);
        if (key !== 'phys') elementFx(pos.x, pos.y + pos.h * .05, key, event.critical, pos.w);
        else impact(pos.x, pos.y + pos.h * .05, event.action, event.critical, pos.w);
      }
      hitSound(event.element, event.critical, event.action === 'normal');
      damageAt(sprite, event.amount, event.critical, event.action, pos);
      // Keep the exact event in this callback. A target can have several projectiles in flight.
      if (!duplicate) hitFx(event, sprite, pos);
      bumpCombo();
    }, event.element);
    setText(logLine, `${el.querySelector('.nameplate').textContent}에게 ${fmt(event.amount)} 피해${event.critical ? ' (치명타)' : ''}`);
  }
}

// 행동 버튼과 몬스터 클릭은 핸버스의 원래 버튼·몬스터 카드를 누른다
document.querySelectorAll('.act[data-cmd]').forEach(button => button.addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:command', key:button.dataset.cmd }, '*')));
// JPX가 없을 때만 우리 버튼 클릭을 쓴다(있으면 진짜 JPX 글자가 위에 겹쳐 직접 눌린다)
$('#jpx-main').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:jpx-toggle' }, '*'));
let lastJpxRect = '';
function reportJpxRect() {
  const jb = $('#jpx-main');
  if (jb.hidden || actionDock.hidden) return;
  const r = jb.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const rect = {x:r.left,y:r.top,w:r.width,h:r.height};
  const sig = JSON.stringify(rect);
  if (sig === lastJpxRect) return;
  lastJpxRect = sig;
  parent.postMessage({ type:'hv-side-scroll:jpx-rect', ...rect }, '*');
}
window.addEventListener('resize', () => { lastJpxRect = ''; requestAnimationFrame(reportJpxRect); });
$('#jpx-panel').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:jpx-panel' }, '*'));
enemiesEl.addEventListener('click', event => {
  const el = event.target.closest('.enemy');
  const id = [...enemies].find(([, node]) => node === el)?.[0];
  if (id && !el.classList.contains('dead')) parent.postMessage({ type:'hv-side-scroll:target', id }, '*');
});
$('#sound-toggle').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:sound-toggle' }, '*'));
$('#close-button').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll-test:close' }, '*'));
// 결과창 버튼은 핸버스의 원래 '계속' 버튼을 눌러 다음 라운드나 메인으로 넘어간다
// ── 내 목소리 파일: 부모 페이지(핸버스 쪽 저장소)에 보관하고, 받아서 재생한다 ──
const voiceRaw = { light: [], heavy: [], potion: [] }, voiceBuf = { light: [], heavy: [], potion: [] };
let lastVoice = -1;
function setVoices(v) {
  // 0.16.24: 내 소리 파일 기능 삭제. 예전에 넣어 둔 파일은 재생하지 않고 저장소에서도 지운다.
  for (const g of ['light', 'heavy', 'potion']) { voiceRaw[g] = []; voiceBuf[g] = []; }
  if (['light', 'heavy', 'potion'].some(g => v?.[g]?.length)) parent.postMessage({ type: 'hv-side-scroll:voice-save', clear: true }, '*');
}
async function voiceList(g) {
  if (!audio) return [];
  if (voiceBuf[g].length !== voiceRaw[g].length) {
    voiceBuf[g] = (await Promise.all(voiceRaw[g].map(b => audio.decodeAudioData(b.slice(0)).catch(() => null)))).filter(Boolean);
    if (!voiceBuf[g].length) voiceRaw[g] = [];
  }
  return voiceBuf[g];
}
async function playVoice(group, force = false) {
  if (!soundEnabled || !audio || audio.state !== 'running') return true;
  const now = audio.currentTime;
  if (!force && now - lastVoice < .55) return true;   // 연달아 맞아도 목소리는 0.55초에 한 번
  let list = await voiceList(group);
  if (!list.length && group !== 'potion') list = await voiceList(group === 'heavy' ? 'light' : 'heavy');
  if (!list.length) return;
  lastVoice = now;
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = list[Math.floor(Math.random() * list.length)]; g.gain.value = .9;
  src.connect(g); g.connect(master()); src.onended = () => g.disconnect(); src.start();
  return true;
}

// 원래 결과창: 횡스크롤을 잠시 닫고 핸버스 원래 화면(획득 아이템·경험치 등)을 보여 준다. 결과 문구를 눌러도 된다.
const showNative = () => { result.hidden = true; resultDismissedFor = lastCompletion; parent.postMessage({ type:'hv-side-scroll:show-native' }, '*'); };
$('#result-native').addEventListener('click', showNative);
$('#result-text').addEventListener('click', showNative);
$('#result-close').addEventListener('click', () => { result.hidden = true; resultDismissedFor = lastCompletion; parent.postMessage({ type:'hv-side-scroll:continue' }, '*'); });
$('#result').addEventListener('click', e => { if (e.target === result) showNative(); });  // 결과창 바깥(어두운 부분)을 눌러도 원래 결과창
document.addEventListener('keydown', event => { if (!result.hidden && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); $('#result-close').click(); } });
document.addEventListener('keydown', event => { if (event.key === 'Escape') parent.postMessage({ type:'hv-side-scroll-test:close' }, '*'); });
// 0.16.42: 횡스크롤 화면이 키보드를 가져가도 JPX·jpx-plus 같은 핸버스 쪽 단축키(m 등)가 먹도록 키 입력을 핸버스 페이지로 넘긴다
for (const kind of ['keydown', 'keypress', 'keyup']) window.addEventListener(kind, event => {
  if (event.defaultPrevented || event.key === 'Escape' || event.isComposing) return;
  const t = event.target; if (t?.closest?.('#settings-panel, #actions') || (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return;
  parent.postMessage({ type: 'hv-side-scroll:key', kind, key: event.key, code: event.code, keyCode: event.keyCode, which: event.which, charCode: event.charCode, shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey, repeat: event.repeat }, '*');
});

window.addEventListener('message', event => {
  if (event.source !== parent || !event.data || typeof event.data !== 'object') return;
  const { type } = event.data;
  // Some Chromium resizes deliver a bottom-edge click to the iframe element only.
  if (type === 'hv-side-scroll:frame-click') {
    const {x,y}=event.data;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const target=document.elementFromPoint(x,y);
    const control=target?.closest('#actions button, #settings-panel button, #settings-panel summary, #settings-panel label, #settings-button, #quickbar button, #roster .roster-card, #foes .foe, .enemy');
    if (control && !control.disabled) control.click();
    return;
  }
  if (type === 'hv-side-scroll:resource-progress') {
    setText($('#res-status'), event.data.busy);
    return;
  }
  if (type === 'hv-side-scroll:voices') { setVoices(event.data); return; }
  if (type === 'hv-side-scroll:asset' && typeof event.data.key === 'string') {
    const src = String(event.data.src || ''); assets.set(event.data.key, src);
    // 그림을 받자마자 미리 풀어 둔다: 새 라운드에 몬스터가 나올 때 그림 푸는 렉이 없게
    if (src && !predecoded.has(event.data.key)) { const im = new Image(); im.src = src; im.decode?.().catch(() => {}); predecoded.set(event.data.key, im); }
  }
  if (type === 'hv-side-scroll:pack' && typeof event.data.name === 'string') onPack(event.data.name, event.data.data);
  if (type === 'hv-side-scroll:state') applyState(event.data);
  if (type === 'hv-side-scroll:sfx') playSfx(String(event.data.name), event.data);
  if (type === 'hv-side-scroll:jpx-press') { restart($('#jpx-main'), 'pressed', 220); unlockAudio(); }
  if (type === 'hv-side-scroll:gesture') unlockAudio();
  if (type === 'hv-side-scroll:events' && Array.isArray(event.data.events)) event.data.events.forEach(onEvent);
});
parent.postMessage({ type:'hv-side-scroll:ready' }, '*');

// ── 미니맵(메이플풍): 오른쪽 위, 검은 바닥 위에 나는 노란 큰 점, 적은 붉은 큰 점 ──
const mmField = $('#mm-field');
const mmDots = new Map();
function mmDot(key, cls) {
  let d = mmDots.get(key);
  if (!d) { d = document.createElement('i'); d.className = `mm-dot ${cls}`; mmField.append(d); mmDots.set(key, d); }
  return d;
}
function updateMinimap() {
  const sb = stage.getBoundingClientRect();
  if (!sb.width) return;
  const place = (d, rect) => { const x = (rect.left + rect.width / 2 - sb.left) / sb.width; d.style.left = `${(Math.max(.02, Math.min(.98, x)) * 100).toFixed(1)}%`; };
  place(mmDot('hero', 'mm-dot--me'), heroArt.getBoundingClientRect());
  const alive = new Set(['hero']);
  for (const [id, el] of enemies) {
    if (el.classList.contains('dead') || el.classList.contains('dying')) continue;
    const sprite = el.querySelector('.enemy-sprite') || el;
    const d = mmDot(id, 'mm-dot--foe'); d.classList.toggle('mm-dot--named', el.classList.contains('enemy--named'));
    place(d, sprite.getBoundingClientRect()); alive.add(id);
  }
  for (const [key, d] of mmDots) if (!alive.has(key)) { d.remove(); mmDots.delete(key); }
}
setInterval(updateMinimap, 200);
// 퀵슬롯 줄을 항상 왼쪽 위 상태창(버프칸 포함) 바로 아래에 둔다 — 버프칸과 겹치지 않게(0.15.30)
(function keepQuickBelowStatus(){
  const tl = document.querySelector('.hud-tl'), bl = document.querySelector('.hud-bl');
  if (!tl || !bl) return;
  let last = '';
  const place = () => {
    const ui = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1;
    const top = Math.ceil(tl.getBoundingClientRect().bottom / ui + 8) + 'px';
    if (top !== last) { last = top; bl.style.setProperty('top', top, 'important'); bl.style.setProperty('bottom', 'auto', 'important'); }
  };
  new ResizeObserver(place).observe(tl);
  setInterval(place, 300); place();
})();

// ── 그래픽 성능/품질: 기본은 품질, 성능은 가벼움 ──
// 연출 강화 모듈(fxplus.js, 카드배틀과 같은 파일). 무대(stage) 좌표로 그린다. 배경 굴절·패닝은 HUD까지 흔들려서 횡스크롤에서는 끈다
FXP.init({ root: stage, local: el => { const b = el.getBoundingClientRect(), h = stage.getBoundingClientRect(); return { x: b.left - h.left + b.width / 2, y: b.top - h.top + b.height / 2, w: b.width, h: b.height }; },
  stage: null, ambientHost: stage.querySelector('.backdrop') || stage, decalAfter: stage.querySelector('.floor'), zoomEls: () => [enemiesEl, hero] });
let qualityMode = '';
function applyQuality(q) {
  const mode = q === 'performance' ? 'performance' : 'quality';
  if (mode === qualityMode) return;
  qualityMode = mode;
  app.classList.toggle('perf', mode === 'performance');
  // 연출 강화(fxplus) 강도: 성능 모드 = 낮음, 품질 모드 = 휴대폰 보통 · PC 높음
  FXP.setLevel(mode === 'performance' ? 0 : matchMedia('(pointer: coarse)').matches ? 1 : 2);
  document.querySelectorAll('#quality-seg button').forEach(b => b.classList.toggle('on', b.dataset.q === mode));
}
applyQuality('quality');
document.querySelectorAll('#quality-seg button').forEach(b => b.addEventListener('click', () => {
  applyQuality(b.dataset.q);
  parent.postMessage({ type:'hv-side-scroll:setting', key:'quality', value:b.dataset.q }, '*');
}));

// ══════════ 0.15.38 타격감: 기술별 모션·효과 ══════════
// 원칙: 효과마다 색은 한 가지. 행동 간격이 0.3초보다 짧으면(AUTO 연타) 멈칫·돌진·확대는 생략해 화면이 밀리지 않게 한다.
// 성능 모드에서는 입자(불씨·얼음 조각·잔상·바람 줄)를 빼고 움직임만 남긴다.
let fxLastAction = 0, fxFast = false, fxLastShake = 0, fxLastStop = 0, fxLastElec = null;
function* combatActors() {
  yield heroArt;
  for (const el of enemies.values()) yield el.querySelector('.enemy-sprite');
}
function targetBox(sprite) {
  const box = FXP.hitBox(sprite, combatActors());
  return { ...box, feet: box.y + box.h * .47 };
}
const fxPerf = () => app.classList.contains('perf');
const fxRaw = { onEvent, shake };

// 화면 흔들림은 0.18초 안에 한 번만(광역 마법이 여러 번 흔들던 것 정리)
shake = function (strength = 6) {
  const now = performance.now();
  if (now - fxLastShake < 280) return;
  fxLastShake = now; fxRaw.shake(strength);
};
// 맞는 순간 멈칫: 맞은 몬스터의 움직임을 잠깐 멈춘다
function hitStop(el, ms) {
  if (fxFast || !el) return;
  const now = performance.now();
  if (now - fxLastStop < 120) return;
  fxLastStop = now;
  const list = el.getAnimations({ subtree: true }).filter(a => a.playState === 'running');
  list.forEach(a => a.pause());
  setTimeout(() => { if (el.isConnected) list.forEach(a => { if (a.playState === 'paused') { try { a.play(); } catch {} } }); }, ms);
}
function knock(sprite, x, y = 0, ms = 180) {
  sprite.animate([{ translate: '0 0' }, { translate: `${x}px ${y}px`, offset: .35 }, { translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(.2,.8,.3,1)', composite: 'add' });
}
function fxBits(cls, x, y, n, life, setup) {
  if (fxPerf() || !FXP.detail('bits', { x, y })) return;
  const root = spawn(`fxb ${cls}`, '', x, y, life);
  let html = '';
  for (let i = 0; i < n; i++) html += `<i style="${setup(i)}"></i>`;
  root.innerHTML = html;
}
function zoomPunch() {
  if (fxFast || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const now = performance.now(); if (now - (zoomPunch.last ?? -Infinity) < 280) return; zoomPunch.last = now;
  stage.animate([{ scale: '1' }, { scale: '1.012', offset: .35 }, { scale: '1' }], { duration: 160, easing: 'ease-out' });
}

function hitFx(ev, sprite, pos) {
  const el = sprite.closest('.enemy');
  const b = { width: pos.w, height: pos.h };
  const cx = pos.x, cy = pos.y + pos.h * .05, feet = pos.feet;
  const elem = ev.element && ev.element !== 'phys' ? ev.element : '';
  el._elem = elem || 'phys';
  FXP.hit({ el: sprite.querySelector('.enemy-art') || sprite, at: { x: cx, y: cy, w: b.width, h: b.height, floor: feet }, elem: elem || 'phys', crit: ev.critical, amount: ev.amount });
  if (!elem) {
    // 물리: 멈칫 + 뒤로 밀림. 치명타는 더 길게 멈추고 화면이 살짝 확대, 금색 한 줄
    hitStop(el, ev.critical ? 80 : ev.action === 'skill' ? 60 : 50);
    knock(sprite, ev.critical ? 12 : 7);
    if (ev.critical) { zoomPunch(); const l = spawn('crit-line', '', cx, cy, 260); l.style.setProperty('--w', `${Math.max(140, b.width * 1.4)}px`); }
    return;
  }
  if (ev.critical) zoomPunch();
  if (elem === 'fire') {
    knock(sprite, 5);
    fxBits('fxb--ember', cx, feet, 16, 700, () => `--x:${Math.round((Math.random() - .5) * b.width * .8)}px;--h:${Math.round(60 + Math.random() * 90)}px;animation-delay:${Math.round(Math.random() * 120)}ms`);
    restart(el, 'fx-burn', 420);
  } else if (elem === 'cold') {
    // 얼어붙음: 0.3초 멈춤 + 푸른빛, 풀릴 때 얼음 조각
    const list = el.getAnimations({ subtree: true }).filter(a => a.playState === 'running');
    list.forEach(a => a.pause());
    restart(el, 'fx-frozen', 320);
    setTimeout(() => {
      if (!el.isConnected) return;
      list.forEach(a => { if (a.playState === 'paused') { try { a.play(); } catch {} } });
      fxBits('fxb--shard', cx, cy, 7, 520, i => `--a:${Math.round(i / 7 * 360 + Math.random() * 30)}deg;--d:${Math.round(30 + Math.random() * 40)}px`);
    }, 300);
  } else if (elem === 'elec') {
    // 하늘에서 곧게 내리꽂는 번개 한 줄. 광역이면 바로 앞 대상에서 이어지는 연쇄선
    const now = performance.now();
    const svgNS = 'http://www.w3.org/2000/svg';
    const box = spawn('fx-sky-bolt', '', 0, 0, 260);
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', stage.clientWidth); svg.setAttribute('height', stage.clientHeight);
    const line = (x0, y0, x1, y1, n) => { let p = `${x0},${y0}`; for (let k = 1; k < n; k++) { const t = k / n; p += ` ${x0 + (x1 - x0) * t + (Math.random() - .5) * 16},${y0 + (y1 - y0) * t + (Math.random() - .5) * 10}`; } return p + ` ${x1},${y1}`; };
    const add = pts => { const pl = document.createElementNS(svgNS, 'polyline'); pl.setAttribute('points', pts); svg.append(pl); };
    add(line(cx + (Math.random() - .5) * 30, 0, cx, cy, 10));
    if (fxLastElec && now - fxLastElec.t < 200) add(line(fxLastElec.x, fxLastElec.y, cx, cy, 6));
    fxLastElec = { t: now, x: cx, y: cy };
    box.append(svg);
    knock(sprite, 4);
  } else if (elem === 'wind') {
    // 띄웠다 떨어뜨림 + 바람 줄
    sprite.animate([{ translate: '0 0' }, { translate: '6px -20px', offset: .4 }, { translate: '0 0' }], { duration: 300, easing: 'cubic-bezier(.3,.9,.4,1)', composite: 'add' });
    fxBits('fxb--gust', cx, cy, 3, 420, i => `--y:${(i - 1) * 22}px;animation-delay:${i * 40}ms`);
  } else if (elem === 'dark') {
    // 안쪽으로 빨려 들었다 되돌아옴 + 검은 고리
    sprite.animate([{ scale: '1' }, { scale: '.95', offset: .4 }, { scale: '1' }], { duration: 200, easing: 'ease-in-out' });
    // The shared hit ring supplies the dark pulse without another DOM overlay.
  } else if (elem === 'holy') {
    knock(sprite, 0, 4, 160);
  }
}
function takenFx() {
  if (!fxFast) hero.animate([{ translate: '0 0' }, { translate: '-10px 0', offset: .3 }, { translate: '0 0' }], { duration: 260, easing: 'ease-out', composite: 'add' });
}
function lunge() {
  if (fxFast) return;
  hero.animate([{ translate: '0 0' }, { translate: '40px 0', offset: .35 }, { translate: '0 0' }], { duration: 250, easing: 'cubic-bezier(.2,.8,.3,1)', composite: 'add' });
  if (fxPerf()) return;
  const src = heroArt.currentSrc || heroArt.src;
  if (!src) return;
  const r = heroArt.getBoundingClientRect(), h = stage.getBoundingClientRect();
  [0, 1].forEach(k => setTimeout(() => {
    const g = document.createElement('img');
    g.className = 'fx-ghost'; g.src = src; g.alt = '';
    Object.assign(g.style, { left: `${r.left - h.left + 14 + k * 14}px`, top: `${r.top - h.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    stage.append(g); setTimeout(() => g.remove(), 260);
  }, 30 + k * 40));
}

onEvent = function (event) {
  if (event.kind === 'player-action') {
    const now = performance.now();
    fxFast = now - fxLastAction < 300;
    fxLastAction = now;
    if (event.action === 'skill' && (!event.element || event.element === 'phys')) lunge();
  }
  fxRaw.onEvent(event);
};
// 방어·집중·스피릿: 몸 주위로 짧게 고리 한 번
document.querySelectorAll('.act[data-cmd="defend"],.act[data-cmd="focus"],.act[data-cmd="spirit"]').forEach(b => b.addEventListener('click', () => {
  const p = centerOf(heroArt, .5, .6);
  spawn(`fx-self-ring fx-self-ring--${b.dataset.cmd}`, '', p.x, p.y, 420).style.setProperty('--s', `${Math.max(120, heroArt.getBoundingClientRect().width * .7)}px`);
}));

// 설정: 효과음 묶음 고르기(v1 기본 합성 / v2 Gemini …)
(function soundPackSelect() {
  const sel = $('#sound-pack');
  if (!sel) return;
  for (const [id, p] of Object.entries(SOUND_PACKS)) { const o = document.createElement('option'); o.value = id; o.textContent = p.label || id; sel.append(o); }
  sel.value = soundPack;
  sel.addEventListener('change', () => {
    setSoundPack(sel.value); unlockAudio();
    parent.postMessage({ type:'hv-side-scroll:setting', key:'soundPack', value:sel.value }, '*');
    setTimeout(() => playBuf('hit', .7), 150);   // 바꾼 소리를 바로 들려준다
  });
})();

// ── 설정: 리소스 관리(메인·부클래스만 남기기 / 초기화). 실수 방지를 위해 버튼은 두 번 눌러야 실행 ──
// Keep the settings panel accessible even when the battle canvas is scaled down.
const settingsHeader = $('#settings-panel h3');
settingsHeader.id = 'settings-heading';
$('#settings-panel').setAttribute('aria-labelledby', settingsHeader.id);
const hideSettings = document.createElement('button');
hideSettings.type = 'button';
hideSettings.textContent = '×';
hideSettings.setAttribute('aria-label', $('#close-button')?.getAttribute('aria-label') || $('#settings-close')?.textContent || '×');
hideSettings.addEventListener('click', () => {
  $('#settings-panel').hidden = true;
  $('#settings-button').setAttribute('aria-expanded', 'false');
  $('#settings-button').focus({preventScroll:true});
});
settingsHeader.append(hideSettings);
const resourceHeading = $('#res-box summary');
resourceHeading.id = 'resource-heading';
$('#res-list').setAttribute('aria-labelledby', resourceHeading.id);
resourceHeading.parentElement.addEventListener('toggle', () => {
  if (resourceHeading.parentElement.open) resourceHeading.scrollIntoView({block:'start'});
});
const resText = __HVS_RESOURCE_TEXT__;
// Keep the original button nodes and handlers. The dock uses viewport coordinates
// so the native JPX control can cover the same rectangle on every screen.
const actionDock = $('#actions');
const commandList = document.createElement('div');
commandList.id = 'command-list';
const commandToggle = document.createElement('button');
commandToggle.id = 'command-toggle';
commandToggle.type = 'button';
commandToggle.textContent = resText.actions;
commandToggle.setAttribute('aria-controls', commandList.id);
const modeButton = $('#jpx-main'), panelButton = $('#jpx-panel');
const buttons = [...actionDock.querySelectorAll('[data-cmd]')];
for (const key of ['attack','skill','items','defend','focus','spirit']) {
  const button = buttons.find(b => b.dataset.cmd === key);
  if (button) commandList.append(button);
}
actionDock.className = 'battle-controls';
modeButton.className = 'mode-switch';
modeButton.querySelector('i')?.remove();
panelButton.className = 'panel-switch';
const mark = document.createElement('span');
mark.className = 'mode-mark';
mark.textContent = 'JPX';
modeButton.prepend(mark);
actionDock.append(commandList, modeButton, commandToggle, panelButton);
document.body.append(actionDock);
function showCommands(open) {
  commandList.hidden = !open;
  commandToggle.setAttribute('aria-expanded', String(open));
}
let previousJpx;
function updateActions(jpx, panel) {
  if (previousJpx !== !!jpx) {
    previousJpx = !!jpx;
    showCommands(!jpx);
    lastJpxRect = '';
  }
  actionDock.classList.toggle('with-panel', !!panel);
  modeButton.setAttribute('aria-pressed', String(jpx?.mode === 'AUTO'));
  panelButton.setAttribute('aria-expanded', String(panel?.view === 'full'));
}
commandToggle.addEventListener('click', () => showCommands(commandList.hidden));
commandList.addEventListener('click', e => {
  if (previousJpx && e.target.closest('button[data-cmd]')) showCommands(false);
});
document.addEventListener('pointerdown', e => {
  if (previousJpx && !actionDock.contains(e.target)) showCommands(false);
});
panelButton.addEventListener('click', () => showCommands(false));
actionDock.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !commandList.hidden) {
    e.stopPropagation();
    showCommands(false);
    commandToggle.focus();
  }
});
// An invisible native click target must not cover the settings or result dialog.
const covers = [$('#settings-panel'), $('#result'), $('#deco')].filter(Boolean);
let dockCovered;
function updateDockCover() {
  const covered = covers.some(p => !p.hidden);
  if (covered === dockCovered) return;
  dockCovered = covered;
  actionDock.hidden = covered;
  parent.postMessage({type:'hv-side-scroll:jpx-covered', covered}, '*');
  if (!covered) { lastJpxRect = ''; requestAnimationFrame(reportJpxRect); }
}
const coverObserver = new MutationObserver(updateDockCover);
for (const p of covers) coverObserver.observe(p, {attributes:true,attributeFilter:['hidden']});
updateDockCover();

const restoreFiles = document.createElement('button');
restoreFiles.id = 'res-resume';
restoreFiles.type = 'button';
restoreFiles.hidden = true;
restoreFiles.addEventListener('click', () => parent.postMessage({type:'hv-side-scroll:res-resume'}, '*'));
document.body.append(restoreFiles);
$('#res-clear').addEventListener('click', e => resArm(e.currentTarget, resText.clear, () =>
  parent.postMessage({type:'hv-side-scroll:res-clear'}, '*')));
let resSig = '', resArmed = '', resArmTimer;
function renderRes(r) {
  const sig = JSON.stringify(r);
  if (sig === resSig) return;
  resSig = sig;
  const main = $('#res-main'), sub = $('#res-sub');
  if (main && !main.options.length) {
    for (const j of r.jobs) { main.append(new Option(j.label, j.id)); }
    sub.append(new Option('없음', ''));
    for (const j of r.jobs) { sub.append(new Option(j.label, j.id)); }
    main.value = r.main || r.jobs[0].id; sub.value = r.sub || '';
  }
  const choice = JSON.stringify([r.main, r.sub]);
  if (main.dataset.choice !== choice) {
    main.dataset.choice = choice;
    main.value = r.main || r.jobs[0].id;
    sub.value = r.sub || '';
  }
  renderResChecks(r);
  const extraN = (r.extra || []).length;
  const kept = r.main ? `지금: ${r.jobs.find(j => j.id === r.main)?.label || r.main}${r.sub ? ' + ' + (r.jobs.find(j => j.id === r.sub)?.label || r.sub) : ''}${extraN ? ` + 추가 ${extraN}` : ''}만 남김` : '지금: 전체 직업 사용';
  const summary = `${resText.saved} ${r.count}/${r.total} (${r.mb} MB)`;
  setText($('#res-status'), r.busy || [r.notice, kept, summary].filter(Boolean).join(' · '));
  for (const btn of document.querySelectorAll('#res-box button')) {
    btn.disabled = !!r.busy || (!!r.paused && btn.id === 'res-keep');
  }
  restoreFiles.hidden = !!r.busy || !(r.paused || r.notice);
  restoreFiles.textContent = `${r.notice} · ${resText.resume}`;
  $('#res-box')?.classList.toggle('is-busy', !!r.busy);
}

// 추가 직업·맵·효과음 체크 목록: 묶음 목록(r.packs)이 늘면 항목도 저절로 늘어난다
function checkRow(box, id, label, on, note = '') {
  let l = box.querySelector(`label[data-id="${CSS.escape(id)}"]`);
  if (!l) {
    l = document.createElement('label'); l.dataset.id = id;
    const c = document.createElement('input'); c.type = 'checkbox'; c.value = id;
    c.addEventListener('change', () => l.classList.toggle('is-off', !c.checked));
    l.append(c, document.createTextNode(' ' + label)); if (note) { const e = document.createElement('em'); e.textContent = note; l.append(e); }
    box.append(l);
    c.checked = on; l.classList.toggle('is-off', !on);
  }
  return l;
}
let resChecksSig = '';
function renderResChecks(r) {
  const sig = JSON.stringify([r.extra, (r.packs || []).map(p => [p.name, p.keep]), r.main, r.sub]);
  if (sig === resChecksSig) return; resChecksSig = sig;
  const ex = $('#res-extra'), mp = $('#res-maps'), sf = $('#res-sfx'); if (!ex) return;
  ex.replaceChildren(); mp.replaceChildren(); sf.replaceChildren();
  for (const j of r.jobs) checkRow(ex, j.id, j.label, (r.extra || []).includes(j.id));
  for (const p of r.packs || []) checkRow(p.cat === 'map' ? mp : sf, p.name, p.label, p.keep, ` ${p.kb >= 1024 ? (p.kb / 1024).toFixed(1) + 'MB' : p.kb + 'KB'}`);
}
const checked = sel => [...document.querySelectorAll(`${sel} input:checked`)].map(c => c.value);
const unchecked = sel => [...document.querySelectorAll(`${sel} input:not(:checked)`)].map(c => c.value);
function resArm(btn, label, run) {
  if (resArmed === btn.id) { clearTimeout(resArmTimer); resArmed = ''; btn.textContent = label; run(); return; }
  if (resArmed) {
    const previous = document.getElementById(resArmed);
    previous.textContent = previous.dataset.label;
  }
  btn.dataset.label = label;
  resArmed = btn.id; btn.textContent = '한 번 더 누르면 실행';
  clearTimeout(resArmTimer); resArmTimer = setTimeout(() => { resArmed = ''; btn.textContent = label; }, 3000);
}
$('#res-keep')?.addEventListener('click', e => resArm(e.currentTarget, '선택한 것만 남기기', () =>
  parent.postMessage({ type:'hv-side-scroll:res-keep', main:$('#res-main').value, sub:$('#res-sub').value, extra:checked('#res-extra'), skip:[...unchecked('#res-maps'), ...unchecked('#res-sfx')] }, '*')));
$('#res-reset')?.addEventListener('click', e => resArm(e.currentTarget, '초기화(전부 다시 받기)', () =>
  parent.postMessage({ type:'hv-side-scroll:res-reset' }, '*')));

// ── 드랍 카드(0.16.2): 아이템·경험치·크레딧을 얻으면 카드가 빙글 돌며 나타나 잠시 머물다 사라진다 ──
const dropQueue = []; let dropShown = 0, dropPump = 0;
const dropSlots = new Set();
function dropIcon(d) {
  if (d.gain === 'credit' || /credit/i.test(d.item)) return '💰';
  if (d.gain === 'exp' || /\bexp\b/i.test(d.item)) return '✦';
  if (/draught|potion|elixir/i.test(d.item)) return '⚗';
  if (/scroll|infusion/i.test(d.item)) return '📜';
  if (/crystal|shard|token|catalyst/i.test(d.item)) return '💎';
  if (/food|ration|candy|cake/i.test(d.item)) return '🍖';
  return '⚔';
}
function showDrop(d) {
  let slot = 0; while (dropSlots.has(slot)) slot++;
  dropSlots.add(slot); dropShown++;
  // 0.16.10: 버프창 바로 아래에 왼쪽 정렬로 쌓인다(버프가 없으면 왼쪽 위 HUD 아래).
  const h = stage.getBoundingClientRect();
  // 버프창(+그 밑 퀵바)까지 포함한 왼쪽 위 덩어리의 맨 아래를 기준으로 삼는다.
  let left = Infinity, bottom = 0;
  for (const el of [document.querySelector('.hud-tl'), document.getElementById('buffs'), document.getElementById('quickbar')]) {
    if (!el || !el.offsetParent) continue;
    const a = el.getBoundingClientRect(); if (!a.height) continue;
    left = Math.min(left, a.left); bottom = Math.max(bottom, a.bottom);
  }
  if (!bottom) { const a = heroArt.getBoundingClientRect(); left = a.left + a.width * .78; bottom = a.top + a.height * .2; }
  const x = left - h.left, y = bottom - h.top + 24 + slot * 40;
  const card = spawn('drop-card', '', x, y, 2000);
  card.innerHTML = `<i>${dropIcon(d)}</i><span></span>`;
  card.querySelector('span').textContent = d.item;
  if (d.color) card.style.setProperty('--rc', d.color);
  playSfx('gem', { heavy: d.gain !== 'exp' && d.gain !== 'credit' });
  setTimeout(() => { dropSlots.delete(slot); dropShown--; scheduleDrops(); }, 2000);
}
function pumpDrops() {
  dropPump = 0;
  if (dropQueue.length && dropShown < 5) showDrop(dropQueue.shift());
  scheduleDrops();
}
function scheduleDrops() {
  if (!dropPump && dropQueue.length && dropShown < 5) dropPump = setTimeout(pumpDrops, 140);
}
const fxOnEvent2 = onEvent;
onEvent = function (event) {
  if (event.kind === 'drop') {
    // Visual notifications are bounded; the original battle log retains every reward.
    if (dropQueue.length >= 40) dropQueue.shift();
    dropQueue.push(event); scheduleDrops(); return;
  }
  fxOnEvent2(event);
};

// ── 네임드 등장(0.16.3): 초상화를 크게 보여 준 뒤 위쪽 썸네일 칸으로 날아가 들어간다 + 부드러운 경고음 ──
const namedSeen = new Set();
const namedTimers = new Set();
function namedLater(fn, ms) {
  const timer = setTimeout(() => { namedTimers.delete(timer); fn(); }, ms);
  namedTimers.add(timer); return timer;
}
function clearNamedIntros() {
  for (const timer of namedTimers) clearTimeout(timer);
  namedTimers.clear();
  for (const el of stage.querySelectorAll('.named-intro')) {
    for (const a of el.getAnimations({ subtree: true })) { a.onfinish = null; a.cancel(); }
    el.remove();
  }
}
let namedRound = -1;
// 네임드 강함 순위(높을수록 강함). 핸버스 네임드 등급을 기준으로 잡은 추정치이며, 모르는 이름은 등급(엘리트>레어)으로만 판단한다.
const NAMED_POWER = [
  [/invisible pink unicorn|flying spaghetti/i, 100], [/real life/i, 95], [/yggdrasil/i, 90], [/urd|verdandi|skuld/i, 85],
  [/drogon/i, 80], [/rhaegal|viserion/i, 78],
  [/achievement grind|bottomless dungeon|new game plus|hardcore mode|time trial|recycled boss rush/i, 70],
  [/konata|mikuru|ryoko|yuki/i, 60], [/twilight|rainbow dash|pinkie|rarity|applejack|fluttershy/i, 50], [/spike|gummy|angel bunny/i, 40],
  [/manbearpig|dalek/i, 30], [/mithra|white bunneh/i, 25],
];
function namedPower(m) {
  const name = String(m.name || '');
  const hit = NAMED_POWER.find(([re]) => re.test(name));
  return (hit ? hit[1] : (m.rarity === 'elite' ? 55 : 20)) + (m.rarity === 'elite' ? 1 : 0);
}
function namedIntro(m) {
  const card = [...document.querySelectorAll('#roster .roster-card')].find(b => b.title === (m.name || ''));
  const src = m.card || card?.querySelector('img')?.src;
  const h = stage.getBoundingClientRect();
  const box = document.createElement('div');
  box.className = 'named-intro';
  box.innerHTML = '<div class="ni-band"><b class="ni-l">네임드</b><b class="ni-r">등장</b></div><div class="ni-portrait"><img alt=""></div><div class="ni-name"></div>';
  if (src) box.querySelector('img').src = src;
  box.querySelector('.ni-name').textContent = m.name || '';
  // 0.16.17: 위쪽 몬스터 썸네일 카드 줄 바로 밑에 붙여서 나온다
  const rr = document.querySelector('#roster')?.getBoundingClientRect();
  if (rr && rr.height) box.style.setProperty('--ni-top', `${Math.round(rr.bottom - h.top + 8)}px`);
  stage.append(box);
  playSfx('named');
  const pic = box.querySelector('.ni-portrait');
  namedLater(() => {
    const target = (card || document.querySelector('#roster'))?.getBoundingClientRect();
    const from = pic.getBoundingClientRect();
    box.classList.add('ni-leave');
    if (target && from.width) {
      const dx = (target.left + target.width / 2) - (from.left + from.width / 2), dy = (target.top + target.height / 2) - (from.top + from.height / 2);
      const sc = Math.max(.15, Math.min(target.width / from.width, target.height / from.height));
      pic.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(${sc})`, opacity: .9 }], { duration: 300, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' })
        .onfinish = () => { box.remove(); if (card) restart(card, 'ni-arrive', 600); };
    } else namedLater(() => box.remove(), 300);
  }, 700);
}
const rosterRender0 = renderRoster;
renderRoster = function (list) {
  rosterRender0(list);
  if (lastRound !== namedRound) { namedRound = lastRound; namedSeen.clear(); }
  // 0.16.18: 여러 네임드가 한꺼번에 나오면 강한 순서로 컷인을 보여 준다
  const fresh = list.filter(m => isNamed(m) && !isDead(m) && !namedSeen.has(m.id + '|' + m.name)).sort((x, y) => namedPower(y) - namedPower(x));
  fresh.forEach(m => namedSeen.add(m.id + '|' + m.name));
  fresh.slice(0, 2).forEach((m, i) => namedLater(() => namedIntro(m), 250 + i * 1000));
};

// ── 크레딧 금화: 크레딧을 얻으면 금화가 캐릭터 앞 땅바닥에 떨어져 튕긴다 ──
function coinShower(amount) {
  const r = heroArt.getBoundingClientRect(), h = stage.getBoundingClientRect();
  const gx = r.left - h.left + r.width * .75, ground = r.bottom - h.top - r.height * .02;
  const n = Math.max(5, Math.min(14, Math.round(Math.log10(Math.max(10, amount)) * 3)));
  for (let i = 0; i < n; i++) {
    const c = spawn('gold-coin', '', gx + (Math.random() - .5) * 40, ground - r.height * .55, 1500);
    const dx = (Math.random() - .3) * 140, peak = 40 + Math.random() * 50, land = r.height * .55 - Math.random() * 10;
    c.animate([
      { transform: 'translate(-50%,-50%) translate(0,0) rotateY(0)' },
      { transform: `translate(-50%,-50%) translate(${dx * .45}px,${-peak}px) rotateY(540deg)`, offset: .35 },
      { transform: `translate(-50%,-50%) translate(${dx * .9}px,${land}px) rotateY(1080deg)`, offset: .72 },
      { transform: `translate(-50%,-50%) translate(${dx}px,${land - 10}px) rotateY(1260deg)`, offset: .84 },
      { transform: `translate(-50%,-50%) translate(${dx}px,${land}px) rotateY(1440deg)` },
    ], { duration: 700 + Math.random() * 150, delay: i * 45, easing: 'cubic-bezier(.3,.1,.5,1)', fill: 'both' });
    if (i % 3 === 0) setTimeout(() => playSfx('gem', { heavy: false }), 520 + i * 45);
  }
}
const dropOnEvent0 = onEvent;
onEvent = function (event) {
  if (event.kind === 'drop' && (event.gain === 'credit' || /credits?\b/i.test(event.item || ''))) coinShower(Number(String(event.item).replace(/[^\d.]/g, '')) || 100);
  dropOnEvent0(event);
};

// 결과창은 캐릭터 왼쪽에(0.16.4): 캐릭터와 몬스터를 가리지 않게 좁은 카드로 붙인다
function placeResult() {
  const card = result.querySelector('.result-card');
  requestAnimationFrame(() => {
    const r = heroArt.getBoundingClientRect(), h = stage.getBoundingClientRect(), w = card.offsetWidth;
    const heroLeft = r.width ? r.left - h.left + r.width * .18 : h.width * .3;
    card.style.left = `${Math.max(10, heroLeft - w - 8)}px`;
    card.style.top = `${Math.max(70, Math.min(h.height - card.offsetHeight - 20, (r.top - h.top) + r.height * .2))}px`;
  });
}

var saintMode = false;
const saintOnEvent0 = onEvent;
onEvent = function (event) {
  if (event.kind === 'player-action' && saintMode) {
    saintSkill03();   // 0.16.21: 일반 공격도 스킬음으로 통일
  }
  saintOnEvent0(event);
};

// ── 0.16.20: 합성 피격 음성 · 성녀 스킬음(코드로 만들어 가볍다) ──
var hitVoiceOn = true, heroStyleNow = '';
let lastHitVoice = 0;
$('#hit-voice')?.addEventListener('change', e => parent.postMessage({ type:'hv-side-scroll:setting', key:'hitVoice', value:e.target.checked }, '*'));
// [피격 03] 높고 짧은 미소녀풍 탄식(약 0.35초). 모브·서브컬처 캐릭터만, 설정에서 끌 수 있다.
function hitVoice03() {
  if (!hitVoiceOn || !soundEnabled || !audio || audio.state !== 'running') return;
  if (!/^(mob|subculture)/.test(heroStyleNow)) return;
  const now = audio.currentTime;
  if (now - lastHitVoice < .55) return;
  lastHitVoice = now;
  const duration = .35, pv = .97 + Math.random() * .06;
  const osc = audio.createOscillator(); osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(420 * pv, now);
  osc.frequency.exponentialRampToValueAtTime(540 * pv, now + .07);
  osc.frequency.exponentialRampToValueAtTime(360 * pv, now + duration);
  const formant = audio.createBiquadFilter(); formant.type = 'bandpass'; formant.frequency.setValueAtTime(1350, now); formant.Q.value = 3.2;
  // 0.16.24: 타격음에 묻히지 않게 약 3배 크게 + 2.6kHz 둘째 포먼트로 또렷하게, 타격음 직후(40ms)에 나오게
  const at = now + .04;
  formant.Q.value = 2.4;
  const formant2 = audio.createBiquadFilter(); formant2.type = 'bandpass'; formant2.frequency.setValueAtTime(2600, now); formant2.Q.value = 3;
  const f2g = audio.createGain(); f2g.gain.value = .45; osc.connect(formant2).connect(f2g);
  const vg = audio.createGain(); vg.gain.setValueAtTime(.0001, now); vg.gain.setValueAtTime(.0001, at); vg.gain.linearRampToValueAtTime(.7, at + .03); vg.gain.exponentialRampToValueAtTime(.0001, at + duration);
  f2g.connect(vg);
  const noise = audio.createBufferSource(); noise.buffer = noise_(duration);
  const bf = audio.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.setValueAtTime(2200, now); bf.Q.value = 1.5;
  const bg = audio.createGain(); bg.gain.setValueAtTime(.0001, now); bg.gain.setValueAtTime(.0001, at); bg.gain.linearRampToValueAtTime(.26, at + .04); bg.gain.exponentialRampToValueAtTime(.0001, at + duration);
  osc.connect(formant).connect(vg).connect(master()); noise.connect(bf).connect(bg).connect(master());
  osc.start(now); osc.stop(at + duration); noise.start(now); noise.stop(at + duration);
}
let noiseCache = null;
function noise_(dur) {
  const n = Math.ceil(audio.sampleRate * Math.max(dur, .5));
  if (noiseCache && noiseCache.length >= n && noiseCache.sampleRate === audio.sampleRate) return noiseCache;
  noiseCache = audio.createBuffer(1, n, audio.sampleRate); const d = noiseCache.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return noiseCache;
}
// [성녀 스킬] '천사의 축복' Cmaj9 오픈 보이싱. 패턴 B(0.16.24): 2.4초 안에 연달아 쓰면 1-2-3-4-5-4-3-2-1 왕복.
// 145Hz 하이패스·520Hz 흉성 부스트·2단 로우패스·3kHz 노치·리미터, 성당 에코, 동시 4보이스 제한.
const SAINT_NOTES = [261.63, 392.00, 587.33, 659.25, 523.25], SAINT_VOL = [1.0, .90, .78, .72, .68], SAINT_PAN = [0, -.22, .22, -.35, 0];
let saintStep = 0, saintDir = 1, saintReset = 0, saintChain = null, saintVoices = [];
function saintChainFor(ctx) {
  if (saintChain && saintChain.ctx === ctx) return saintChain;
  const now = ctx.currentTime, bq = (type, f, q, gain) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.setValueAtTime(f, now); n.Q.setValueAtTime(q, now); if (gain != null) n.gain.setValueAtTime(gain, now); return n; };
  const hp = bq('highpass', 145, .7), warm = bq('peaking', 520, 1.1, 3.5), lp1 = bq('lowpass', 1120, .55), lp2 = bq('lowpass', 1250, .55), notch = bq('notch', 3000, 2.5);
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.setValueAtTime(-20, now); lim.knee.setValueAtTime(12, now); lim.ratio.setValueAtTime(14, now); lim.attack.setValueAtTime(.002, now); lim.release.setValueAtTime(.18, now);
  hp.connect(warm); warm.connect(lp1); lp1.connect(lp2); lp2.connect(notch); notch.connect(lim); lim.connect(master());
  const echoIn = ctx.createGain(); echoIn.gain.setValueAtTime(.22, now);
  const delay = ctx.createDelay(); delay.delayTime.setValueAtTime(.28, now);
  const ef = bq('lowpass', 850, 1), fb = ctx.createGain(); fb.gain.setValueAtTime(.32, now);
  echoIn.connect(delay); delay.connect(ef); ef.connect(fb); fb.connect(delay); ef.connect(hp);
  saintVoices = [];
  return (saintChain = { ctx, input: hp, echoIn });
}
function saintSkill03() {
  if (!soundEnabled || !audio || audio.state !== 'running') return;
  const ctx = audio, ch = saintChainFor(ctx), now = ctx.currentTime;
  const step = saintStep, base = SAINT_NOTES[step], vol = SAINT_VOL[step];
  while (saintVoices.length >= 4) {
    const old = saintVoices.shift();
    try { old.g.gain.cancelScheduledValues(now); old.g.gain.setValueAtTime(Math.max(.0001, old.g.gain.value), now); old.g.gain.exponentialRampToValueAtTime(.0001, now + .08); old.oscs.forEach(o => o.stop(now + .09)); } catch {}
  }
  const mg = ctx.createGain(); mg.gain.setValueAtTime(1, now);
  const pan = ctx.createStereoPanner(); pan.pan.setValueAtTime(SAINT_PAN[step], now);
  mg.connect(pan); pan.connect(ch.input); pan.connect(ch.echoIn);
  const oscs = [], dur = 2.4;
  const voice = (f, peak, atk, rel) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f, now);
    g.gain.setValueAtTime(.0001, now); g.gain.linearRampToValueAtTime(peak, now + atk); g.gain.exponentialRampToValueAtTime(.0001, now + rel);
    o.connect(g); g.connect(mg); o.start(now); o.stop(now + rel + .05); oscs.push(o);
  };
  if (base * .5 >= 125) voice(base * .5, .14 * vol, .08, dur);
  voice(base, .19 * vol, step === 4 ? .11 : .065, dur);
  const lfo = ctx.createOscillator(), lg = ctx.createGain();
  lfo.frequency.setValueAtTime(4.8, now); lg.gain.setValueAtTime(.0001, now); lg.gain.linearRampToValueAtTime(base * .003, now + .45);
  lfo.connect(lg); oscs.forEach(o => lg.connect(o.frequency)); lfo.start(now); lfo.stop(now + dur + .05); oscs.push(lfo);
  if (step >= 2) voice(base * 1.498, (step === 4 ? .045 : .055) * vol, .13, dur * .92);
  saintVoices.push({ g: mg, oscs });
  const last = SAINT_NOTES.length - 1;
  if (saintStep >= last) saintDir = -1; else if (saintStep <= 0) saintDir = 1;
  saintStep = Math.max(0, Math.min(last, saintStep + saintDir));
  clearTimeout(saintReset); saintReset = setTimeout(() => { saintStep = 0; saintDir = 1; }, 2400);
}


// ── 에셋 묶음 도착(0.16.48): 맵(배경+음악)·효과음 묶음을 받으면 바로 끼운다 ──
function onPack(name, data) {
  if (!data || typeof data !== 'object') return;
  if (name.startsWith('map-')) {
    const id = name.slice(4);
    if (data.stage) STAGES[id] = data.stage; if (data.bgm) BGM[id] = data.bgm;
    bgmBufs.delete(id);
    if (id === mapId) { mapId = ''; applyMap(id); }
  } else if (name.startsWith('sfx-')) {
    const id = name.slice(4);
    SOUND_PACKS[id] = { ...(SOUND_PACKS[id] || { label: id, volume: {} }), files: data.files || {} };
    for (const k of [...packBufs.keys()]) if (k.startsWith(id + ':')) packBufs.delete(k);
    if (id === soundPack) warmPack();
  }
}
// 맵 버튼·효과음 목록은 리소스 관리에서 남긴 것만(묶음이 늘면 버튼도 저절로 생김)
let mapListSig = '', sfxListSig = '';
function renderMapButtons(maps, setting) {
  const sig = JSON.stringify(maps); if (!Array.isArray(maps) || sig === mapListSig) return;
  mapListSig = sig;
  const seg = document.querySelector('#map-opts .map-seg'); if (!seg) return;
  const known = new Map([...seg.querySelectorAll('[data-map]')].map(b => [b.dataset.map, b]));
  for (const [id, b] of known) if (id !== 'auto') b.hidden = !maps.some(m => m.id === id);
  for (const m of maps) if (!known.has(m.id)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.map = m.id; b.textContent = m.label || m.id;
    b.addEventListener('click', () => { seg.querySelectorAll('[data-map]').forEach(x => x.classList.toggle('on', x === b)); unlockAudio(); parent.postMessage({ type: 'hv-side-scroll:setting', key: 'map', value: m.id }, '*'); });
    seg.append(b);
  }
  if (setting) seg.querySelectorAll('[data-map]').forEach(b => b.classList.toggle('on', b.dataset.map === setting));
}
function renderSfxList(ids, now) {
  const sig = JSON.stringify([ids, now]); if (!Array.isArray(ids) || sig === sfxListSig) return;
  sfxListSig = sig;
  const sel = $('#sound-pack'); if (!sel) return;
  for (const o of [...sel.options]) o.hidden = !ids.includes(o.value);
  if (now && SOUND_PACKS[now]) { setSoundPack(now); sel.value = now; }
}

// ── 맵과 배경음악 (0.16.24) ──
// 숲·유적 그림(1280×720)은 바닥 흙/돌판 윗선보다 조금 아래(아래에서 115px)에 발이 닿게 바닥선을 계산한다. 동굴은 기존 CSS 그대로.
const MAP_GROUND = { forest: { w: 1280, h: 720, g: 115 }, ruins: { w: 1280, h: 720, g: 115 } };
let mapId = '', bgmVol = .5, bgmNode = null, bgmMap = '';
const bgmBufs = new Map();
function fitMapFloor() {
  const st = $('#stage'), info = MAP_GROUND[mapId];
  if (!st) return;
  if (app.classList.contains('pv')) { layoutPortrait(); return; }
  if (!info || !STAGES[mapId]) { st.style.removeProperty('--floor'); return; }
  const W = st.clientWidth, H = st.clientHeight;
  if (!W || !H) return;
  let floor;
  if (app.classList.contains('pv')) { layoutPortrait(); return; }   // 세로 화면은 layoutPortrait가 바닥선까지 맞춘다
  {                                                      // 가로 화면: cover + 아래 정렬
    const sc = Math.max(W / info.w, H / info.h);
    floor = info.g * sc / H;
  }
  st.style.setProperty('--floor', `${(Math.min(.4, Math.max(.06, floor)) * 100).toFixed(2)}%`);
}
addEventListener('resize', fitMapFloor);
function applyMap(id, setting) {
  if (setting) document.querySelectorAll('#map-opts [data-map]').forEach(b => b.classList.toggle('on', b.dataset.map === setting));
  id = typeof id === 'string' && /^[\w-]+$/.test(id) ? id : 'cave';
  if (id === mapId) return;
  mapId = id;
  const st = $('#stage');
  if (STAGES[id]) st.style.setProperty('--stage-bg', `url("${STAGES[id]}")`); else st.style.removeProperty('--stage-bg');
  app.dataset.map = id; FXP.setEnv(id);
  fitMapFloor(); setTimeout(fitMapFloor, 60);
  if (typeof relayoutMonsters === 'function') relayoutMonsters();
  playBgm();
}
function setBgmVol(v) {
  v = Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : .5;
  const r = $('#bgm-vol');
  if (r && !settingsDragging) { r.value = Math.round(v * 100); setText($('#bgm-text'), v ? `${Math.round(v * 100)}%` : '끔'); }
  if (v === bgmVol) { playBgm(); return; }
  bgmVol = v;
  if (bgmNode && audio) bgmNode.g.gain.setTargetAtTime(bgmLevel(), audio.currentTime, .15);
  playBgm();
}
// 0.16.26: 효과음에 묻히지 않게 크게(50% = 0.55배) + 효과음 압축기를 거치지 않고 바로 출력(타격 때 음악이 눌리지 않게)
const bgmLevel = () => soundEnabled ? bgmVol * 1.1 : 0;
async function bgmBuffer(id) {
  if (!BGM[id] || !audio) return null;
  if (!bgmBufs.has(id)) bgmBufs.set(id, fetch(BGM[id]).then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).catch(() => null));
  return bgmBufs.get(id);
}
function stopBgm(fade = .8) {
  if (!bgmNode || !audio) { bgmNode = null; bgmMap = ''; return; }
  const n = bgmNode, t = audio.currentTime; bgmNode = null; bgmMap = '';
  try { n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(n.g.gain.value, t); n.g.gain.linearRampToValueAtTime(0, t + fade); n.src.stop(t + fade + .05); } catch {}
}
async function playBgm() {
  if (!audio || audio.state !== 'running') return;
  const want = mapId || 'cave';
  if (!soundEnabled || bgmVol <= 0 || !BGM[want]) { stopBgm(); return; }
  if (bgmNode && bgmMap === want) { bgmNode.g.gain.setTargetAtTime(bgmLevel(), audio.currentTime, .15); return; }
  bgmMap = want;
  const buf = await bgmBuffer(want);
  if (!buf || bgmMap !== want || mapId !== want) return;
  stopBgm(1.2); bgmMap = want;
  const src = audio.createBufferSource(), g = audio.createGain(), t = audio.currentTime;
  src.buffer = buf; src.loop = true;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(bgmLevel(), t + 1.5);
  src.connect(g); g.connect(audio.destination); src.start(t);
  bgmNode = { src, g };
}
// 소리를 켜거나(화면 첫 터치) 소리 버튼을 누르면 배경음악도 따라간다
setInterval(() => {
  if (!audio || audio.state !== 'running') return;
  if (!soundEnabled || bgmVol <= 0) { if (bgmNode) stopBgm(); return; }
  if (!bgmNode || bgmMap !== (mapId || 'cave')) playBgm();
}, 700);
(function mapControls() {
  const r = $('#bgm-vol');
  document.querySelectorAll('#map-opts [data-map]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#map-opts [data-map]').forEach(x => x.classList.toggle('on', x === b));
    unlockAudio(); parent.postMessage({ type: 'hv-side-scroll:setting', key: 'map', value: b.dataset.map }, '*');
  }));
  r?.addEventListener('input', () => { settingsDragging = true; bgmLocalUntil = performance.now() + 4000; const v = +r.value / 100; setText($('#bgm-text'), v ? `${r.value}%` : '끔'); bgmVol = v; if (bgmNode && audio) bgmNode.g.gain.setTargetAtTime(bgmLevel(), audio.currentTime, .1); unlockAudio(); playBgm(); });
  r?.addEventListener('change', () => { settingsDragging = false; parent.postMessage({ type: 'hv-side-scroll:setting', key: 'bgm', value: +r.value / 100 }, '*'); });
})();
// 맵 창이 몬스터 카드 줄과 겹치면 카드 줄 바로 아래로 내린다
function placeMapOpts() {
  // 0.16.26: 몬스터 카드 줄 위쪽(프로필 오른쪽 빈 곳)에 먼저 두고, 자리가 없으면 카드 줄 아래로
  const box = $('#map-opts'), opts = box?.parentElement, roster = $('#roster');
  if (!box || !opts || matchMedia('(max-aspect-ratio:1/1)').matches || app.classList.contains('ml')) { box?.style.removeProperty('top'); return; }
  const o = opts.getBoundingClientRect(), b = box.getBoundingClientRect();
  const zoom = o.height / (opts.offsetHeight || o.height) || 1;
  let top = -1;
  if (roster && roster.offsetParent && roster.childElementCount) {
    const r = roster.getBoundingClientRect();
    if (r.right > b.left && r.left < b.right + 20) {
      const above = r.top - 6 - b.height;               // 카드 줄 바로 위
      top = above >= 6 ? (above - o.top) / zoom : (r.bottom + 6 - o.top) / zoom;
    }
  } else {
    const prof = opts.previousElementSibling?.getBoundingClientRect?.();
    if (prof) top = (prof.top - o.top) / zoom;            // 카드가 없으면 프로필 높이에 맞춤
  }
  box.style.top = `${top.toFixed(0)}px`;
}
// Measure in viewport pixels. The side panels and the roster inherit HUD zoom.
function fitRoster() {
  if (app.classList.contains('pv')) return;
  const tc = $('.hud-tc'), roster = $('#roster');
  if (!tc || !roster || !tc.offsetWidth) return;
  const area = tc.getBoundingClientRect(), center = area.left + area.width / 2;
  const zoom = area.width / tc.offsetWidth;
  const panels = selector => Array.from(document.querySelectorAll(selector), el => el.getBoundingClientRect()).filter(b => b.width);
  const left = Math.max(area.left, ...panels('.hud-tl,.profile,.hero-opts').map(b => b.right));
  const right = Math.min(area.right, ...panels('.hud-tr,#minimap').map(b => b.left));
  const half = Math.min(center - left, right - center) - 14;
  roster.style.setProperty('--roster-width', Math.max(0, Math.floor(2 * half / zoom)) + 'px');
  placeMapOpts();
}
const rosterObserver = new ResizeObserver(fitRoster);
document.querySelectorAll('.hud-tl,.profile,.hero-opts,.hud-tr,#minimap,#map-opts').forEach(el => rosterObserver.observe(el));
// BGM 켜기/끄기: 끄면 0, 켜면 마지막 음량(기본 50%)
var bgmLastOn = .5, bgmLocalUntil = 0;
// 0.16.44: BGM 켜기/끄기는 오른쪽 위 🎵 아이콘(효과음 🔊 옆). 꺼지면 흐려지고 사선이 그어진다. 음량은 ⚙ 설정의 배경음악 슬라이더.
function syncBgmToggle() { const t = $('#bgm-toggle'); if (!t) return; const on = bgmVol > 0; t.classList.toggle('is-off', !on); t.setAttribute('aria-pressed', String(on)); if (on) bgmLastOn = bgmVol; }
$('#bgm-toggle')?.addEventListener('click', () => {
  const v = bgmVol > 0 ? 0 : (bgmLastOn || .5);
  bgmLocalUntil = performance.now() + 4000; unlockAudio(); bgmVol = v; syncBgmToggle(); setBgmVol(v); playBgm();
  parent.postMessage({ type: 'hv-side-scroll:setting', key: 'bgm', value: v }, '*');
});
setInterval(syncBgmToggle, 500);
// 0.16.28: 맵 창의 BGM − / + (10%씩, 설정 창 슬라이더와 같은 값). 0%가 되면 OFF.
document.querySelectorAll('#map-opts [data-bd]').forEach(b => b.addEventListener('click', () => {
  const v = Math.round(Math.min(1, Math.max(0, bgmVol + Number(b.dataset.bd) / 100)) * 100) / 100;
  if (v === bgmVol) return;
  bgmLocalUntil = performance.now() + 4000; unlockAudio(); bgmVol = v; if (v > 0) bgmLastOn = v;
  if (bgmNode && audio) bgmNode.g.gain.setTargetAtTime(bgmLevel(), audio.currentTime, .1);
  syncBgmToggle(); setBgmVol(v); playBgm();
  parent.postMessage({ type: 'hv-side-scroll:setting', key: 'bgm', value: v }, '*');
}));

// ── 0.16.30 세로 화면(모바일 게임식 3단): 위 정보 · 가운데 전투 · 아래 조작. 꾸미기는 🎨 버튼으로 접어 둔다 ──
const PV_GROUND = { cave: .13, forest: 115 / 720, ruins: 115 / 720 };   // 그림 아래에서 발 닿는 선까지(그림 높이 비율)
let pvOn = false;
function pvMove(on) {
  const dock = $('#pv-dock'), buffs = $('#buffs'), quick = $('#quickbar'), roster = $('#roster');
  if (!dock || !buffs || !quick || !roster) return;
  const mapBox = $('#map-opts'), pvMap = $('#pv-map'), opts = document.querySelector('.hero-opts');
  // 0.16.39: 세로→가로로 돌렸을 때 휴대폰 가로(ml)면 맵·BGM 줄을 위 줄에 그대로 둔다
  if (mapBox && pvMap && opts) { if (on || app.classList.contains('ml')) { if (mapBox.parentElement !== pvMap) pvMap.append(mapBox); } else if (mapBox.parentElement !== opts) opts.append(mapBox); }
  if (on) { const mid = $('#pv-mid'); if (mid && roster.parentElement !== mid) mid.append(roster); if (buffs.parentElement !== dock) dock.append(buffs); if (quick.parentElement !== dock) dock.append(quick); }
  else {
    const tc = document.querySelector('.hud-tc'); if (roster.parentElement !== tc) tc.append(roster);
    const tl = document.querySelector('.hud-tl'), bl = document.querySelector('.hud-bl');
    if (buffs.parentElement !== tl) tl.append(buffs);
    if (quick.parentElement !== bl) bl.append(quick);
  }
}
function layoutPortrait() {
  // 0.16.31: 휴대폰 브라우저가 PC 폭(약 980px)으로 그리는 경우가 많아, 390px 폰 기준으로 짠 배치를 화면 폭·높이에 맞춰 통째로 키운다(z배)
  const st = $('#stage'); if (!st) return;
  const W = st.clientWidth, H = st.clientHeight; if (!W || !H) return;
  const z = Math.max(.8, Math.min(4, W / 370, H / 760));
  const auto = 150, btn = 52;                                   // 아래 값들은 390px 폰 기준(화면에서는 z배)
  const topD = 150;                                             // 상단바 + 정보줄 + 맵·BGM 줄(0.16.33)
  const ctl = Math.max(auto, btn * 2 + 14) + 6, dockH = 62, names = 44;
  const pvTop = topD * z;
  const room = H - pvTop - (ctl + 14 + dockH + names) * z;     // 전투 칸 + 몬스터 카드 칸
  // 0.16.32: 몬스터 카드는 전투 칸과 아래 칸 사이 빈 곳 가운데에 한 줄 3장씩 크게. 전투 칸은 최소 55%는 지킨다
  const n = $('#roster')?.childElementCount || 0, rows = Math.ceil(n / 3);
  const want = rows ? rows * (80 + 6) + 10 : 0;                // 카드 칸이 원하는 높이(디자인 px)
  const band = Math.round(Math.max(170 * z, Math.min(W * 1.35, Math.max(room * .55, room - want * z))));
  const free = Math.max(0, (room - band) / z);                 // 카드 칸에 남은 높이(디자인 px)
  const cardH = rows ? Math.max(44, Math.min(80, (free - 10 - rows * 6) / rows)) : 0;
  const midH = rows ? rows * (cardH + 6) - 6 : 0;
  const midTop = (pvTop + band) / z + names + Math.max(0, (free - midH) / 2);
  app.style.setProperty('--pv-mid', `${midTop.toFixed(1)}px`);
  const g = PV_GROUND[mapId] ?? .13;
  const ground = pvTop + band * (1 - g);
  const set = (k, v) => app.style.setProperty(k, v);
  set('--pvz', z.toFixed(3)); set('--pv-top', `${pvTop.toFixed(1)}px`); set('--pv-top-d', `${topD}px`); set('--pv-h', `${band}px`); set('--pv-rh', `${cardH.toFixed(1)}px`);
  set('--pv-auto', `${auto}px`); set('--pv-btn', `${btn}px`); set('--pv-ctl', `${ctl}px`);
  st.style.setProperty('--floor', `${(Math.max(.08, (H - ground) / H) * 100).toFixed(2)}%`);
  lastJpxRect = ''; requestAnimationFrame(reportJpxRect);
}
function applyPortrait() {
  // 휴대폰 가로: 맵·BGM 줄을 위쪽 줄로 꺼내고 🎨 버튼을 쓴다
  const ml = isMobileLand();
  if (ml !== app.classList.contains('ml')) {
    app.classList.toggle('ml', ml); fitUi();
    const mapBox = $('#map-opts'), pvMap = $('#pv-map'), opts = document.querySelector('.hero-opts');
    if (mapBox && pvMap && opts) { if (ml) pvMap.append(mapBox); else if (!matchMedia('(max-aspect-ratio:1/1)').matches) opts.append(mapBox); }
    if (!ml) app.classList.remove('deco-open');
    sizeCache = null; if (typeof relayoutMonsters === 'function') relayoutMonsters();
    lastJpxRect = ''; requestAnimationFrame(reportJpxRect);
  }
  const on = matchMedia('(max-aspect-ratio:1/1)').matches;
  if (on !== pvOn) {
    pvOn = on; app.classList.toggle('pv', on); pvMove(on);
    if (!on) { app.classList.remove('deco-open'); for (const k of ['--pv-mid','--pvz','--pv-top','--pv-top-d','--pv-h','--pv-rh','--pv-auto','--pv-btn','--pv-ctl']) app.style.removeProperty(k); $('#stage')?.style.removeProperty('--floor'); fitMapFloor(); }
    if (typeof relayoutMonsters === 'function') { sizeCache = null; relayoutMonsters(); }
  }
  if (on) layoutPortrait(); else fitRoster();
}
addEventListener('resize', applyPortrait); applyPortrait(); setTimeout(applyPortrait, 300);
$('#deco-button')?.addEventListener('click', () => { const open = !app.classList.contains('deco-open'); app.classList.toggle('deco-open', open); $('#deco-button').setAttribute('aria-expanded', String(open)); });
// 몬스터 수가 바뀌면(라운드마다) 세로 배치를 다시 계산
new MutationObserver(() => { if (pvOn) layoutPortrait(); else fitRoster(); }).observe($('#roster'), { childList: true });
// 0.16.35: 콤보 글자는 몬스터 카드 줄 아래(세로 화면은 전투 칸 위쪽)에 — 카드와 겹치지 않게
function comboY() {
  const st = stage.getBoundingClientRect();
  if (app.classList.contains('pv')) {   // 0.16.36: 세로 화면은 전투 칸(배경) 가운데 위쪽
    const cs = getComputedStyle(app), top = parseFloat(cs.getPropertyValue('--pv-top')) || st.height * .25, band = parseFloat(cs.getPropertyValue('--pv-h')) || st.height * .4;
    return top + band * .4;   // 'N차 공격' 띠 아래
  }
  const f = fieldBand();   // 0.16.40: 가로는 전투 배경(카드 줄 아래 ~ 바닥) 가운데쯤
  return f.top + (f.bot - f.top) * .38;
}
// 몬스터 카드 줄 아래부터 캐릭터 머리 높이까지 — 배너·콤보를 띄울 빈 전투 칸
function fieldBand() {
  const st = stage.getBoundingClientRect();
  let bottom = 0;
  for (const el of [$('#roster'), ...document.querySelectorAll('#roster > *'), document.querySelector('.hud-tc .encounter'), $('#map-opts')]) {
    if (!el || !el.offsetParent) continue;
    const r = el.getBoundingClientRect(); if (r.height) bottom = Math.max(bottom, r.bottom - st.top);
  }
  const top = Math.max(st.height * .12, bottom + 10), bot = Math.max(top + 80, st.height * .72);
  return { top, bot };
}
