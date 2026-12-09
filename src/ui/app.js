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

function enemySize(count) {
  // 몬스터 수에 맞춰 크기를 줄여 한 화면에 모두 보이게 한다 (핸버스는 최대 10마리)
  const width = enemiesEl.clientWidth || stage.clientWidth * 0.55;
  const perRow = count <= 6 ? count : Math.ceil(count / 2);
  const rows = count <= 6 ? 1 : 2;
  const w = Math.max(56, Math.min(190, (width - perRow * 12) / Math.max(1, perRow) / 1.1));
  const h = Math.max(60, Math.min(stage.clientHeight * (rows === 1 ? .42 : .26), w * 1.1));
  return { w, h };
}

function createEnemy(monster) {
  const el = document.createElement('article');
  el.className = 'enemy';
  el.innerHTML = '<div class="enemy-shadow"></div><div class="enemy-sprite"><img class="enemy-art" alt=""></div><div class="unit-hp"><span class="unit-hp-fill"></span><b></b></div><div class="nameplate"></div>';
  el.style.setProperty('--idle-delay', `${(Math.random() * 1.6).toFixed(2)}s`);
  const img = el.querySelector('.enemy-art');
  img.addEventListener('load', () => img.classList.toggle('pixel', img.naturalWidth < 200));
  enemies.set(monster.id, el);
  enemiesEl.append(el);
  return el;
}

function updateEnemy(el, monster, size) {
  const named = monster.rarity === 'elite' || monster.rarity === 'rare';
  el.classList.toggle('enemy--named', named);
  el.style.setProperty('--w', `${size.w}px`);
  el.style.setProperty('--h', `${size.h}px`);
  const img = el.querySelector('.enemy-art');
  if (monster.portrait && img.getAttribute('src') !== monster.portrait) img.src = monster.portrait;
  const hp = Number.isFinite(monster.hp) ? Math.max(0, Math.min(100, monster.hp)) : null;
  el.querySelector('.unit-hp').style.setProperty('--r', hp === null ? 1 : hp / 100);
  setText(el.querySelector('.unit-hp b'), hp === null ? '—' : `${hp}%`);
  setText(el.querySelector('.nameplate'), monster.name);
  el.classList.toggle('enemy--warn', hp !== null && hp <= 50 && hp > 30);
  el.classList.toggle('enemy--crit', hp !== null && hp <= 30);
  const dead = Boolean(monster.defeated) || hp === 0;
  if (dead && !el.classList.contains('dead')) {
    el.classList.add('dead');
    const box = el.getBoundingClientRect();
    const host = stage.getBoundingClientRect();
    spawn('kill', 'KILL!', box.left - host.left + box.width / 2, box.top - host.top - 10, 1200);
  } else if (!dead) el.classList.remove('dead');
}

function renderMonsters(monsters) {
  const size = enemySize(monsters.length || 1);
  const incoming = new Set(monsters.map(m => m.id));
  for (const [id, el] of enemies) if (!incoming.has(id)) { el.remove(); enemies.delete(id); }
  // 화면 오른쪽 끝부터 A, B, C… 순서로 놓이도록 역순으로 배치
  [...monsters].reverse().forEach(monster => {
    const el = enemies.get(monster.id) || createEnemy(monster);
    enemiesEl.append(el);
    updateEnemy(el, monster, size);
  });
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
  spawn(`burst ${kind === 'magic' || kind === 'skill' ? 'magic' : ''}`, '', box.left - host.left + box.width / 2, box.top - host.top + box.height * .55, 400);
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
  setText($('#turn-label'), state.playerTurn ? '우리 턴' : state.battleActive ? '진행 중' : '대기');
  setText($('#round-label'), state.round ? `라운드 ${state.round}${state.total ? ` / ${state.total}` : ''}` : (state.battleActive ? '전투 중' : '전투 대기'));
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
    attackCount = 0;
  }
  renderMonsters(Array.isArray(state.monsters) ? state.monsters : []);

  if (state.completion && state.completion !== resultDismissedFor) {
    if (state.completion !== lastCompletion) {
      lastCompletion = state.completion;
      setText($('#result-title'), /defeat|lose|fled|패배/i.test(state.completion) ? '전투 종료' : '승리!');
      setText($('#result-text'), state.completion);
    }
    result.hidden = false;
  } else if (!state.completion) {
    result.hidden = true;
    resultDismissedFor = '';
  }
  if (!state.battleActive && !state.completion) setText(logLine, '전투를 기다리는 중');
}

function onEvent(event) {
  if (event.kind === 'player-action') {
    if (event.action === 'skill') restart(hero, 'casting', 520);
    else restart(hero, 'attacking', 360);
    attackCount += 1;
    showBanner(event.action === 'skill' ? '스킬' : `${attackCount}차 공격`);
    return;
  }
  if (event.kind === 'player-hit') {
    restart(hero, 'hit', 340);
    damageAt(heroArt, event.amount, event.critical, 'taken');
    setText(logLine, `피격 · ${fmt(event.amount)} 피해`);
    return;
  }
  if (event.kind === 'monster-hit') {
    const el = enemies.get(event.id);
    if (!el) return;
    restart(el, 'hit', 400);
    damageAt(el.querySelector('.enemy-sprite'), event.amount, event.critical, event.action);
    setText(logLine, `${el.querySelector('.nameplate').textContent}에게 ${fmt(event.amount)} 피해${event.critical ? ' (치명타)' : ''}`);
  }
}

$('#sound-toggle').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll:sound-toggle' }, '*'));
$('#close-button').addEventListener('click', () => parent.postMessage({ type:'hv-side-scroll-test:close' }, '*'));
$('#result-close').addEventListener('click', () => { result.hidden = true; resultDismissedFor = lastCompletion; });
document.addEventListener('keydown', event => { if (event.key === 'Escape') parent.postMessage({ type:'hv-side-scroll-test:close' }, '*'); });

window.addEventListener('message', event => {
  if (event.source !== parent || !event.data || typeof event.data !== 'object') return;
  const { type } = event.data;
  if (type === 'hv-side-scroll:asset' && typeof event.data.key === 'string') assets.set(event.data.key, String(event.data.src || ''));
  if (type === 'hv-side-scroll:state') applyState(event.data);
  if (type === 'hv-side-scroll:events' && Array.isArray(event.data.events)) event.data.events.forEach(onEvent);
});
parent.postMessage({ type:'hv-side-scroll:ready' }, '*');
