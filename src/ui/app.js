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
const enemies = new Map();
let lastRound = 0;
let resultDismissedFor = '';
let lastCompletion = '';
let attackCount = 0;

const setText = (el, value) => { const text = String(value); if (el && el.textContent !== text) el.textContent = text; };
const restart = (el, className, ms) => { el.classList.remove(className); void el.offsetWidth; el.classList.add(className); setTimeout(() => el.classList.remove(className), ms); };
const fmt = value => Number(String(value || 0).replace(/,/g, '')).toLocaleString('ko-KR');

function setVital(id, vital) {
  const el = $(id);
  if (!el) return;
  const ratio = Number.isFinite(vital?.ratio) ? Math.max(0, Math.min(1, vital.ratio)) : null;
  el.style.setProperty('--r', ratio ?? 0);
  setText(el.querySelector('b'), vital?.text || (ratio === null ? '—' : `${Math.round(ratio * 100)}%`));
}

function showBanner(text) {
  banner.textContent = text;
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

const ENEMY_SCALE = 3;    // 몬스터 크기 배율 (요청: 높이 3배)
function enemySize(count) {
  const area = enemiesEl.clientWidth || stage.clientWidth * .58;
  const base = Math.max(64, Math.min(200, area / (1 + Math.max(0, count - 1) * .55)));
  // 높이를 3배로 키우되 화면 높이의 75%를 넘지 않게 한다
  let h = Math.min(stage.clientHeight * .75, Math.max(70, Math.min(stage.clientHeight * .46, base * 1.1)) * ENEMY_SCALE);
  // 한 줄(최대 82% 겹침)이 영역 밖으로 나가지 않게 상한을 둔다
  const fitW = area / (1 + Math.max(0, count - 1) * .18);
  if (h / 1.1 > fitW) h = fitW * 1.1;
  const w = h / 1.1;
  // 커진 만큼 더 겹치게 해서 한 줄이 영역 안에 들어가도록 간격을 다시 계산
  const step = count > 1 ? Math.max(w * .18, Math.min(w * .55, (area - w) / (count - 1))) : 0;
  return { w, h, step };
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
  setTimeout(() => {
    el._entered = true;
    el.classList.remove('entering');
    moveEnemy(el);
    entryQueue = Math.max(0, entryQueue - 1);
  }, delay);
  enemies.set(monster.id, el);
  enemiesEl.append(el);
  return el;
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
  el.classList.toggle('enemy--named', isNamed(monster));
  el.style.setProperty('--w', `${size.w}px`);
  el.style.setProperty('--h', `${size.h}px`);
  el.style.setProperty('--slot', `${Math.min(size.w, size.step) - 4}px`);
  el.style.zIndex = String(100 + total - rank);
  el._target = Math.round(rank * size.step);
  moveEnemy(el);
  const img = el.querySelector('.enemy-art');
  if (monster.portrait && img.getAttribute('src') !== monster.portrait) img.src = monster.portrait;
  const hp = Number.isFinite(monster.hp) ? Math.max(0, Math.min(100, monster.hp)) : null;
  el.querySelector('.unit-hp').style.setProperty('--r', hp === null ? 1 : hp / 100);
  setText(el.querySelector('.unit-hp b'), hp === null ? '—' : `${hp}%`);
  setText(el.querySelector('.nameplate'), monster.name);
  el.classList.toggle('enemy--warn', hp !== null && hp <= 50 && hp > 30);
  el.classList.toggle('enemy--crit', hp !== null && hp <= 30);
  const dead = isDead(monster);
  if (dead && !el.classList.contains('dead')) {
    disintegrate(el);
    el.classList.add('dead');
    const box = el.getBoundingClientRect();
    const host = stage.getBoundingClientRect();
    spawn('kill', 'KILL!', box.left - host.left + box.width / 2, box.top - host.top - 10, 1200);
  } else if (!dead) el.classList.remove('dead');
}

function renderMonsters(monsters) {
  const incoming = new Set(monsters.map(m => m.id));
  for (const [id, el] of enemies) if (!incoming.has(id)) { el.remove(); enemies.delete(id); }
  if (!monsters.length) { entryClock = 0; return; }
  const ordered = [...monsters].sort(priority);
  const alive = ordered.filter(m => !isDead(m)).length || 1;
  const size = enemySize(alive);
  ordered.forEach((monster, rank) => {
    const el = enemies.get(monster.id) || createEnemy(monster);
    updateEnemy(el, monster, size, rank, ordered.length);
  });
}

// 처치 연출: 스프라이트를 작은 조각으로 나눠 가루처럼 흩날리며 사라지게 한다
function disintegrate(el) {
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
      vx: 30 + Math.random() * 90, vy: -(20 + Math.random() * 80), d: (1 - y / H) * .25 + (x / W) * .35 + Math.random() * .15 });
  }
  const cv = document.createElement('canvas');
  const pad = 160;
  cv.width = W + pad * 2; cv.height = H + pad * 2;
  Object.assign(cv.style, { position: 'absolute', left: `${box.left - host.left - pad}px`, top: `${box.top - host.top - pad}px`, pointerEvents: 'none', zIndex: 7 });
  fx.append(cv);
  img.style.visibility = 'hidden';
  const ctx = cv.getContext('2d');
  const t0 = performance.now(), life = 1.3;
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

const stackCount = new Map();
function damageAt(el, amount, critical, kind) {
  const box = el.getBoundingClientRect();
  const host = stage.getBoundingClientRect();
  const key = el;
  const stack = stackCount.get(key) || 0;
  stackCount.set(key, stack + 1);
  setTimeout(() => stackCount.set(key, Math.max(0, (stackCount.get(key) || 1) - 1)), 700);
  const x = box.left - host.left + box.width / 2 + (Math.random() * 16 - 8);
  const y = box.top - host.top + box.height * .15 - stack * 46;
  spawn(`dmg ${critical ? 'crit' : ''} ${kind === 'taken' ? 'taken' : ''}`, fmt(amount), x, y, 1100);
}

function resolveAssets(state) {
  if (state.player?.artKey) state.player.art = assets.get(state.player.artKey) || '';
  (state.monsters || []).forEach(m => { if (m.portraitKey) m.portrait = assets.get(m.portraitKey) || ''; });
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
  app.style.setProperty('--dock', `${Number(state.dock) || 0}px`);
  app.classList.toggle('menu-open', Boolean(state.menuOpen));
  for (const cmd of state.commands || []) {
    const button = document.querySelector(`.act[data-cmd="${cmd.key}"]`);
    if (!button) continue;
    button.disabled = !cmd.available;
    button.classList.toggle('is-active', Boolean(cmd.active));
  }
  renderQuickbar(state.quick || []);
  // 큰 버튼: JPX 수동 행동이 있으면 그 글자를 그대로, 없으면 '공격'
  const main = document.querySelector('.act--main');
  const label = state.jpxAction?.label || '공격';
  main.dataset.jpx = state.jpxAction ? '1' : '';
  main.classList.toggle('act--long', label.length > 6);
  setText(main.querySelector('span'), label);
  main.title = state.jpxAction ? `JPX: ${label}` : '공격';
  if (state.player?.name) { setText($('#hero-name'), state.player.name); setText(hero.querySelector('.nameplate'), state.player.name); }
  if (state.player?.art && heroArt.getAttribute('src') !== state.player.art) { heroArt.src = state.player.art; heroFace.src = state.player.art; }
  setVital('#vital-hp', state.player?.hp);
  setVital('#vital-mp', state.player?.mp);
  setVital('#vital-sp', state.player?.sp);
  const hpRatio = state.player?.hp?.ratio;
  $('#hero-hp-fill').parentElement.style.setProperty('--r', Number.isFinite(hpRatio) ? hpRatio : 1);
  setText($('#hero-hp-text'), state.player?.hp?.text || '—');
  $('#sound-toggle').classList.toggle('is-off', state.soundEnabled === false);
  setText($('#sound-toggle'), state.soundEnabled === false ? '🔇' : '🔊');

  if (state.round && state.round !== lastRound) {
    if (lastRound) showBanner(`라운드 ${state.round}`);
    lastRound = state.round;
    entryClock = 0;
    attackCount = 0;
  }
  renderMonsters(Array.isArray(state.monsters) ? state.monsters : []);

  if (state.completion && state.completion !== resultDismissedFor) {
    if (state.completion !== lastCompletion) {
      lastCompletion = state.completion;
      setText($('#result-title'), /defeat|lose|fled|패배/i.test(state.completion) ? '전투 종료' : '승리!');
      setText($('#result-text'), state.completion);
    }
    setText($('#result-close'), state.completionAction === 'next' ? '다음 라운드' : '전투 마치기');
    result.hidden = false;
  } else if (!state.completion) {
    result.hidden = true;
    resultDismissedFor = '';
  }
  if (!state.battleActive && !state.completion) setText(logLine, '전투를 기다리는 중');
}

// ── 타격 연출 (메이플·테일즈위버 느낌을 참고한 자체 연출) ──
function centerOf(el, fx = .5, fy = .5) {
  const b = el.getBoundingClientRect(), h = stage.getBoundingClientRect();
  return { x: b.left - h.left + b.width * fx, y: b.top - h.top + b.height * fy };
}
function shake(strength = 6) {
  stage.animate([
    { transform: 'translate(0,0)' }, { transform: `translate(${strength}px,${-strength / 2}px)` },
    { transform: `translate(${-strength}px,${strength / 2}px)` }, { transform: `translate(${strength / 2}px,0)` }, { transform: 'translate(0,0)' },
  ], { duration: 260, easing: 'ease-out' });
}
function impact(x, y, kind, critical) {
  const magic = kind === 'magic' || kind === 'skill' || kind === 'physicalSkill';
  const root = spawn(`impact ${magic ? 'impact--fire' : 'impact--hit'} ${critical ? 'impact--crit' : ''}`, '', x, y, 700);
  root.innerHTML = '<i class="ring"></i><i class="star"></i><i class="core"></i>';
  const count = magic ? 10 : 7;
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
function projectile(from, to, kind, onHit) {
  const magic = kind === 'magic' || kind === 'skill' || kind === 'physicalSkill';
  const el = spawn(`bolt ${magic ? 'bolt--fire' : 'bolt--spark'}`, '', from.x, from.y, 600);
  const dx = to.x - from.x, dy = to.y - from.y, angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const duration = Math.max(160, Math.min(340, Math.hypot(dx, dy) * .45));
  el.animate([
    { transform: `translate(-50%,-50%) rotate(${angle}deg) scale(.6)` },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${angle}deg) scale(1)` },
  ], { duration, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' }).onfinish = () => { el.remove(); onHit(); };
}
let combo = 0, comboTimer;
function bumpCombo() {
  combo += 1;
  clearTimeout(comboTimer);
  comboTimer = setTimeout(() => { combo = 0; }, 2200);
  if (combo >= 3) {
    const el = spawn('combo', `${combo} COMBO`, stage.clientWidth * .5, stage.clientHeight * .2, 900);
    el.style.fontSize = `${Math.min(42, 22 + combo * 2)}px`;
  }
}
let lastAction = 'attack';

// ── 역동적인 몬스터: 가끔 점프하고, 불법사에게 돌진해 부딪히면 튕겨 나간다 ──
const busy = new WeakSet();
function heroHurt() {
  restart(hero, 'hurt', 420);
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
  const e = el.getBoundingClientRect(), h = heroArt.getBoundingClientRect();
  const dx = Math.min(0, (h.left + h.width * .72) - (e.left + e.width * .2));
  const z = el.style.zIndex; el.style.zIndex = '400';
  el.animate([
    { transform: 'translate(0,0)' }, { transform: `translate(${dx * .35}px,-34px)`, offset: .3 },
    { transform: `translate(${dx * .7}px,0)`, offset: .62 }, { transform: `translate(${dx * .88}px,-14px)`, offset: .82 },
    { transform: `translate(${dx}px,0)` },
  ], { duration: 560, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'forwards' }).onfinish = () => {
    // 부딪힘: 불법사는 붉게 번쩍이며 밀리고, 몬스터는 튕겨서 제자리로 돌아간다
    heroHurt();
    const c = centerOf(heroArt, .7, .5);
    impact(c.x, c.y, 'hit', false);
    onContact?.();
    el.animate([
      { transform: `translate(${dx}px,0) scale(1.08,.9)` }, { transform: `translate(${dx * .55}px,-46px) rotate(8deg)`, offset: .45 },
      { transform: 'translate(0,0) scale(1.06,.93)', offset: .9 }, { transform: 'translate(0,0)' },
    ], { duration: 620, easing: 'ease-out' }).onfinish = () => { busy.delete(el); el.style.zIndex = z; };
  };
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
    b.addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:quick', index }, '*'));
    return b;
  }));
}

function onEvent(event) {
  if (event.kind === 'player-action') {
    lastAction = event.action;
    if (event.action === 'skill') { restart(hero, 'casting', 560); spawn('magic-circle', '', centerOf(heroArt, .5, .92).x, centerOf(heroArt, .5, .92).y, 800); }
    else restart(hero, 'attacking', 360);
    attackCount += 1;
    showBanner(event.action === 'skill' ? '스킬' : `${attackCount}차 공격`);
    return;
  }
  if (event.kind === 'player-hit') {
    // 공격한 몬스터(모르면 맨 앞 몬스터)가 돌진해 부딪히는 순간 피해를 보여 준다
    const attacker = enemies.get(event.attackerId) || aliveEnemies()[0];
    const land = () => { damageAt(heroArt, event.amount, event.critical, 'taken'); if (event.critical) shake(8); };
    if (attacker) charge(attacker, land); else { heroHurt(); land(); }
    setText(logLine, `피격 · ${fmt(event.amount)} 피해`);
    return;
  }
  if (event.kind === 'monster-hit') {
    const el = enemies.get(event.id);
    if (!el) return;
    const sprite = el.querySelector('.enemy-sprite');
    const from = centerOf(heroArt, .78, .38);
    const to = centerOf(sprite, .5, .55);
    projectile(from, to, event.action, () => {
      restart(el, 'hit', 400);
      impact(to.x, to.y, event.action, event.critical);
      damageAt(sprite, event.amount, event.critical, event.action);
      bumpCombo();
    });
    setText(logLine, `${el.querySelector('.nameplate').textContent}에게 ${fmt(event.amount)} 피해${event.critical ? ' (치명타)' : ''}`);
  }
}

// 행동 버튼과 몬스터 클릭은 핸버스의 원래 버튼·몬스터 카드를 누른다
document.querySelectorAll('.act[data-cmd]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.jpx === '1') parent.postMessage({ type:'hv-side-scroll:jpx-action' }, '*');
  else parent.postMessage({ type:'hv-side-scroll:command', key:button.dataset.cmd }, '*');
}));
enemiesEl.addEventListener('click', event => {
  const el = event.target.closest('.enemy');
  const id = [...enemies].find(([, node]) => node === el)?.[0];
  if (id && !el.classList.contains('dead')) parent.postMessage({ type:'hv-side-scroll:target', id }, '*');
});
$('#sound-toggle').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:sound-toggle' }, '*'));
$('#close-button').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll-test:close' }, '*'));
// 결과창 버튼은 핸버스의 원래 '계속' 버튼을 눌러 다음 라운드나 메인으로 넘어간다
$('#result-close').addEventListener('click', () => { result.hidden = true; resultDismissedFor = lastCompletion; parent.postMessage({ type:'hv-side-scroll:continue' }, '*'); });
document.addEventListener('keydown', event => { if (!result.hidden && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); $('#result-close').click(); } });
document.addEventListener('keydown', event => { if (event.key === 'Escape') parent.postMessage({ type:'hv-side-scroll-test:close' }, '*'); });

window.addEventListener('message', event => {
  if (event.source !== parent || !event.data || typeof event.data !== 'object') return;
  const { type } = event.data;
  if (type === 'hv-side-scroll:asset' && typeof event.data.key === 'string') assets.set(event.data.key, String(event.data.src || ''));
  if (type === 'hv-side-scroll:state') applyState(event.data);
  if (type === 'hv-side-scroll:events' && Array.isArray(event.data.events)) event.data.events.forEach(onEvent);
});
parent.postMessage({ type:'hv-side-scroll:ready' }, '*');
