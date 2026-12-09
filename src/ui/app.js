const drawer = document.querySelector('#detail-drawer');
const drawerToggle = document.querySelector('#drawer-toggle');
const toast = document.querySelector('#toast');
const stage = document.querySelector('#stage');
const namedEnemy = document.querySelector('#enemy-named');
const namedHpFill = document.querySelector('#named-hp-fill');
const namedHpText = document.querySelector('#named-hp-text');
const hero = document.querySelector('#hero-unit');
const damageLayer = document.querySelector('#damage-layer');
const resultModal = document.querySelector('#result-modal');
let enemyHp = 72;
let round = 6;
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1450);
}

function toggleDrawer(force) {
  const open = typeof force === 'boolean' ? force : !drawer.classList.contains('is-open');
  drawer.classList.toggle('is-open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  drawerToggle.setAttribute('aria-expanded', String(open));
  drawerToggle.querySelector('span:last-child').textContent = open ? '정보 닫기' : '전투 정보';
}

function spawnDamage(kind) {
  const damage = kind === 'skill' ? 18342 : kind === 'item' ? 9054 : Math.floor(5200 + Math.random() * 7800);
  const number = document.createElement('span');
  number.className = `damage-number ${kind === 'skill' ? 'skill' : ''} ${damage > 11000 ? 'critical' : ''}`;
  number.style.setProperty('--x', `${61 + Math.random() * 5}%`);
  number.style.setProperty('--y', `${stage.clientHeight * (0.42 + Math.random() * 0.07)}px`);
  number.textContent = `-${damage.toLocaleString('ko-KR')}`;
  damageLayer.append(number);
  number.addEventListener('animationend', () => number.remove(), { once: true });
  return damage;
}

function attack(kind = 'attack') {
  if (namedEnemy.classList.contains('dead')) {
    showToast('네임드 몬스터를 다시 불러오는 중이야');
    return;
  }
  hero.classList.remove('attacking');
  namedEnemy.classList.remove('hit');
  void hero.offsetWidth;
  void namedEnemy.offsetWidth;
  hero.classList.add('attacking');
  namedEnemy.classList.add('hit');
  const damage = spawnDamage(kind);
  enemyHp = Math.max(0, enemyHp - (kind === 'skill' ? 24 : kind === 'item' ? 10 : Math.floor(12 + Math.random() * 13)));
  namedHpFill.style.width = `${enemyHp}%`;
  namedHpText.textContent = `HP ${enemyHp}%`;
  document.querySelector('#log-line').textContent = `${kind === 'skill' ? '스킬' : '공격'} 적중 · ${damage.toLocaleString('ko-KR')} 피해 · 몬스터가 밀려남`;
  setTimeout(() => hero.classList.remove('attacking'), 280);
  setTimeout(() => namedEnemy.classList.remove('hit'), 380);
  if (enemyHp <= 0) {
    namedEnemy.classList.add('dead');
    document.querySelector('#encounter-label').textContent = '처치 완료';
    showToast('네임드 몬스터 처치!');
    setTimeout(() => {
      enemyHp = 100;
      namedHpFill.style.width = '100%';
      namedHpText.textContent = 'HP 100%';
      namedEnemy.classList.remove('dead');
      document.querySelector('#encounter-label').textContent = '전투 중';
      round += 1;
      document.querySelector('#round-label').textContent = `라운드 ${round} / 15`;
      document.querySelector('#log-line').textContent = '새 몬스터가 전장에 합류했어 · 전장 크기는 유지돼';
    }, 1500);
  }
}

drawerToggle.addEventListener('click', () => toggleDrawer());
document.querySelector('#drawer-close').addEventListener('click', () => toggleDrawer(false));
document.querySelector('#settings-toggle').addEventListener('click', () => { if (liveMode) parent.postMessage({ type:'hv-side-scroll:sound-toggle' }, '*'); else showToast('실제 전투 연결 후 효과음을 바꿀 수 있어'); });
document.querySelector('#settings-in-drawer').addEventListener('click', () => showToast('설정 영역 미리보기'));
document.querySelector('#log-toggle').addEventListener('click', () => { toggleDrawer(true); showToast('전투 로그를 상세 패널에 표시 중이야'); });
document.querySelector('#result-preview').addEventListener('click', () => { resultModal.classList.add('is-open'); resultModal.setAttribute('aria-hidden', 'false'); });

function closeResult() {
  resultModal.classList.remove('is-open');
  resultModal.setAttribute('aria-hidden', 'true');
}

document.querySelector('#result-close').addEventListener('click', closeResult);
document.querySelector('#result-confirm').addEventListener('click', closeResult);
resultModal.addEventListener('click', event => { if (event.target === resultModal) closeResult(); });
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
  const kind = button.dataset.action;
  if (kind === 'attack' || kind === 'skill' || kind === 'item') attack(kind);
  else showToast(`${button.textContent.trim()} 동작 시제품`);
}));
document.addEventListener('keydown', event => { if (event.key === 'Escape') { toggleDrawer(false); closeResult(); } });

const app = document.querySelector('#app');
const enemyLane = document.querySelector('#enemy-lane');
const heroArt = document.querySelector('#hero-art');
const liveMonsters = new Map();
const monsterPortraits = new Map();
const assets = new Map();
let lastRound = 0;
let liveMode = false;

function setText(selector, value) {
  const node = document.querySelector(selector);
  if (node && node.textContent !== String(value)) node.textContent = String(value);
}

function createLiveEnemy(monster, index) {
  const enemy = document.createElement('article');
  enemy.className = 'enemy';
  enemy.dataset.monsterId = monster.id;
  const portrait = document.createElement('div');
  portrait.className = 'portrait-bubble';
  const image = document.createElement('img');
  image.alt = '';
  const tag = document.createElement('span');
  tag.textContent = monster.rarity === 'elite' || monster.rarity === 'rare' ? '네임드' : '일반';
  portrait.append(image, tag);
  const name = document.createElement('div');
  name.className = 'enemy-name';
  const title = document.createElement('b');
  const type = document.createElement('span');
  name.append(title, type);
  const hp = document.createElement('div');
  hp.className = 'enemy-hp';
  const fill = document.createElement('div');
  fill.className = 'hp-fill';
  const value = document.createElement('span');
  hp.append(fill, value);
  const shadow = document.createElement('div'); shadow.className = 'enemy-shadow';
  const sprite = document.createElement('div'); sprite.className = 'enemy-sprite';
  const artwork = document.createElement('img'); artwork.className = 'enemy-art'; artwork.alt = '';
  artwork.decoding = 'async';
  sprite.append(artwork);
  const impact = document.createElement('div'); impact.className = 'impact-ring';
  enemy.append(portrait, name, hp, shadow, sprite, impact);
  updateLiveEnemy(enemy, monster, index, true);
  return enemy;
}

function updateLiveEnemy(enemy, monster, index, resetMotion = false) {
  const named = monster.rarity === 'elite' || monster.rarity === 'rare';
  enemy.classList.toggle('enemy--named', named);
  enemy.classList.toggle('enemy--normal', !named);
  enemy.dataset.monsterId = monster.id;
  const title = enemy.querySelector('.enemy-name b');
  const type = enemy.querySelector('.enemy-name span');
  if (title.textContent !== monster.name) title.textContent = monster.name;
  type.textContent = named ? '네임드 몬스터' : '일반 몬스터';
  enemy.querySelector('.portrait-bubble span').textContent = named ? '네임드' : '일반';
  const portrait = enemy.querySelector('.portrait-bubble img');
  if (monster.portrait && portrait.src !== monster.portrait) portrait.src = monster.portrait;
  else if (!portrait.src) portrait.src = '../assets/placeholders/monster-portrait-pixel-tall.svg';
  const artwork = enemy.querySelector('.enemy-art');
  if (monster.portrait) {
    if (artwork.getAttribute('src') !== monster.portrait) artwork.src = monster.portrait;
    artwork.hidden = false;
  } else {
    artwork.removeAttribute('src');
    artwork.hidden = true;
  }
  const hp = Number.isFinite(monster.hp) ? Math.max(0, Math.min(100, monster.hp)) : null;
  const fill = enemy.querySelector('.hp-fill');
  const value = enemy.querySelector('.enemy-hp span');
  fill.style.width = `${hp ?? 100}%`;
  value.textContent = hp === null ? 'HP —' : `HP ${hp}%`;
  enemy.classList.toggle('enemy--hp-warning', hp !== null && hp <= 50 && hp > 30);
  enemy.classList.toggle('enemy--hp-critical', hp !== null && hp <= 30);
  enemy.classList.toggle('dead', Boolean(monster.defeated) || hp === 0);
  enemy.style.setProperty('--spawn-x', `${Math.min(98, 74 + index * 5)}%`);
  enemy.style.setProperty('--approach-end', `${Math.min(78, 42 + index * 5)}%`);
  enemy.style.setProperty('--approach-delay', `${Math.min(index * 0.16, 1.2)}s`);
  const signature = `${monster.name}|${monster.rarity}`;
  if (resetMotion || enemy.dataset.signature !== signature) {
    enemy.dataset.signature = signature;
    enemy.style.animation = 'none';
    void enemy.offsetWidth;
    enemy.style.removeProperty('animation');
  }
}

function renderMonsters(monsters, round) {
  const resetMotion = round > 0 && round !== lastRound;
  const incoming = new Set(monsters.map(monster => monster.id));
  for (const [id, enemy] of liveMonsters) {
    if (!incoming.has(id)) { enemy.remove(); liveMonsters.delete(id); monsterPortraits.delete(id); }
  }
  monsters.forEach((monster, index) => {
    let enemy = liveMonsters.get(monster.id);
    if (!enemy) {
      enemy = createLiveEnemy(monster, index);
      liveMonsters.set(monster.id, enemy);
      enemyLane.append(enemy);
    }
    updateLiveEnemy(enemy, monster, index, resetMotion);
    if (monster.portrait) monsterPortraits.set(monster.id, monster.portrait);
  });
  lastRound = round || lastRound;
}

function resolveAssets(state) {
  if (state.player?.artKey) state.player.art = assets.get(state.player.artKey) || '';
  if (Array.isArray(state.monsters)) state.monsters.forEach(monster => {
    if (monster.portraitKey) monster.portrait = assets.get(monster.portraitKey) || '';
  });
  return state;
}

function applyLiveState(state) {
  resolveAssets(state);
  if (!liveMode) document.querySelectorAll('#enemy-named, #enemy-normal').forEach(node => node.remove());
  liveMode = true;
  app.classList.add('is-live');
  app.classList.toggle('player-turn', Boolean(state.playerTurn));
  document.querySelector('#mode-tag').textContent = state.battleActive ? '실제 전투 연결' : '전투 종료';
  document.querySelector('#state-dot').classList.toggle('state-dot--waiting', !state.battleActive);
  setText('#encounter-label', state.playerTurn ? '우리 턴 · 대기' : state.battleActive ? '자동 전투 · 몬스터 접근' : '전투 대기');
  setText('#round-label', state.round ? `라운드 ${state.round}${state.total ? ` / ${state.total}` : ''}` : (state.clock || '전투 대기'));
  setText('#stage-hint', state.playerTurn ? '우리 턴 · JPX 행동을 기다리는 중' : '몬스터가 천천히 다가오는 중');
  setText('.stage-heading b', state.battleType || '핸버스 전투');
  if (state.player?.name) setText('.hero-label strong', state.player.name);
  if (state.player?.art && heroArt.src !== state.player.art) heroArt.src = state.player.art;
  if (state.player?.art) heroArt.hidden = false;
  const details = document.querySelectorAll('.detail-cell b');
  if (details[0]) details[0].textContent = '실제 전투 상태';
  if (details[1]) details[1].textContent = state.battleType || 'HentaiVerse';
  if (details[2]) details[2].textContent = state.playerTurn ? '플레이어 행동 대기' : '몬스터 접근 중';
  if (state.clock) setText('#log-line', `전투 시계: ${state.clock} · JPX 입력 상태를 반영 중`);
  renderMonsters(Array.isArray(state.monsters) ? state.monsters : [], Number(state.round) || 0);
  if (state.completion) {
    resultModal.classList.add('is-open');
    resultModal.setAttribute('aria-hidden', 'false');
    setText('#result-title', /defeat|lose|패배/i.test(state.completion) ? '전투 종료' : '전투 결과');
    setText('#result-modal p', state.completion);
  } else if (liveMode) closeResult();
}

function showLiveDamage(event) {
  if (event.kind === 'player-action') {
    if (event.action === 'item') {
      setText('#log-line', '아이템 사용 · 실제 전투 로그 반영');
      return;
    }
    hero.classList.remove('attacking');
    void hero.offsetWidth;
    hero.classList.add('attacking');
    setTimeout(() => hero.classList.remove('attacking'), 320);
    return;
  }
  if (event.kind === 'player-hit') {
    hero.classList.add('hit');
    setTimeout(() => hero.classList.remove('hit'), 340);
    setText('#log-line', `피격 · ${Number(event.amount || 0).toLocaleString('ko-KR')} 피해`);
    return;
  }
  if (event.kind !== 'monster-hit') return;
  const enemy = liveMonsters.get(event.id);
  if (enemy) {
    enemy.classList.remove('hit');
    void enemy.offsetWidth;
    enemy.classList.add('hit');
    setTimeout(() => enemy.classList.remove('hit'), 380);
  }
  const damage = Number(String(event.amount || 0).replace(/,/g, ''));
  if (damage <= 0) return;
  const number = document.createElement('span');
  number.className = `damage-number ${event.action === 'magic' || event.action === 'physicalSkill' ? 'skill' : ''} ${event.critical ? 'critical' : ''}`;
  number.style.setProperty('--x', `${56 + Math.random() * 7}%`);
  number.style.setProperty('--y', `${stage.clientHeight * (0.42 + Math.random() * 0.05)}px`);
  number.textContent = `-${damage.toLocaleString('ko-KR')}`;
  damageLayer.append(number);
  number.addEventListener('animationend', () => number.remove(), { once:true });
  setText('#log-line', `${event.action === 'magic' || event.action === 'physicalSkill' ? '스킬' : '공격'} 적중 · ${damage.toLocaleString('ko-KR')} 피해`);
}

window.addEventListener('message', event => {
  if (event.source !== parent || !event.data || typeof event.data !== 'object') return;
  if (event.data.type === 'hv-side-scroll:asset' && typeof event.data.key === 'string') assets.set(event.data.key, String(event.data.src || ''));
  if (event.data.type === 'hv-side-scroll:state') applyLiveState(event.data);
  if (event.data.type === 'hv-side-scroll:events' && Array.isArray(event.data.events))
    event.data.events.forEach(showLiveDamage);
});
parent.postMessage({ type:'hv-side-scroll:ready' }, '*');
