// ==UserScript==
// @name         HentaiVerse Side Scroll
// @name:ko      핸버스 횡스크롤
// @namespace    local.hentaiverse.side-scroll
// @version      0.16.67
// @description  HentaiVerse 전투를 메이플·슬더슬 느낌의 횡스크롤 화면으로 바로 보여 줍니다
// @updateURL    https://raw.githubusercontent.com/Veylithra/hentaiverse-side-scroll/main/dist/HentaiVerse-Side-Scroll.user.js
// @downloadURL  https://raw.githubusercontent.com/Veylithra/hentaiverse-side-scroll/main/dist/HentaiVerse-Side-Scroll.user.js
// @license      MIT
// @match        https://hentaiverse.org/*
// @match        https://*.hentaiverse.org/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  if (window.__hentaiVerseSideScroll) return;
  window.__hentaiVerseSideScroll = true;

  const UI_DOCUMENT = __HVS_UI_DOCUMENT__;
  // 캐릭터 그림은 스크립트 밖(GitHub의 dist/packs/hero/<스타일>/<직업>.json)에 두고, 첫 실행에 모두 받아 브라우저에 보관한다(0.16.0)
  const HERO_INDEX = __HVS_HERO_INDEX__; // { 스타일: { 직업: { n:프레임 수, h:내용 지문, kb } } }
  const HERO_PACKS = Object.fromEntries(Object.entries(HERO_INDEX).map(([st, jobs]) => [st, Object.fromEntries(Object.keys(jobs).map(j => [j, true]))]));
  const PACK_BASE = 'https://raw.githubusercontent.com/Veylithra/hentaiverse-side-scroll/main/dist/packs/hero/';
  const HERO_STYLES = [['mob','모브'],['hanrorong','핸로롱'],['subculture','서브컬처']];
  const HERO_JOB_ORDER = ['saint','dark-witch','fire-mage','lightning-mage','ice-mage','wind-mage','shield-knight','katana-warrior','dagger-rogue','mace-warrior'];
  const JOB_LABELS = { 'fire-mage':'불 마법사', 'lightning-mage':'전기 마법사', 'wind-mage':'바람 마법사', 'dark-witch':'암흑 마녀', 'ice-mage':'얼음 마법사', 'saint':'성녀',
    'shield-knight':'검방 전사', 'katana-warrior':'양손 카타나 전사', 'dagger-rogue':'쌍수 단검 도적', 'mace-warrior':'양손 메이스 전사' };
  // 몬스터·맵(배경+음악)·효과음은 dist/packs/assets/<이름>.json 으로 나눠 두고, 처음 한 번 받아 IndexedDB 'hvss-assets'에 보관한다(0.16.48)
  const ASSET_INDEX = __HVS_ASSET_INDEX__; // { 이름: { cat:'core'|'map'|'sfx', label, h:지문, kb } }
  const ASSET_BASE = 'https://raw.githubusercontent.com/Veylithra/hentaiverse-side-scroll/main/dist/packs/assets/';
  const MAP_IDS = __HVS_MAP_IDS__;
  const HERO_SIZE = __HVS_HERO_SIZE__;
  const MONSTER_PORTRAITS = __HVS_MONSTER_PORTRAITS__;
  const SYSTEM_MONSTER_PORTRAITS = __HVS_SYSTEM_MONSTER_PORTRAITS__;
  const NAMED = __HVS_NAMED__; // 네임드 33종: { art:{key:src}, icon:{key:src}, meta:{key:{size:'S'|'M'|'L', aspect}} }
  const CARD_ART = __HVS_CARD_ART__; // 오른쪽 몬스터 목록에 쓰는 원래 핸버스 그래픽 초상
  // 일반 서버와 이세계 서버를 따로 다룬다 (설정·표시 분리)
  const REALM = /^\/isekai(?:\/|$)/i.test(location.pathname) ? 'isekai' : 'persistent';
  const REALM_LABEL = REALM === 'isekai' ? '이세계 서버' : '일반 서버';
  const SETTINGS_KEY = `hvss-settings-v1:${REALM}`;
  const gameStyleProperties = ['position','inset','top','right','bottom','left','float','grid-column','grid-row','order','width','height','min-height','max-height','max-width','margin','z-index','transform','overflow'];
  const settings = readSettings();
  let overlay, frame, jpxBar, timer, latestState, previousLogRows = [], activeWidget, widgetHome;
  let pageObserver, syncQueued = false, lastPostedSignature = '', lastHp = new Map(), hpDrop = new Map();
  let sentAssets = new Set(), shownRound = 0, shownTotal = 0, lastSoundRound = 0;
  const ORDINARY_KEYS = Object.keys(MONSTER_PORTRAITS.ordinary);
  const roundPattern = /(?:Round|라운드)\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/i;
  let audioContext;

  function readSettings() {
    const clamp=(v,lo,hi,d)=>Number.isFinite(+v)?Math.min(hi,Math.max(lo,+v)):d;
    const style=v=>HERO_PACKS[v]?v:'mob';
    try { const o=JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); return { sound:o.sound !== false, monsterScale:clamp(o.monsterScale,.5,3,1), heroScale:clamp(o.heroScale,.5,2,1), heroStyle:style(o.heroStyle), heroChar:typeof o.heroChar==='string'?o.heroChar:'auto', quality:o.quality==='performance'?'performance':'quality', soundPack:typeof o.soundPack==='string'?o.soundPack:'', hitVoice:o.hitVoice!==false, map:o.map==='auto'||MAP_IDS.includes(o.map)?o.map:'auto', bgm:clamp(o.bgm,0,1,.5), autoMap:MAP_IDS.includes(o.autoMap)?o.autoMap:MAP_IDS[0], autoMapRound:Number(o.autoMapRound)||0, keepMain:typeof o.keepMain==='string'?o.keepMain:'', keepSub:typeof o.keepSub==='string'?o.keepSub:'', keepExtra:Array.isArray(o.keepExtra)?o.keepExtra.filter(j=>typeof j==='string'):[], skipPacks:Array.isArray(o.skipPacks)?o.skipPacks.filter(n=>ASSET_INDEX[n]&&ASSET_INDEX[n].cat!=='core'):[] }; }
    catch { return { sound:true, monsterScale:1, heroScale:1, heroStyle:'mob', heroChar:'auto', quality:'quality', soundPack:'', hitVoice:true, map:'auto', bgm:.5, autoMap:MAP_IDS[0], autoMapRound:0, keepMain:'', keepSub:'', keepExtra:[], skipPacks:[] }; }
  }
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {} }
  function ensureAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioContext || audioContext.state === 'closed') audioContext = new Ctx();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  }
  // 소리는 전투 화면(iframe)에서 낸다. 사용자가 그 화면을 누르면 브라우저가 소리를 허용하기 때문.
  function sfx(name, opts = {}) {
    if (!settings.sound) return;
    post('sfx', { name, delay: opts.delay || 0, heavy: Boolean(opts.heavy) });
  }
  // 속성: 피해 종류 단어나 주문 이름으로 판단 (fire·cold·elec·wind·holy·dark, 그 밖은 물리)
  function elementOf(text) {
    const t = String(text || '').toLowerCase();
    if (/fire|fiery|flame|inferno|burn|loki/.test(t)) return 'fire';
    if (/cold|ice|frost|freez|blizzard|fimbul/.test(t)) return 'cold';
    if (/elec|lightning|thunder|shock|spark|thor/.test(t)) return 'elec';
    if (/wind|gale|storm|downburst|njord|air/.test(t)) return 'wind';
    if (/holy|smite|banish|paradise|divine/.test(t)) return 'holy';
    if (/dark|corrupt|disintegrat|ragnarok|void|soul/.test(t)) return 'dark';
    return 'phys';
  }
  // 주문 이름으로 속성을 모를 때는 지금 캐릭터 직업의 속성으로 본다
  const JOB_ELEMENT = { saint:'holy', 'fire-mage':'fire', 'lightning-mage':'elec', 'wind-mage':'wind', 'dark-witch':'dark', 'ice-mage':'cold' };
  let lastSpellElement = '';
  // 내가 실제로 쓴 공격 마법의 속성을 세어 둔다(0.15.36). JPX 전투 스타일이 'Staff'·'1H Mage'처럼
  // 속성 없이 나오면, 가장 많이 쓴 속성의 마법사로 그린다(불→불 마법사, 번개→전기 마법사 …).
  const SPELL_KEY = `hvss-spell-el:${REALM}`;
  const spellCounts = (() => { try { return JSON.parse(localStorage.getItem(SPELL_KEY) || '{}') || {}; } catch { return {}; } })();
  function recordSpell(text) {
    const e = elementOf(text);
    if (e === 'phys') return;
    for (const k of Object.keys(spellCounts)) spellCounts[k] *= .97;   // 예전 기록은 서서히 잊는다(주력 속성을 바꾸면 따라감)
    spellCounts[e] = (spellCounts[e] || 0) + 1;
    try { localStorage.setItem(SPELL_KEY, JSON.stringify(spellCounts)); } catch {}
  }
  const ELEMENT_JOB = { fire:'fire-mage', elec:'lightning-mage', wind:'wind-mage', cold:'ice-mage', dark:'dark-witch', holy:'saint' };
  function mainSpellJob() {
    let best = '', n = 0;
    for (const [k, v] of Object.entries(spellCounts)) if (v > n) { best = k; n = v; }
    return n >= 1.5 ? ELEMENT_JOB[best] : '';
  }
  function spellElement(text) {
    const el = elementOf(text);
    if (el !== 'phys') return el;
    let job = ''; try { job = heroChoice().id; } catch (_) {}
    return JOB_ELEMENT[job] || 'phys';
  }
  function playCombatTone(kind, element = '') {
    const heavy = /crush|slam|smash|slash|pierc|blunt|physical|melee/i.test(element);
    if (kind === 'magic') sfx('cast');
    else if (kind === 'skill' || kind === 'normal') sfx('swing');
    else if (kind === 'incoming') sfx('hurt');
    else sfx('hit', { heavy });
  }
  function gameCards() {
    return [...(document.querySelector('#battle_right')?.querySelectorAll('.btm1[id^="mkey_"]') || [])];
  }
  function nativeMonsterName(card) {
    const label = card.querySelector('.btm3 > div');
    return label
      ? [...label.childNodes].filter(node => node.dataset?.field !== 'monTrAtkPl').map(node => node.textContent).join('').trim()
      : card.querySelector('.btm2')?.textContent.trim() || card.id;
  }
  function readHp(card) {
    const borders = card.querySelectorAll('img[src*="nbarfg."]');
    const fill = card.querySelector('img[src*="nbargreen."]') ||
      [...card.querySelectorAll('img[src*="nbar"]')].find(image => /\/nbargreen\./i.test(image.src));
    const maxWidth = Number.parseFloat(borders[0]?.style.width || borders[0]?.getAttribute('width'));
    const width = Number.parseFloat(fill?.style.width || fill?.getAttribute('width'));
    return Number.isFinite(width) ? Math.max(0, Math.min(100, Math.round(width / (maxWidth > 0 ? maxWidth : 120) * 100))) : null;
  }
  // 쓰러진 몬스터: 체력바(초록)가 0이거나, 전투 그래픽 표시가 있거나, 카드가 흐려지고(인라인 opacity) 체력도 읽히지 않을 때만.
  // 신호 하나만으로 판단하면 살아 있는 몬스터가 투명해지는 문제가 있어 보수적으로 본다.
  function isDefeated(card) {
    if (card.classList.contains('hv-battle-defeated')) return true;
    if (card.querySelector('img[src*="nbardead"]')) return true;
    const hp = readHp(card);
    if (hp === 0) return true;
    const op = Number.parseFloat(card.style.opacity);
    return hp === null && op > 0 && op < .6;
  }
  // 일반 몬스터 그림: 크기별 출현 확률 소형 35% · 중형 60% · 대형 5% (같은 몬스터는 항상 같은 그림)
  const ORDINARY_POOLS = (() => {
    const pools = { S:[], M:[], L:[] };
    for (const k of ORDINARY_KEYS) (pools[NAMED.gmeta?.[k]?.size] || pools.M).push(k);
    return pools;
  })();
  function pickOrdinary(seed) {
    const roll = stableHash(`${seed}:size`) % 100;
    let pool = roll < 35 ? ORDINARY_POOLS.S : roll < 95 ? ORDINARY_POOLS.M : ORDINARY_POOLS.L;
    if (!pool.length) pool = ORDINARY_KEYS;
    return pool[stableHash(seed) % pool.length];
  }
  function stableHash(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return hash >>> 0;
  }
  // 같은 몬스터(MID, 없으면 이름)는 어느 칸에 나와도 항상 같은 그림을 쓴다.
  // 진짜 네임드(시스템 몬스터)의 MID와 공식 이름. MID가 맞고 이름도 맞을 때만 네임드로 본다.
  // 같은 이름으로 만든 일반(몬스터 랩) 몬스터는 MID가 달라서 네임드 그림이 나오지 않는다.
  const SYSTEM_NAMES = { 16:'Manbearpig', 17:'White Bunneh', 18:'Mithra', 19:'Dalek', 20:'Konata', 21:'Mikuru Asahina', 22:'Ryouko Asakura', 23:'Yuki Nagato',
    24:'Real Life', 27:'Skuld', 28:'Urd', 29:'Verdandi', 30:'Yggdrasil', 31:'Invisible Pink Unicorn', 32:'Flying Spaghetti Monster',
    8223:'Rhaegal', 8224:'Viserion', 8225:'Drogon', 154404:'Fluttershy', 261394:'Gummy', 261395:'Rainbow Dash', 261396:'Twilight Sparkle',
    261397:'Rarity', 261398:'Applejack', 261399:'Pinkie Pie', 261400:'Angel Bunny', 261793:'Spike',
    262405:'Recycled Boss Rush', 262406:'Bottomless Dungeon', 262407:'New Game+', 262408:'Achievement Grind', 262409:'Time Trial Mode', 262410:'Hardcore Mode' };
  const plainName = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  function isRealSystem(mid, name) {
    const official = SYSTEM_NAMES[mid];
    if (!official) return false;
    const a = plainName(name), b = plainName(official);
    return !a || a === b || a.includes(b) || b.includes(a);
  }
  // 0.16.43: HV Monster Database 스크립트(window.HVMonsterDB)가 깔려 있으면 일반 몬스터의 실제 종족(Beast·Undead 등)으로 그림을 고른다.
  // 없으면 예전처럼 이름으로 고정 랜덤. 한 번 알아낸 종족은 이름별로 기억해서 그림이 중간에 바뀌지 않게 한다.
  const dbClassByName = (() => { try { return new Map(JSON.parse(sessionStorage.getItem('hvss-dbclass') || '[]')); } catch { return new Map(); } })();
  function monsterDbClasses(){
    let info=null;
    try { const db=window.HVMonsterDB; if(db && typeof db.getCurrentMonstersInformation==='function') info=db.getCurrentMonstersInformation(); } catch {}
    return info && typeof info==='object' ? info : null;
  }
  function dbClassFor(info, id, name){
    const key=String(name||'').toLowerCase();
    if(key && dbClassByName.has(key)) return dbClassByName.get(key);
    const cls=String(info?.[id]?.monsterClass||'').toLowerCase();
    if(!cls || !MONSTER_PORTRAITS.ordinary[cls]) return '';
    if(key){ dbClassByName.set(key,cls); try{ sessionStorage.setItem('hvss-dbclass',JSON.stringify([...dbClassByName].slice(-300))); }catch{} }
    return cls;
  }
  function portraitFor(mid, name, dbClass = '') {
    const systemKey = (Number.isFinite(mid) && isRealSystem(mid, name) && SYSTEM_MONSTER_PORTRAITS[String(mid)]) || '';
    const rarity = systemKey ? (systemKey.startsWith('rare-') ? 'rare' : 'elite') : 'normal';
    if (!ORDINARY_KEYS.length) return { key:'', rarity, card:'' };
    // 네임드도 같은 스프라이트 세트를 쓰고, 화면에서 금색 오라와 큰 크기로 구분한다
    // 일반 몬스터 그림은 이름으로만 고른다: MID를 늦게 알아내도 그림·크기가 중간에 바뀌지 않게(0.15.4)
    const seed = String(name || '').toLowerCase() || (Number.isFinite(mid) ? String(mid) : '');
    const ordinary = dbClass && MONSTER_PORTRAITS.ordinary[dbClass] ? dbClass : pickOrdinary(seed);
    if (systemKey && NAMED.art[systemKey]) {
      const meta = NAMED.meta[systemKey] || {};
      return { key:`named:${systemKey}`, rarity, card: NAMED.icon[systemKey] ? `named-icon:${systemKey}` : `card-elite:${systemKey}`, sizeClass: meta.size || 'M', aspect: meta.aspect || 1 };
    }
    const card = systemKey && CARD_ART.elite[systemKey] ? `card-elite:${systemKey}` : CARD_ART.normal[ordinary] ? `card-normal:${ordinary}` : '';
    const gm = NAMED.gmeta?.[ordinary];
    return { key:`ordinary:${ordinary}`, rarity, card, sizeClass: gm?.size || '', aspect: gm?.aspect || 0 };
  }
  function assetSource(key) {
    if (key.startsWith('hero:')) { const [, st, ch, i] = key.split(':'); return heroFrames(st, ch)?.[+i] || ''; }
    const [group, name] = key.split(':');
    if (group === 'named') return packRef(NAMED.art[name]);
    if (group === 'named-icon') return packRef(NAMED.icon[name]);
    if (group === 'card-elite') return packRef(CARD_ART.elite[name]);
    if (group === 'card-normal') return packRef(CARD_ART.normal[name]);
    return packRef((group === 'elite' ? MONSTER_PORTRAITS.elite : MONSTER_PORTRAITS.ordinary)[name]);
  }
  // 큰 이미지 문자열은 iframe마다 한 번만 보낸다. 이후 상태에는 키만 담는다.
  function sendAsset(key) {
    if (!key || sentAssets.has(key) || !frame?.contentWindow) return;
    const src = assetSource(key);
    if (!src) return;
    sentAssets.add(key);
    post('asset', { key, src });
  }
  // 맵: 자동이면 새 전투가 시작될 때마다 직전과 다른 맵을 고른다(라운드 사이 새로고침에도 유지)
  function mapNow(round) {
    const maps = usableMaps();
    if (settings.map && settings.map !== 'auto' && maps.includes(settings.map)) return settings.map;
    if (!maps.includes(settings.autoMap)) settings.autoMap = maps[0];
    if (round && (round < settings.autoMapRound || (round === 1 && settings.autoMapRound !== 1))) {
      const pool = maps.length > 1 ? maps.filter(m => m !== settings.autoMap) : maps;
      settings.autoMap = pool[Math.floor(Math.random() * pool.length)];
    }
    if (round && round !== settings.autoMapRound) { settings.autoMapRound = round; saveSettings(); }
    return settings.autoMap || maps[0];
  }
  function readRound(rows) {
    const battle = document.querySelector('#battle_main') || document.querySelector('#battle_right');
    const text = battle ? [...pageTextNodes(battle)].map(node => node.data).join(' ') : '';
    const raw = roundPattern.exec(text) || rows.map(({line}) => roundPattern.exec(line)).find(Boolean);
    if (raw && Number(raw[1]) > 0 && Number(raw[1]) <= Number(raw[2])) { shownRound = Number(raw[1]); shownTotal = Number(raw[2]); }
    return { round:shownRound, total:shownTotal };
  }
  // 플레이어 체력·마나·스피릿 (헨버스 전투 그래픽의 읽기 방식을 단순화)
  // ── JPX 전투 스타일 → 직업 (핸버스 전투 그래픽과 같은 규칙) ──
  let legacyStyleRow, lastStyleSearch = -Infinity;
  // 0.16.46: JPX 언어팩(중국어·일본어) 표기도 인정
  const visibleStyle = /(?:(?:Battle|Fighting)\s*style|전투\s*(?:스타일|방식)|(?:战斗|戰鬥)\s*(?:风格|風格|方式|模式|样式|樣式)|戦闘\s*(?:スタイル|方式)|バトル\s*スタイル)\s*[:：]\s*([^\r\n]+)/i;
  function readJpxStyle() {
    const row = document.querySelector('[data-row-id="battleStyle"]') ?? document.querySelector('[data-row-id="battleMode"]') ??
      [...document.querySelectorAll('.jpx-widget-info-row')].find(item => /^(?:(?:battle|fighting)\s*)?style$/i.test(item.querySelector('.jpx-widget-info-label')?.textContent.trim() ?? '') || /(?:Battle|Fighting)\s*style|전투\s*(?:스타일|방식)|(?:战斗|戰鬥)\s*(?:风格|風格|方式|模式|样式|樣式)|戦闘\s*(?:スタイル|方式)|バトル\s*スタイル/i.test(item.querySelector('.jpx-widget-info-label')?.textContent ?? ''));
    if (row) { const v = row.querySelector('.jpx-widget-info-value')?.textContent.trim() || visibleStyle.exec(row.textContent)?.[1]?.trim(); if (v) return v; }
    // 0.16.27: JPX 위젯(#ctrl-widget)은 'Active…\nReady next…\nBattle style: One-Handed…'가 한 글 덩어리라 줄 단위로 찾는다
    const ctrl = document.querySelector('#ctrl-widget');
    if (ctrl) { const v = visibleStyle.exec(ctrl.textContent || '')?.[1]?.trim(); if (v && v !== '-') return v; }
    if (!legacyStyleRow?.isConnected && performance.now() - lastStyleSearch >= 1000) {
      lastStyleSearch = performance.now();
      const roots = textRoots();
      outer: for (const root of roots) {
        for (const node of pageTextNodes(root)) {
          if (!/(?:^|\n)\s*(?:(?:Battle|Fighting)\s*style|전투\s*(?:스타일|방식)|(?:战斗|戰鬥)\s*(?:风格|風格|方式|模式|样式|樣式)|戦闘\s*(?:スタイル|方式)|バトル\s*スタイル)\s*[:：]/i.test(node.data.trim())) continue;
          if (node.parentElement?.closest('#textlog, script, style')) continue;
          legacyStyleRow = [node.parentElement, node.parentElement?.parentElement].find(c => c?.textContent.length < 400 && visibleStyle.test(c.textContent));
          if (legacyStyleRow) break outer;
        }
      }
    }
    return legacyStyleRow?.isConnected ? visibleStyle.exec(legacyStyleRow.textContent)?.[1]?.trim() : undefined;
  }
  const weaponKey = `hvss-weapon:${REALM}`;
  function readTwoHandedWeapon() {
    const set = document.querySelector('#eqsb > .eqb');
    if (set) {
      const w = set.textContent;
      const fam = /\bmace\b|메이스/i.test(w) ? 'mace-warrior' : /\b(?:katana|longsword|estoc|scythe|swordchucks)\b|카타나|양손검/i.test(w) ? 'katana-warrior' : '';
      try { sessionStorage.setItem(weaponKey, fam); } catch {}
      return fam;
    }
    try { return sessionStorage.getItem(weaponKey); } catch {}
  }
  function jobForStyle(style) {
    if (!style) return;
    const n = String(style).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/[^a-z0-9가-힣\u3040-\u30ff\u4e00-\u9fff]+/gi, ' ').trim().toLowerCase().replace(/\s+/g, ' ')
      .replace(/\b(?:general|arena|encounter|colosseum|battle\s*1000|item|tower|grindfest)\b/g, ' ').trim().replace(/\s+/g, ' ');
    if (/\b(?:mage|wizard|staff)\b|마법사|스태프|지팡이|法师|法師|魔法|魔導|魔术|魔術|メイジ|法杖|杖/i.test(n)) {
      if (/\b(?:holy|divine)\b|신성|성속성|神圣|神聖|圣|聖/i.test(n)) return 'saint';
      if (/\b(?:dark|darkness|shadow)\b|암흑|어둠|黑暗|暗黑|暗|闇/i.test(n)) return 'dark-witch';
      if (/\b(?:fire|flame|fiery)\b|화염|불속성|火|炎/i.test(n)) return 'fire-mage';
      if (/\b(?:electric|elec|lightning|thunder)\b|전기|번개|雷|电|電/i.test(n)) return 'lightning-mage';
      if (/\b(?:wind|air|aero)\b|바람|风|風/i.test(n)) return 'wind-mage';
      if (/\b(?:cold|ice|frost)\b|냉기|얼음|冰|冷|氷/i.test(n)) return 'ice-mage';
      return mainSpellJob() || 'saint';
    }
    if (/^(?:one handed|1h)(?: mage)?$/.test(n)) return n === 'one handed' ? 'shield-knight' : (mainSpellJob() || 'saint');
    if (/^(?:two handed|2h)(?: mage)?$/.test(n)) return n === 'two handed' ? (readTwoHandedWeapon() || 'katana-warrior') : (mainSpellJob() || 'saint');
    if (/^(?:dual wield(?:ing)?|dw)(?: mage)?$/.test(n)) return /^dual wield/.test(n) ? 'dagger-rogue' : (mainSpellJob() || 'saint');
    if (/^(?:niten ichiryu|ni)(?: mage)?$/.test(n)) return n === 'niten ichiryu' ? 'katana-warrior' : (mainSpellJob() || 'saint');
    if (/\bmace\b|메이스|锤|錘|鎚|メイス/i.test(n)) return 'mace-warrior';
    if (/二天一流/.test(n)) return 'katana-warrior';
    if (/二刀|双持|雙持|双刀|雙刀|二刀流/.test(n)) return 'dagger-rogue';
    if (/\bkatana\b|카타나|이천일류|太刀|刀/i.test(n)) return 'katana-warrior';
    if (/\b(?:one handed|1h)\b|\bshield\b|한손|검방|单手|單手|片手|盾/i.test(n)) return 'shield-knight';
    if (/\b(?:two handed|2h)\b|양손|双手|雙手|両手/i.test(n)) return readTwoHandedWeapon() || 'katana-warrior';
    if (/\b(?:dual|이도류|쌍수)\b/i.test(n)) return 'dagger-rogue';
    if (/\bunarmed\b|맨손|空手|徒手|素手|无武器|無武器/i.test(n)) return mainSpellJob() || 'saint';
  }

  // The cache manifest belongs to this script only. Voice files and settings are separate.
  const resourceText = __HVS_RESOURCE_TEXT__;
  const pauseKey = 'hvss-downloads-paused';
  const readyKey=pauseKey+'-ready:'+REALM;
  function manifest() { return files.filter(wanted).map(f=>f.id+':'+f.meta.h).join('|'); }
  const cached = new Map(), stored = new Set();
  let sentPacks = new Set(), busy = '', notice = '', started = false, paused = false;
  const packNames = cat => Object.keys(ASSET_INDEX).filter(n=>ASSET_INDEX[n].cat===cat);
  function usableMaps(){ const m=MAP_IDS.filter(id=>!settings.skipPacks.includes('map-'+id)); return m.length?m:[MAP_IDS[0]]; }
  function usableSfx(){ const s=packNames('sfx').filter(n=>!settings.skipPacks.includes(n)); return s.length?s:packNames('sfx').slice(-1); }
  function currentSfx(){ const list=usableSfx(), want='sfx-'+settings.soundPack; return list.includes(want)?want:(list.includes('sfx-v2')?'sfx-v2':list[list.length-1]); }
  const files = Object.entries(ASSET_INDEX).map(([id,meta])=>({
    id, meta, db:'hvss-assets', key:id, url:ASSET_BASE+id+'.json', field:'d'
  }));
  for (const [style,jobs] of Object.entries(HERO_INDEX)) {
    for (const [job,meta] of Object.entries(jobs)) {
      const key=style+'/'+job;
      files.push({id:key,job,meta,db:'hvss-hero',key,url:PACK_BASE+key+'.json',field:'frames'});
    }
  }
  function keptJobs() {
    const main=settings.keepMain;
    if (!HERO_JOB_ORDER.includes(main)) return null;
    return [...new Set([main,settings.keepSub,...settings.keepExtra].filter(j=>HERO_JOB_ORDER.includes(j)))];
  }
  function heroFrames(style,job) { return cached.get(style+'/'+job); }
  function packRef(v) {
    if (typeof v!=='string' || v[0]!=='@') return v||'';
    const i=v.indexOf('/');
    return cached.get(v.slice(1,i))?.[v.slice(i+1)] || '';
  }
  function wanted(file) {
    if (file.job) return keptJobs()?.includes(file.job) ?? true;
    return !settings.skipPacks.includes(file.id);
  }
  function sendPacks(map) {
    if (!frame?.contentWindow) return;
    for (const name of ['map-'+map, currentSfx()]) {
      const data=cached.get(name);
      if (!data || sentPacks.has(name)) continue;
      sentPacks.add(name);

      post('pack',{name,data});
    }
  }

  // Resolve writes only after commit, so quota failures never count as saved files.
  function transact(name, mode, run) {
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open(name,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('p');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        try {
          const tx=db.transaction('p',mode);
          tx.onabort=()=>reject(tx.error || new Error('Cache transaction aborted'));
          const result=run(tx.objectStore('p'));
          tx.oncomplete=()=>resolve(result?.result);
        } catch(err) { reject(err); }
        finally { db.close(); }
      };
    });
  }
  function verify(file,data) {
    if (!data || typeof data!=='object') return false;
    if (file.job) return Array.isArray(data) && data.length===file.meta.n;
    if (file.meta.cat==='sfx') return !!data.files && Object.keys(data.files).length>0;
    if (file.meta.cat==='map') return !!(data.bgm || data.hall || data.stage);
    return Object.keys(data).length>0;
  }
  async function download(file) {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30000);
    async function get(url) {
      const r=await fetch(url+'?v='+file.meta.h,{cache:'no-store',priority:file.id==='monsters'||file.id===latestState?.player?.style+'/'+latestState?.player?.char?'high':'low',signal:controller.signal});
      if (!r.ok) throw new Error('HTTP '+r.status);
      return r;
    }
    try {

      return await (await get(file.url)).json();
    } finally { clearTimeout(timeout); }
  }
  function publish(file,data) {
    cached.set(file.id,data);
    if (!uiReady) return;
    const p=latestState?.player;
    if (file.id==='monsters' || file.id===p?.style+'/'+p?.char) scheduleSync();
    else if (!file.job) sendPacks(latestState?.map);
  }
  async function prepare(file) {
    const {id,db,key,field,meta}=file;
    let record;
    try { record=await transact(db,'readonly',s=>s.get(key)); } catch {}
    if (record?.h===meta.h && verify(file,record[field])) {
      publish(file,record[field]);
    } else {
      const data=await download(file);
      if (!verify(file,data)) throw new Error('Invalid resource '+id);
      publish(file,data);
      await transact(db,'readwrite',s=>s.put({h:meta.h,kb:meta.kb,[field]:data},key));
    }
    stored.add(id);
  }
  async function prune(all) {
    for (const db of new Set(files.map(f=>f.db))) {
      const keep=new Set(files.filter(f=>f.db===db && wanted(f)).map(f=>f.key));
      await transact(db,'readwrite',store=>{
        if (all) return store.clear();
        const req=store.getAllKeys();
        req.onsuccess=()=>{ for (const key of req.result) if (!keep.has(key)) store.delete(key); };
      });
      for (const f of files) if (f.db===db && (all || !keep.has(f.key))) {
        stored.delete(f.id);
        cached.delete(f.id);
        sentPacks.delete(f.id);
      }
    }
  }
  function selectPacks(skip) {
    const omitted=new Set(skip.filter(n=>ASSET_INDEX[n] && ASSET_INDEX[n].cat!=='core'));
    for (const cat of ['map','sfx']) {
      const names=packNames(cat);
      if (names.every(n=>omitted.has(n))) omitted.delete(names[0]);
    }
    settings.skipPacks=[...omitted];
    saveSettings();
  }
  async function runResources(action,selection) {
    if (busy || (paused && action==='keep')) return;
    started=true;
    notice='';
    busy=action==='clear'?resourceText.clean:resourceText.loading;
    scheduleSync();
    async function work() {
      if (action==='clear') {
        paused=true;
        localStorage.setItem(pauseKey,'1');
        await prune(true);
        if (frame?.isConnected) { uiReady=false; frame.srcdoc=UI_DOCUMENT; }
        return;
      }
      if (action==='auto') {
        try { paused=localStorage.getItem(pauseKey)==='1'; } catch {}
        if (paused) return;
      } else {
        localStorage.removeItem(pauseKey);
        paused=false;
      }
      if (action==='keep' || action==='reset') {
        const {main,sub,extra}=selection || {main:'',sub:'',extra:[]};
        if (action==='keep' && !HERO_JOB_ORDER.includes(main)) return;
        settings.keepMain=main;
        settings.keepSub=HERO_JOB_ORDER.includes(sub) && sub!==main ? sub : '';
        settings.keepExtra=[...new Set(extra)].filter(j=>HERO_JOB_ORDER.includes(j) && j!==main && j!==sub);
        sentAssets.clear();
      }
      if (action==='reset') selectPacks([]);
      if (action==='keep') selectPacks(selection.skip);
      let failed=0, done=0;
      try { await prune(false); } catch { notice=resourceText.storage; }
      const queue=files.filter(wanted);
      if (overlay) {
        const hero=heroChoice();
        const first=[hero.style+'/'+hero.id,'monsters',currentSfx(),'map-'+mapNow(shownRound)];
        const priority=f=>first.includes(f.id)?first.indexOf(f.id):first.length;
        queue.sort((a,b)=>priority(a)-priority(b));
      }
      const total=queue.length;
      async function worker() {
        while (queue.length) {
          const file=queue.shift();
          try { await prepare(file); }
          catch(err) {
            console.warn('Resource unavailable',file.id,err);
            if (cached.has(file.id)) notice=resourceText.storage;
            else failed++;
          }
          busy=resourceText.loading+' '+(++done)+'/'+total;
          if (uiReady) post('resource-progress',{busy});
        }
      }
      await Promise.all(Array.from({length:4},worker));
      if (failed) notice=resourceText.failed+' '+failed;
      try {
        if (!notice) localStorage.setItem(readyKey,manifest());
        else localStorage.removeItem(readyKey);
      } catch {}
    }
    try {
      if (navigator.locks) await navigator.locks.request(pauseKey,work);
      else await work();
    } catch(err) {
      console.warn('Resource storage',err);
      notice=resourceText.storage;
    } finally {
      busy='';
      sync();
    }
  }
  function resState() {
    const kb=files.reduce((n,f)=>n+(stored.has(f.id)?f.meta.kb:0),0);
    return {
      main:settings.keepMain,sub:settings.keepSub,extra:settings.keepExtra,
      jobs:HERO_JOB_ORDER.map(id=>({id,label:JOB_LABELS[id]||id})),
      count:stored.size,total:files.filter(wanted).length,mb:+(kb/1024).toFixed(1),
      busy,paused,notice:notice || (paused?resourceText.paused:''),
      packs:Object.entries(ASSET_INDEX).filter(([,m])=>m.cat!=='core').map(([name,m])=>({
        name,cat:m.cat,label:m.label||name,kb:m.kb,keep:!settings.skipPacks.includes(name),stored:stored.has(name)
      }))
    };
  }
  // 선택한 스타일에서 보여 줄 캐릭터: 수동 선택이 있으면 그것, 없으면 JPX 직업
  function heroChoice(styleText = readJpxStyle()) {
    const style = HERO_PACKS[settings.heroStyle] ? settings.heroStyle : 'mob';
    const pack = HERO_PACKS[style];
    let id = settings.heroChar !== 'auto' && pack[settings.heroChar] ? settings.heroChar : '';
    const job = jobForStyle(styleText) || mainSpellJob() || 'saint';
    // 서브컬처는 직업 그림을 우선하고, 없는 마법사 계열은 불법사로 대체합니다.
    if (!id) id = pack[job] ? job : style === 'subculture' ? (/mage|witch/.test(job) ? 'fire-mage' : 'saint') : Object.keys(pack)[0];
    // 리소스 정리로 지운 직업이면 메인 직업으로 보여 준다
    const keep = keptJobs();
    if (keep && !keep.includes(id)) id = pack[keep[0]] ? keep[0] : keep.find(j => pack[j]) || id;
    const count = HERO_INDEX[style][id].n;
    return { style, id, job, size: style === 'subculture' ? (HERO_SIZE[id] || 1) : 1, name: JOB_LABELS[id] || id, frames: Array.from({ length: count }, (_, i) => `hero:${style}:${id}:${i}`),
      options: HERO_STYLES.map(([k, label]) => ({ k, label, chars: [...new Set([...HERO_JOB_ORDER.filter(c => HERO_PACKS[k]?.[c]), ...Object.keys(HERO_PACKS[k] || {}).filter(c => !HERO_JOB_ORDER.includes(c))])].filter(c => !keep || keep.includes(c)).map(c => ({ id: c, label: JOB_LABELS[c] || c })) })) };
  }
  function readPlayerLevel(){
    const max=500;
    const nodes=[...document.querySelectorAll('#level,#player_level,#player-level,#charlevel,[data-player-level],[data-level],[id*="level" i],[class*="level" i]')].slice(0,80);
    let value=null, source=null;
    for(const node of nodes){
      const raw=[node.getAttribute('data-player-level'),node.getAttribute('data-level'),node.getAttribute('title'),node.getAttribute('aria-label'),node.textContent].filter(Boolean).join(' ');
      if(/monster\s*level|enemy\s*level|레벨\s*제한/i.test(raw)) continue;
      const match=/(?:player\s*)?(?:level|lvl|lv\.?|레벨)\s*[:.]?\s*(\d{1,3})\b/i.exec(raw);
      const plain=node.matches('#level,#player_level,#player-level,#charlevel,[data-player-level],[data-level]')&&/^\s*\d{1,3}\s*$/.test(raw)?raw.trim():'';
      const n=Number(match?.[1]||plain);
      if(Number.isInteger(n)&&n>=1&&n<=max){value=n;source=node;break;}
    }
    let ratio=null;
    if(source){
      const context=[source,...[source.parentElement,source.parentElement?.parentElement].filter(Boolean)];
      for(const root of context){
        const text=root.textContent||'';
        const pair=/([\d,]+)\s*\/\s*([\d,]+)/.exec(text);
        if(pair){const a=Number(pair[1].replace(/,/g,'')),b=Number(pair[2].replace(/,/g,''));if(b>0&&a<=b){ratio=a/b;break;}}
        for(const bar of [root,...root.querySelectorAll('[style*="width"],img[src*="exp" i],img[src*="xp" i]')]){
          const width=bar.style?.width||bar.getAttribute?.('width')||'';
          if(/%$/.test(width)){ratio=Math.max(0,Math.min(1,parseFloat(width)/100));break;}
          const w=bar.getBoundingClientRect?.().width||0, parent=bar.parentElement?.getBoundingClientRect?.().width||0;
          if(w>0&&parent>w&&w/parent<=1){ratio=w/parent;break;}
        }
        if(ratio!==null) break;
      }
    }
    return value===null?null:{value,max,ratio:value>=max?1:(ratio??0)};
  }
  function readVitals() {
    const pane=document.getElementById('pane_vitals');
    if(!pane) return {};
    const number=/^([\d,]+)(?:\s*\/\s*([\d,]+))?$/;
    const texts=['#dvrhd,#dvrhb,#vrhd,#vrhb','#dvrm,#vrm','#dvrs,#vrs'].map(sel=>pane.querySelector(sel)?.textContent.trim()||'');
    const bars=[
      [...pane.querySelectorAll('img[src]')].find(img=>/^(?:bar_?[a-z]?green|green)\.png$/i.test(img.src.split(/[?#]/,1)[0].split('/').pop())),
      pane.querySelector('img[src*="bar_blue"],img[src*="barblue"]'),
      pane.querySelector('img[src*="bar_red"],img[src*="barred"]'),
    ];
    const wide=Boolean(pane.querySelector('img[src*="bar_orange"]'));
    const full=wide?[414,414,414]:[496,207,207];
    const out=['hp','mp','sp'].map((key,i)=>{
      const text=number.test(texts[i])?texts[i]:'';
      const m=number.exec(text);
      let ratio=m?.[2]?Number(m[1].replace(/,/g,''))/Number(m[2].replace(/,/g,'')):undefined;
      if(!Number.isFinite(ratio)){
        const w=bars[i]?.style.width||bars[i]?.getAttribute('width')||'';
        if(/%$/.test(w)) ratio=parseFloat(w)/100; else if(/^\d+(?:\.\d+)?(?:px)?$/.test(w)) ratio=parseFloat(w)/full[i];
      }
      return [key,{text,ratio:Number.isFinite(ratio)?Math.max(0,Math.min(1,ratio)):null}];
    });
    return Object.fromEntries(out);
  }
  function readLogRows() {
    // 로그가 길어져도(라운드 누적) 최근 100줄만 읽는다: 전체 목록을 만들지 않는다
    const rows=document.querySelector('#textlog')?.rows || document.querySelector('#textlog')?.getElementsByTagName('tr') || [], out=[];
    for(let i=0;i<rows.length&&out.length<100;i++){ const row=rows[i]; out.push({row,line:row.textContent.trim().replace(/\s+/g,' ')}); }
    return out;
  }
  // MID 기억: 전투 로그의 "Spawned Monster" 줄은 싸우는 동안 밀려 사라지므로, 칸(A~)별 MID를 그 라운드 동안 기억한다.
  // 같은 칸에 다른 이름의 몬스터가 나오면(새 라운드) 기억을 버린다. 그래서 네임드가 도중에 일반으로 바뀌지 않는다.
  const MID_KEY = `hvss-mids:${REALM}`;
  const midCache = (() => { try { return new Map(JSON.parse(sessionStorage.getItem(MID_KEY) || '[]')); } catch { return new Map(); } })();
  const saveMids = () => { try { sessionStorage.setItem(MID_KEY, JSON.stringify([...midCache])); } catch {} };
  // 네임드가 나오는 곳(아레나·링 오브 블러드)에서는 MID를 못 읽어도 공식 이름이 정확히 같으면 네임드로 먼저 본다
  const SYSTEM_BY_NAME = new Map(Object.entries(SYSTEM_NAMES).map(([mid, n]) => [plainName(n), Number(mid)]));
  const namedArena = () => /[?&]ss=(ar|rb)\b/i.test(location.search);
  function resolveMid(slot, name, logged) {
    const key = plainName(name);
    if (Number.isFinite(logged)) {
      const prev = midCache.get(slot);
      if (!prev || prev.mid !== logged || prev.name !== key) { midCache.set(slot, { mid: logged, name: key }); saveMids(); }
      return logged;
    }
    const prev = midCache.get(slot);
    if (prev && (!key || prev.name === key)) return prev.mid;
    if (prev && key && prev.name !== key) { midCache.delete(slot); saveMids(); }
    if (namedArena() && SYSTEM_BY_NAME.has(key)) return SYSTEM_BY_NAME.get(key);
    return undefined;
  }
  function parseSpawnedMonsters(rows) {
    const spawned = new Map();
    for (const {line} of rows) {
      const match = /^Spawned Monster ([A-Z]):\s*MID=([\d,]+)/i.exec(line);
      if (match && !spawned.has(match[1].toUpperCase())) spawned.set(match[1].toUpperCase(), Number(match[2].replace(/,/g, '')));
    }
    return spawned;
  }
  // 전투 종료 창의 원래 '계속' 버튼(전투 마치기·다음 라운드)을 찾는다
  // 전투 결과 상자: 핸버스 CSS 기준 #btcp (클릭하면 다음 라운드/전투 종료로 진행)
  function visibleResultBox(){
    const box=document.getElementById('btcp');
    if(!box || !box.getClientRects().length || getComputedStyle(box).visibility!=='visible') return null;
    return box;
  }
  function completionControl() {
    const box=visibleResultBox();
    if(!box) return null;
    const src=[...box.querySelectorAll('img')].map(img=>img.getAttribute('src')||'').join(' ');
    const text=box.innerText||'';
    const next=/nextround|next round|continue|다음/i.test(src+' '+text) && !/finish|종료/i.test(src);
    return { target:box.closest('[onclick]')||box, kind:next?'next':'finish' };
  }
  let battleSeen=false;
  const RESULT_TEXT=/victorious|you win|you won|have won|defeated|you fled|battle (?:won|lost|victory|defeat)|승리|패배/i;
  function readCompletion(cardsNow){
    if(cardsNow) battleSeen=true;
    const box=battleSeen && visibleResultBox();
    if(!box) return '';
    const text=box.innerText.trim().replace(/\s+/g,' ').slice(0,240);
    return text || (RESULT_TEXT.test(text) ? text : '전투 종료');
  }
  function continueBattle() {
    const control=completionControl();
    // 다음 라운드면 화면을 그대로 두고, 전투가 끝나면 닫은 뒤 원래 버튼을 누른다
    if(control?.kind==='next'){ control.target.click(); return; }
    closeOverlay();
    if(control){ control.target.click(); return; }
    // 원래 버튼을 못 찾으면 이동하지 않고 화면만 닫아 원래 핸버스 화면을 보여 준다
  }
  // ── 원래 핸버스 조작 연결 ──
  const COMMANDS=[['attack',['attack']],['skill',['skillbook','spellbook','magic','spell','skills','skill']],['items',['items','item']],['spirit',['spirit']],['defend',['defend','defense']],['focus',['focus']]];
  function findCommand(aliases){
    // Use the native command even when a skin moves or hides the entire strip.
    // A disabled command must never fall through to an unrelated text match.
    for(const id of aliases){
      const key=document.getElementById('ckey_'+id);
      if(!key) continue;
      if(key.matches(':disabled,[disabled],[aria-disabled="true"],[inert]')) return null;
      const inner=key.matches('button,a,input,[onclick]') || key.onclick ? null :
        key.querySelector('button,input[type="button"],[onclick]');
      const control=inner||key;
      return control.matches(':disabled,[disabled],[aria-disabled="true"]') ? null : control;
    }
    const roots=[...document.querySelectorAll('#battle_left,#battle_main,#battle_right,[id^="battle_"]')];
    const scope=roots.length?roots:[document];
    const candidates=[...new Set(scope.flatMap(root=>[...root.querySelectorAll('[id^="ckey_"],[data-command],button,a,[role="button"],[onclick]')]))];
    const ranked=candidates.map(el=>{
      const pic=el.matches('img')?el:el.querySelector('img');
      const file=(pic?.getAttribute('src')||'').split(/[?#]/,1)[0].split('/').pop()?.replace(/\\.[^.]+$/,'').toLowerCase()||'';
      const id=el.id.toLowerCase().replace(/^ckey_/, '');
      const text=[el.getAttribute('data-command'),el.getAttribute('aria-label'),el.title,pic?.alt,el.textContent,el.getAttribute('onclick')].filter(Boolean).join(' ').toLowerCase();
      const term=aliases.map(a=>a.toLowerCase()).find(a=>new RegExp('(^|[^a-z])'+a+'($|[^a-z])','i').test(id+' '+file+' '+text));
      const visible=el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).display!=='none';
      if(!term||!visible||el.matches(':disabled,[aria-disabled="true"]')) return null;
      const exact=id===term||file===term||el.getAttribute('data-command')?.toLowerCase()===term;
      return {el,score:exact?100:10};
    }).filter(Boolean).sort((a,b)=>b.score-a.score);
    const found=ranked[0]?.el;
    return found?.closest('button,a,[role="button"],[onclick],[id^="ckey_"]')||found||null;
  }
  function readCommands(){
    return COMMANDS.map(([key,aliases])=>{
      const el=findCommand(aliases);
      const pic=el&&(el.matches('img')?el:el.querySelector('img'));
      return {key,available:Boolean(el),active:/[_-]a\.png(?:$|\?)/i.test(pic?.src||'')||el?.getAttribute('aria-pressed')==='true'};
    });
  }
  // A disabled slot can disappear between render and tap. Track the native element.
  const quickIds=new WeakMap();
  let nextQuickId=0;
  function quickSlots(){
    const pane=document.querySelector('#pane_quickbar, #quickbar');
    const slots=[...(pane||document).querySelectorAll('.btqs')];
    return slots.filter(slot=>!slot.matches('[hidden],[disabled],[aria-disabled="true"]')&&slot.style.display!=='none').map(slot=>{
      const pic=slot.querySelector('img.btqi')||slot.querySelector('img:not(.btqb)');
      const src=pic?.src||'';
      if(!quickIds.has(slot)) quickIds.set(slot,++nextQuickId);
      return {slot,id:quickIds.get(slot),src:/\/(?:b|blank|empty|transparent|spacer|clear)(?:[._-]|$)/i.test('/'+(pic?.getAttribute('src')||''))?'':src,title:slot.title||pic?.title||pic?.alt||''};
    }).filter(q=>q.src);
  }
  function clickNative(el){
    if(!el?.isConnected) return;
    const r=el.getBoundingClientRect(); const o={bubbles:true,cancelable:true,view:window,clientX:r.left+r.width/2,clientY:r.top+r.height/2,button:0};
    try{ el.dispatchEvent(new PointerEvent('pointerdown',{...o,pointerType:'mouse',isPrimary:true})); }catch{}
    el.dispatchEvent(new MouseEvent('mousedown',o));
    try{ el.dispatchEvent(new PointerEvent('pointerup',{...o,pointerType:'mouse',isPrimary:true})); }catch{}
    el.dispatchEvent(new MouseEvent('mouseup',o));
    el.click();
    scheduleSync();
  }
  let attackTargetPendingUntil = 0;
  function runCommand(key){
    const entry=COMMANDS.find(([k])=>k===key);
    if(!entry) return;
    const nativeButton=findCommand(entry[1]);
    if(!nativeButton) return;
    // Touch does not produce the hover that prepares the original command pane.
    nativeButton.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,view:window}));
    nativeButton.click();
    scheduleSync();
    // 공격 버튼을 누른 뒤 몬스터를 누르는 두 단계 조작을 연결한다.
    attackTargetPendingUntil=key==='attack'?Date.now()+8000:0;
  }
  // 스킬·아이템 목록 같은 원래 메뉴는 횡스크롤 화면 위로 띄운다
  const MENU_SELECTOR='#table_magic,#table_item,#table_items,#table_skill,#table_skills,#table_spell,#pane_skill,#pane_skills,#pane_magic,#pane_spell,#pane_item,#pane_items,#itempane,[id^="ikey_"]';
  const raisedMenus=new Set();
  function raiseMenus(){
    const menus=new Set();
    for(const node of document.querySelectorAll(MENU_SELECTOR)){
      const menu=node.id.startsWith('ikey_')?(node.closest('#table_item,#table_items,#pane_item,#pane_items,#itempane,table')||node.parentElement):node;
      if(menu&&menu!==document.body&&menu.getClientRects().length&&getComputedStyle(menu).visibility!=='hidden') menus.add(menu);
    }
    for(const menu of [...menus]) if([...menus].some(other=>other!==menu&&other.contains(menu))) menus.delete(menu);
    for(const menu of raisedMenus) if(!menus.has(menu)){ menu.classList.remove('hvss-raised-menu'); raisedMenus.delete(menu); }
    for(const menu of menus) if(!raisedMenus.has(menu)){ menu.classList.add('hvss-raised-menu'); raisedMenus.add(menu); }
    return menus.size>0;
  }
  function releaseMenus(){ for(const menu of raisedMenus) menu.classList.remove('hvss-raised-menu'); raisedMenus.clear(); }
  function ensureMenuStyle(){
    if(document.getElementById('hvss-menu-style')) return;
    const st=document.createElement('style'); st.id='hvss-menu-style';
    st.textContent=`.hvss-raised-menu{position:fixed!important;left:50%!important;top:auto!important;right:auto!important;bottom:calc(var(--hvss-dock,0px) + 96px)!important;transform:translateX(-50%)!important;z-index:2147483647!important;width:auto!important;min-width:min(340px,92vw);max-width:min(720px,94vw)!important;max-height:min(52vh,520px)!important;overflow:auto!important;margin:0!important;padding:10px!important;border-radius:14px!important;background:#141823f5!important;border:1px solid #ffd36a66!important;box-shadow:0 18px 50px #000d!important;color:#f4efe4!important}
.hvss-raised-menu *{color:inherit}`;
    document.head.append(st);
  }
  // 스태미나: 페이지의 stamina 표시를 읽는다
  function readStamina(){
    const pattern=/^[ \t]*(?:stamina|스태미나)[ \t]*[:：]?[ \t]*(\d+(?:\.\d+)?)(?:[ \t]*\/[ \t]*\d+(?:\.\d+)?)?[ \t]*$/im;
    for(const el of document.querySelectorAll('[id*="stamina" i],[title*="stamina" i],[aria-label*="stamina" i],[title*="스태미나"]')){
      if(el.closest('#hvss-overlay')) continue;
      const m=[el.getAttribute('title'),el.getAttribute('aria-label'),el.textContent].map(v=>pattern.exec(v||'')).find(Boolean);
      if(m) return m[1];
      const v=el.textContent.trim(); if(/^(?:player_)?stamina(?:_display|_value)?$/i.test(el.id)&&/^\d+(?:\.\d+)?$/.test(v)) return v;
    }
    return '';
  }
  // ── 스태미나 계산(0.16.6): 페이지에 스태미나가 보일 때 그 값을 기준으로 잡고, 라운드가 시작될 때마다
  //    일반 서버 0.03, 이세계 0.06씩 빼서 매 라운드 보여 준다(단판 전투도 1라운드로 셈). 다시 보이면 실제 값으로 맞춘다.
  const STAM_KEY = `hvss-stamina:${REALM}`, STAM_COST = REALM === 'isekai' ? .06 : .03;
  const stam = (() => { try { return JSON.parse(localStorage.getItem(STAM_KEY) || 'null') || { base:null, rounds:0 }; } catch { return { base:null, rounds:0 }; } })();
  const saveStam = () => { try { localStorage.setItem(STAM_KEY, JSON.stringify(stam)); } catch {} };
  function syncStaminaBase(){
    const v = parseFloat(readStamina());
    // 보이는 값이 '바뀌었을 때'만 기준을 새로 잡는다(전투 화면의 값이 라운드마다 갱신되지 않아도 계산이 이어지게)
    if (Number.isFinite(v) && v !== stam.seen) { stam.seen = v; stam.base = v; stam.rounds = 0; stam.at = Date.now(); saveStam(); }
  }
  setTimeout(() => { try { syncStaminaBase(); } catch {} }, 800);   // 전투가 아닌 화면(메인 등)에서도 한 번 읽어 둔다
  function countStaminaRound(key){
    if (stam.base === null || key === stam.lastKey) return;   // 같은 라운드를 새로고침해도 두 번 빼지 않음
    stam.lastKey = key; stam.rounds += 1; saveStam();
  }
  function staminaText(){
    syncStaminaBase();
    if (stam.base === null) return '';
    const v = Math.max(0, stam.base - stam.rounds * STAM_COST);
    return v.toFixed(2);
  }
  // 랜덤 인카운터 남은 시간: 화면 위쪽 가운데의 "12:34 [5]" 또는 "Ready [5]" 표시를 찾는다
  const CLOCK=/^(?:ready(?:\s*\[\d{1,3}\])?|\d{1,2}:\d{2}(?::\d{2})?\s*\[\d{1,3}\])$/i;
  let clockSource;
  function readEncounterClock(){
    if(clockSource?.isConnected&&CLOCK.test(clockSource.textContent.trim().replace(/\s+/g,' '))) return clockSource.textContent.trim().replace(/\s+/g,' ');
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    let node,best,bestScore=Infinity;
    while((node=walker.nextNode())){
      const value=(node.nodeValue||'').trim().replace(/\s+/g,' ');
      if(!CLOCK.test(value)) continue;
      const el=node.parentElement; if(!el||el.childElementCount||el.closest('#hvss-overlay')) continue;
      // 화면 위쪽 가운데에 가까운 표시를 고른다
      const r=el.getBoundingClientRect();
      const score=Math.abs(r.left+r.width/2-innerWidth/2)+Math.max(0,r.top)*2;
      if(score<bestScore){ best=el; bestScore=score; }
    }
    clockSource=best;
    return best?best.textContent.trim().replace(/\s+/g,' '):'';
  }
  function jpxPanelBox(){
    const host=liftJpx(true); if(!host) return null;
    return {view:jpxView};
  }
  // 버프(효과) 아이콘: #pane_effects 의 이미지와 남은 턴
  function readBuffs(){
    const pane=document.getElementById('pane_effects'); if(!pane) return [];
    return [...pane.querySelectorAll('img')].slice(0,24).map(img=>{
      const hover=img.getAttribute('onmouseover')||img.parentElement?.getAttribute('onmouseover')||'';
      const args=[...hover.matchAll(/'([^']*)'|"([^"]*)"|([\d.]+)/g)].map(m=>m[1]??m[2]??m[3]);
      const name=args[0]||img.title||img.alt||'';
      const last=/,\s*(?:'([^']*)'|"([^"]*)"|([\d.]+))\s*\)\s*;?\s*$/.exec(hover);
      const turns=last?(last[1]??last[2]??last[3]):'';
      return {src:img.src,name,turns:/^\d+(\.\d+)?$/.test(turns)?String(Math.round(+turns)):(/autocast|permanent/i.test(turns)?'∞':'')};
    });
  }
  function dockHeight(){
    const h=0;
    document.documentElement.style.setProperty('--hvss-dock',`${h}px`);
    return h;
  }
  let renderedStyle;
  function readBattleState(rows) {
    renderedStyle = readJpxStyle() || '';
    const cards = gameCards();
    const spawned = parseSpawnedMonsters(rows);
    const dbInfo = monsterDbClasses();
    const monsters = cards.map((card, index) => {
      const match = /^mkey_(\d+)$/i.exec(card.id);
      const slotIndex = match ? Number(match[1]) - 1 : index;
      const slot = slotIndex >= 0 && slotIndex < 26 ? String.fromCharCode(65 + slotIndex) : String.fromCharCode(65 + index);
      const name = nativeMonsterName(card);
      const image = portraitFor(resolveMid(slot, name, spawned.get(slot)), name, dbClassFor(dbInfo, card.id, name));
      return {
        id:card.id, name, hp:readHp(card), portraitKey:image.key, cardKey:image.card, sizeClass:image.sizeClass||'', aspect:image.aspect||0,
        rarity:image.rarity, slot, defeated:isDefeated(card),
      };
    });
    // 안전장치: 전투가 끝나지 않았는데 모두 쓰러진 것으로 읽히면 판단이 틀린 것이므로 무시한다
    if (monsters.length && monsters.every(m => m.defeated) && !readCompletion()) monsters.forEach(m => { if (m.hp !== 0) m.defeated = false; });
    const clock = [...document.querySelectorAll('#textlog, #battle_right, #battle_left')]
      .map(node => node.querySelector('#clock, .hv-hit-feedback-time')?.textContent.trim() || '')
      .find(Boolean) || '';
    const completion = document.querySelector('#pane_completion');
    return {
      type:'hv-side-scroll:state', battleActive:cards.length > 0, playerTurn:false, clock,
      ...readRound(rows), player:(()=>{const h=heroChoice(renderedStyle);return {name:h.name,style:h.style,char:h.id,job:h.job,size:h.size,frameKeys:h.frames,level:readPlayerLevel(),...readVitals()};})(), heroOptions:heroChoice(renderedStyle).options, heroSetting:{style:settings.heroStyle,char:settings.heroChar}, monsters,
      completion:readCompletion(cards.length>0),
      completionAction:completionControl()?.kind || '',
      encounter:readEncounterClock(), stamina:staminaText(), staminaInfo:{cost:STAM_COST, rounds:stam.rounds, base:stam.base}, commands:readCommands(),
      quick:quickSlots().map(q=>({id:q.id,src:q.src,title:q.title})), menuOpen:raiseMenus(), dock:dockHeight(), jpx:jpxStatus(), jpxPanel:jpxPanelBox(), buffs:readBuffs(), scale:{monster:settings.monsterScale, hero:settings.heroScale},
      battleType:REALM_LABEL, realm:REALM, soundEnabled:settings.sound, quality:settings.quality, soundPack:settings.soundPack, hitVoice:settings.hitVoice!==false, map:mapNow(shownRound), mapSetting:settings.map||'auto', maps:usableMaps().map(id=>({id,label:ASSET_INDEX[`map-${id}`]?.label||id})), sfxPacks:usableSfx().map(n=>n.slice(4)), soundPackNow:currentSfx().slice(4), bgm:settings.bgm, res:resState(),
    };
  }
  function post(type, payload = {}) {
    if (frame?.contentWindow) frame.contentWindow.postMessage({type:`hv-side-scroll:${type}`,...payload}, '*');
  }
  function sync() {
    if (!overlay?.isConnected || !uiReady) return;
    if (riddleUp()) { closeOverlay(); dismissedForPage=false; return; }
    const rows = readLogRows();
    latestState = readBattleState(rows);
    sendPacks(latestState.map);
    // 직전 상태와 비교해 체력이 줄어든 양을 기록한다. 같은 이름 몬스터 중 실제로 맞은 쪽을 고를 때 쓴다.
    if (latestState.round && latestState.round !== lastSoundRound) { if (lastSoundRound) sfx('round'); lastSoundRound = latestState.round; }
    hpDrop = new Map(latestState.monsters.map(m => [m.id, Number.isFinite(lastHp.get(m.id)) && Number.isFinite(m.hp) ? lastHp.get(m.id) - m.hp : 0]));
    lastHp = new Map(latestState.monsters.map(m => [m.id, m.hp]));
    (latestState.player?.frameKeys || []).forEach(sendAsset);
    latestState.monsters.forEach(m => { sendAsset(m.portraitKey); sendAsset(m.cardKey); });
    latestState.assetN = sentAssets.size;   // 그림이 늦게 도착하면 상태가 바뀌어 화면이 다시 그린다
    const signature = JSON.stringify(latestState);
    if (signature !== lastPostedSignature) { lastPostedSignature = signature; post('state', latestState); }
    processCombatLog(rows);
  }
  function scheduleSync() {
    if (syncQueued || !overlay) return;
    syncQueued = true;
    requestAnimationFrame(() => { syncQueued = false; dockJpx(); sync(); });
  }
  function freshBattleRows(rows, previous) {
    const byNode = new Map(previous.map(({row,line}) => [row,line]));
    if (rows.some(({row}) => byNode.has(row))) {
      const fresh = rows.filter(({row,line}) => byNode.get(row) !== line);
      const firstOld = rows.findIndex(({row}) => byNode.has(row));
      const firstNew = rows.findIndex(({row,line}) => byNode.get(row) !== line);
      return firstNew < firstOld ? fresh.reverse() : fresh;
    }
    for (let length=Math.min(rows.length,previous.length); length>0; length--) {
      if (rows.slice(-length).every(({line},i) => line===previous[i].line)) return rows.slice(0,-length).reverse();
      const offset=previous.length-length;
      if (rows.slice(0,length).every(({line},i) => line===previous[offset+i].line)) return rows.slice(length);
    }
    return [...rows].reverse();
  }
  const damageAmount=/(?:for|causing|dealing|take|takes|suffer|suffers|lose|lost)\s+([\d,]+)(?:\s+additional)?(?:\s+points?\s+of)?(?:\s+([a-z]+))?\s+damage\b/i;
  const outgoingHit=/^(You (?:hit|crit(?:ically hit)?|counter(?:-attack)?|glance|strike)|.+?\s(?:hits|crits|blasts|glances|strikes|smashes|explodes\s+(?:on|against)))\s+(.+)$/i;
  const passiveTarget=/^(.+?)(?:,?\s+(?:partially )?resists,?\s+and)?\s+(?:(?:was|is)\s+(?:hit|crit(?:ically hit)?|glanced)(?:\s+by\s+.+)?|take|takes|suffer|suffers|lose|lost)$/i;
  const effectTarget=/^(.+?)\s+(?:is|was)\s+.*\b(?:Bleeding Wound|Spreading Poison|Burning Soul)\b/i;
  const incomingHit=/^(?:.+?\s(?:attacks|hits|crits|critically hits|blasts|glances|strikes|slams|explodes\s+(?:on|against))\s+you\b|you\s+(?:take|suffer|are hit|are struck|lose|were hit|were struck)\b|you(?:'re| are)\s+(?:hit|struck|damaged)\b)/i;
  // 헨버스 전투 그래픽에서 가져온 이름 정규화와 슬롯 표기 해석
  function normalizeMonster(name) {
    return String(name||'').normalize('NFKC').replace(/[‘’]/g,"'").trim().replace(/\s+/g,' ').toLowerCase().replace(/^(?:the|a|an)\s+/,'');
  }
  function findTargetCard(target) {
    const explicitSlot=/^Monster\s+([A-Z]|1[0-2]|[1-9])(?:[\s:.)]|$)/i.exec(target) || /^\[([A-Z]|1[0-2]|[1-9])\](?:\s|$)/i.exec(target) || /\s+\(([A-Z])\)$/i.exec(target);
    if(explicitSlot){
      const key=explicitSlot[1].toUpperCase();
      const index=/^\d+$/.test(key)?Number(key)-1:key.charCodeAt(0)-65;
      const card=document.getElementById(`mkey_${index+1}`);
      if(card) return card;
    }
    const normalized=normalizeMonster(target);
    const cards=gameCards().filter(card=>!isDefeated(card)).map(card=>({card,name:normalizeMonster(nativeMonsterName(card))})).filter(({name})=>name);
    let matches=cards.filter(({name})=>name===normalized);
    if(!matches.length) matches=cards.filter(({name})=>name.includes(normalized)||normalized.includes(name));
    if(matches.length<2) return matches[0]?.card;
    // 이름이 같은 몬스터가 여럿이면 방금 체력이 가장 많이 줄어든 쪽을 고른다.
    matches.sort((a,b)=>(hpDrop.get(b.card.id)||0)-(hpDrop.get(a.card.id)||0));
    return matches[0].card;
  }
  function processCombatLog(rows) {
    if (!rows.length) return;
    const fresh=freshBattleRows(rows,previousLogRows);
    previousLogRows=rows;
    for(const {row,line} of fresh){
      // 드랍·획득: 몬스터가 떨군 아이템, 얻은 경험치·크레딧 → 캐릭터 옆에 카드로 잠깐 보여 준다(0.16.2)
      const drop=/^(.+?)\s+drop(?:ped|s)\s+(?:an?\s+)?\[?(.+?)\]?\s*[.!]?$/i.exec(line);
      if(drop){ const c=row?.querySelector?.('[style*="color"]')?.style?.color||''; post('events',{events:[{kind:'drop',item:drop[2].replace(/^\[|\]$/g,''),color:c}]}); continue; }
      const gain=/^You (?:gain|receive|obtain(?:ed)?|got)\s+([\d,.]+)\s+(EXP|experience|credits?)\b/i.exec(line);
      if(gain){ post('events',{events:[{kind:'drop',item:`${gain[1]} ${/^c/i.test(gain[2])?'Credits':'EXP'}`,gain:/^c/i.test(gain[2])?'credit':'exp'}]}); continue; }
      if(/^Initializing\b/i.test(line)){ const i=rows.findIndex(r=>r.row===row); countStaminaRound(rows.slice(Math.max(0,i-6),i+1).map(r=>r.line).join('|')); continue; }   // 라운드(단판 포함) 시작 = 스태미나 소모
      const cast=/^You cast (.+?)\.?$/i.exec(line);
      if(cast){ recordSpell(cast[1]); lastSpellElement=spellElement(cast[1]); post('events',{events:[{kind:'player-action',action:'skill',element:lastSpellElement}]}); continue; }  // 시전음은 화면 쪽에서 속성별로 낸다
      // 아이템 사용: 포션(드라우트·포션·엘릭서 등)과 스크롤·인퓨전은 따로 알린다(효과음)
      const item=/^You use (.+?)\.?$/i.exec(line);
      if(item){
        const name=item[1];
        const kind=/scroll|infusion/i.test(name)?'scroll':/draught|potion|elixir|drink|tonic|candy|cake|food|ration/i.test(name)?'potion':'';
        if(kind){ post('events',{events:[{kind:'item',item:kind,name}]}); continue; }
      }
      const use=/^You (?:use|perform|execute|activate)\b/i.test(line);
      const didAttack=/^You (?:hit|crit(?:ically hit)?|counter(?:-attack)?|glance|strike)\b/i.test(line);
      if(use || didAttack){ post('events',{events:[{kind:'player-action',action:use?'skill':'attack'}]}); if(didAttack) playCombatTone('normal'); }
      const amount=damageAmount.exec(line);
      if(!amount) continue;
      const clause=line.slice(0,amount.index).trim();
      const verb=amount[0].split(/\s/,1)[0].toLowerCase();
      if(incomingHit.test(clause)||incomingHit.test(`${clause} ${verb}`)){
        const attacker=/^(.+?)\s(?:attacks|hits|crits|critically hits|blasts|glances|strikes|slams|explodes)/i.exec(clause)?.[1];
        const from=attacker&&!/^you$/i.test(attacker)?findTargetCard(attacker):null;
        post('events',{events:[{kind:'player-hit',amount:amount[1],critical:/\b(?:crit\w*|blasts)\b/i.test(clause),attackerId:from?.id||''}]});
        continue; // 피격음(목소리)은 화면에서 부딪히는 순간 낸다
      }
      const active=outgoingHit.exec(clause);
      const passive=passiveTarget.exec(verb==='for'?clause:`${clause} ${verb}`);
      const effect=effectTarget.exec(clause);
      const target=(active?.[2] || passive?.[1] || effect?.[1] || '').replace(/[,;]?\s+(?:causing|dealing)\s*$/i,'').replace(/[,:;]+$/,'').trim();
      if(!target || /^(?:you|yourself)(?:\s|$)/i.test(target)) continue;
      const card=findTargetCard(target);
      if(card){ post('events',{events:[{kind:'monster-hit',id:card.id,amount:amount[1],critical:/\b(?:crit\w*|blasts)\b/i.test(clause),action:use?'skill':didAttack?'normal':'magic',element:(()=>{ const e=elementOf(amount[2]||clause); return e!=='phys'||didAttack?e:(lastSpellElement||spellElement(clause)); })()}]}); /* 타격음은 화면에서 데미지가 뜨는 순간 낸다 */ }
    }
  }

  function findJpxWidget() {
    const nodes=[...document.querySelectorAll('#ctrl-widget,.jpx-control-widget')].filter(node=>node.isConnected && !node.closest('.hv-battle-grid .hv-battle-card'));
    const visible=nodes.filter(node=>{const s=getComputedStyle(node),b=node.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&(Number(s.opacity)!==0||node===jpxHost)&&b.width>0&&b.height>0;});
    const pool=visible.length?visible:nodes;
    return pool.find(node=>node.id==='ctrl-widget') || pool.find(node=>!pool.some(other=>other!==node&&other.contains(node))) || pool[0] || null;
  }
  function dockJpx() {
    return;  // JPX는 제자리에서 위로 띄운다(liftJpx)
    const widget=findJpxWidget();
    if(jpxDock) jpxDock.style.display=widget?'flex':'none';
    if(widget) syncJpxModes(widget);
    if(!widget||!jpxBar) return;
    if(widget===activeWidget&&widget.parentElement===jpxBar) return;
    if(widget!==activeWidget){restoreJpx();activeWidget=widget;widgetHome={parent:widget.parentElement,next:widget.nextSibling,styles:Object.fromEntries(gameStyleProperties.map(p=>[p,{value:widget.style.getPropertyValue(p),priority:widget.style.getPropertyPriority(p)}]))};}
    jpxBar.append(widget);
    const styles={position:'relative',inset:'auto',top:'auto',right:'auto',bottom:'auto',left:'auto',float:'none','grid-column':'auto','grid-row':'auto',order:'0',width:'100%',height:'auto','min-height':'0','max-height':'none','max-width':'100%',margin:'0','z-index':'auto',transform:'none',overflow:'visible'};
    for(const [key,value] of Object.entries(styles)) widget.style.setProperty(key,value,'important');
  }
  function restoreJpx() {
    if(!activeWidget||!widgetHome) return;
    const {parent,next,styles}=widgetHome;
    if(parent?.isConnected){if(next?.parentNode===parent) parent.insertBefore(activeWidget,next); else parent.append(activeWidget);}
    for(const [key,entry] of Object.entries(styles)){if(entry.value) activeWidget.style.setProperty(key,entry.value,entry.priority);else activeWidget.style.removeProperty(key);}
    activeWidget=undefined;widgetHome=undefined;
  }
  let nativeResultView=false, dismissedForPage=false, pageOverflow='', jpxDock, jpxModes, addedViewport, savedViewport;
  // 핸버스 페이지에는 viewport 설정이 없어 좁은 화면에서 페이지가 축소된다. 열려 있는 동안만 기기 폭으로 맞춘다.
  function setViewport(on){
    let meta=document.querySelector('meta[name="viewport"]');
    if(on){
      if(!meta){ meta=document.createElement('meta'); meta.name='viewport'; document.head.append(meta); addedViewport=meta; }
      else if(savedViewport===undefined) savedViewport=meta.content;
      meta.content='width=device-width, initial-scale=1, viewport-fit=cover';
    } else {
      if(addedViewport){ addedViewport.remove(); addedViewport=undefined; }
      else if(meta&&savedViewport!==undefined){ meta.content=savedViewport; }
      savedViewport=undefined;
    }
  }
  function buildJpxDock(){
    const root=document.createElement('div'); root.id='hvss-jpx-dock';
    Object.assign(root.style,{position:'absolute',right:'max(14px, env(safe-area-inset-right))',bottom:'max(14px, env(safe-area-inset-bottom))',zIndex:'3',display:'flex',alignItems:'flex-end',gap:'10px',flexDirection:'row-reverse'});
    const toggle=document.createElement('button'); toggle.type='button'; toggle.textContent='JPX'; toggle.title='JPX 창 열기/닫기';
    Object.assign(toggle.style,{width:'64px',height:'64px',flex:'none',borderRadius:'50%',border:'3px solid #ffd36a',background:'radial-gradient(circle at 35% 30%,#3b4a74,#141a2c)',color:'#ffe9b0',font:'900 16px/1 system-ui,sans-serif',boxShadow:'0 8px 20px #000c, 0 0 16px #ffd36a55',cursor:'pointer'});
    const modes=document.createElement('div'); jpxModes=modes;
    Object.assign(modes.style,{display:'flex',padding:'4px',gap:'4px',borderRadius:'999px',background:'#10131bee',border:'1px solid #ffffff33',boxShadow:'0 6px 16px #000b',marginBottom:'12px'});
    const panel=document.createElement('div');
    Object.assign(panel.style,{position:'absolute',right:'0',bottom:'230px',width:'min(560px, calc(100vw - 28px))',maxHeight:'min(56vh, 480px)',overflow:'auto',padding:'8px',borderRadius:'14px',background:'#10131bf2',border:'1px solid #ffd36a55',boxShadow:'0 14px 36px #000d',display:'none'});
    toggle.addEventListener('click',()=>{ const open=panel.style.display==='none'; panel.style.display=open?'':'none'; toggle.style.background=open?'radial-gradient(circle at 35% 30%,#ffb54a,#a3530c)':'radial-gradient(circle at 35% 30%,#3b4a74,#141a2c)'; });
    root.append(panel);  // 둥근 버튼·수동/자동 표시는 전투 화면 안의 큰 JPX 버튼으로 옮겼다
    return {root,panel};
  }
  // JPX 안의 수동/자동(Manual/Auto) 버튼을 찾아 크게 보여 주고, 누르면 원래 버튼을 누른다
  function jpxModeButtons(widget){
    return [...widget.querySelectorAll('button,input[type="button"],input[type="submit"],[onclick],a,label,span,div')]
      .filter(el=>!el.children.length||el.matches('button,input,label'))
      .map(el=>({el,text:(el.value||el.textContent||el.title||'').trim()}))
      .filter(({text})=>/^(?:manual|auto|수동|자동|메뉴얼|오토)(?:\s*mode)?$/i.test(text));
  }
  // JPX 상태: 'Active: Auto/Manual' 와 'Network delay: 498' 을 읽는다. Active 옆 글자를 누르면 수동↔자동이 바뀐다.
  let jpxModeEl=null;
  // JPX는 확장 프로그램이라 진짜 마우스 클릭만 받을 수 있다. 그래서 JPX 창 자체를 우리 화면 오른쪽 아래 맨 위로 올려 직접 누르게 한다.
  // Reject entire log/overlay subtrees before visiting their descendants. Long battles
  // must not make JPX discovery or round-header reading scan thousands of old rows.
  const ignoredPageText = el => /^(?:textlog|hvcb-overlay|hvss-overlay)$/.test(el.id) || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA)$/.test(el.tagName);
  function pageWalker(root, show) {
    return document.createTreeWalker(root, show, { acceptNode: node =>
      node.nodeType === 1 && ignoredPageText(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  }
  function* pageTextNodes(root) {
    if (!root || (root.nodeType === 1 && ignoredPageText(root))) return;
    const walker = pageWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.nodeType === 3) yield node;
  }
  function textRoots(){
    const roots=[document.body];
    for (let i=0;i<roots.length;i++) {
      const walker=pageWalker(roots[i],NodeFilter.SHOW_ELEMENT);
      for(let el=walker.nextNode();el;el=walker.nextNode()) if(el.shadowRoot) roots.push(el.shadowRoot);
    }
    return roots;
  }
  // JPX와 그 변형(jpx-plus·jpx-extended 등)의 모드 줄: 'Active: Auto' 외에 'Mode:'/'Status:' 표기도 인정
  const JPX_LABEL=/\bActive\s*:|\b(?:Mode|Status)\s*:\s*(?:Auto|Manual)\b/i;
  // 0.16.47: 전체 문서 글자 훑기는 무거워서, 찾은 글자를 기억하고(아직 붙어 있고 글자가 맞으면 재사용)
  // 못 찾았을 때는 3초에 한 번만 다시 훑는다. JPX 위젯(#ctrl-widget)이 있으면 애초에 이 함수까지 오지 않는다.
  let jpxTextNode=null, jpxTextMiss=-Infinity;
  function findJpxText(){
    if(jpxTextNode?.isConnected && JPX_LABEL.test(jpxTextNode.nodeValue||'')) return jpxTextNode;
    jpxTextNode=null;
    if(performance.now()-jpxTextMiss<3000) return null;
    jpxTextNode=scanJpxText();
    if(!jpxTextNode) jpxTextMiss=performance.now();
    return jpxTextNode;
  }
  function scanJpxText(){
    for(const root of textRoots()){
      for(const node of pageTextNodes(root)){
        const pe=node.parentElement;
        if(!pe||/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA)$/.test(pe.tagName)) continue;
        if(JPX_LABEL.test(node.nodeValue||'') && !pe.closest('#hvss-overlay')) return node;
      }
    }
    return null;
  }
  // 문서에 붙어 있는 가장 바깥 요소(=JPX 창 전체). 섀도 DOM 안이면 그 호스트까지 올라간다.
  function outerHost(el){
    let cur=el;
    for(;;){
      while(cur.parentElement && cur.parentElement!==document.body && cur.parentElement!==document.documentElement){
        const pos=getComputedStyle(cur).position;
        if(pos==='fixed') return cur;
        cur=cur.parentElement;
      }
      const root=cur.getRootNode();
      if(root instanceof ShadowRoot){ cur=root.host; continue; }
      return cur;
    }
  }
  let jpxHost=null, jpxHostStyle=null;
  let jpxWrittenStyle=null;
  // 'embed': JPX의 Manual/Auto 글자만 잘라 투명하게 우리 큰 버튼 위에 겹친다(보이는 건 우리 버튼, 클릭은 진짜 JPX)
  // 'full' : 원래 JPX 창 전체를 행동 버튼 위쪽에 보여 준다(Open stats/settings 용)
  let jpxView='embed', jpxRect=null, jpxCovered=false;
  // 섀도 DOM 경계를 넘어 조상 관계를 확인
  function inside(host,el){ for(let cur=el;cur;cur=cur.parentElement||(cur.getRootNode&&cur.getRootNode().host)||null){ if(cur===host) return true; } return false; }
  function setImp(el,k,v){ if(el.style.getPropertyValue(k)!==v||el.style.getPropertyPriority(k)!=='important') el.style.setProperty(k,v,'important'); }
  function liftJpx(statusRead=false){
    if (!overlay?.isConnected) return null;
    // 0.16.47: JPX 위젯(#ctrl-widget)을 먼저 — 언어와 상관없이 가장 정확하고 가볍다. 없을 때만 글자로 찾는다(옛 JPX·확장판)
    const widget=findJpxWidget();
    const node=widget?null:findJpxText();
    const host=widget?outerHost(widget):node?outerHost(node.parentElement):null;
    if(host!==jpxHost){ dropJpx(); }
    if(!host||host.id==='csp'||host.closest?.('#csp')) return null;
    if(host!==jpxHost){
      jpxHost=host; jpxHostStyle=host.getAttribute('style');
      host.addEventListener('pointerdown',jpxPress,true);
      // 눌러서 Manual↔Auto 글자 폭이 바뀌면 다시 맞춘다
      host.addEventListener('click',jpxRefresh,true);
    }
    if (!statusRead) jpxStatus();
    const target=jpxModeEl;
    // Keep the native control behind the iframe while a modal is open.
    setImp(host,'position','fixed');
    setImp(host,'z-index',jpxCovered || (jpxView==='embed' && !jpxRect) ? '2147483645' : '2147483647'); setImp(host,'margin','0');
    // Only an explicit panel request may reveal the native widget.
    if(jpxView==='embed'){
      // Fully transparent layers can lose the native touch in mobile Chromium.
      setImp(host,'opacity','0.001');
      setImp(host,'touch-action','manipulation');
      setImp(host,'transition','none');
      const park=()=>{
        setImp(host,'z-index','2147483645');
        setImp(host,'clip-path','inset(50%)');
        jpxWrittenStyle=host.getAttribute('style');
        return host;
      };
      if(!target || !inside(host,target) || !jpxRect || jpxRect.w<=0 || jpxRect.h<=0) return park();
      // Most updates change text only. Leave a correctly aligned native hit area alone.
      if (host.getAttribute('style') === jpxWrittenStyle && host.style.clipPath.startsWith('ellipse(')) {
        const b=target.getBoundingClientRect(), o=overlay.getBoundingClientRect();
        if (Math.abs(b.left-o.left-jpxRect.x)<.5 && Math.abs(b.top-o.top-jpxRect.y)<.5 &&
            Math.abs(b.width-jpxRect.w)<.5 && Math.abs(b.height-jpxRect.h)<.5) return host;
      }
      // 변환 없는 상태에서 글자 위치를 잰 뒤, 그 글자가 우리 버튼을 꼭 덮도록 늘리고 옮긴다
      for(const k of ['transform','clip-path','max-height','overflow']) host.style.removeProperty(k);
      setImp(host,'left','0px'); setImp(host,'top','0px'); setImp(host,'right','auto'); setImp(host,'bottom','auto');
      setImp(host,'box-shadow','none'); setImp(host,'border-radius','0');
      const hr=host.getBoundingClientRect(), tr=target.getBoundingClientRect();
      if(tr.width<2||tr.height<2) return park();
      const lx=tr.left-hr.left, ly=tr.top-hr.top;
      const sx=jpxRect.w/tr.width, sy=jpxRect.h/tr.height;
      const ob=overlay?.getBoundingClientRect(); const ox=ob?ob.left:0, oy=ob?ob.top:0;
      setImp(host,'transform-origin','0 0');
      setImp(host,'transform',`translate(${ox+jpxRect.x-lx*sx}px, ${oy+jpxRect.y-ly*sy}px) scale(${sx}, ${sy})`);
      // Non-uniform scaling maps this ellipse exactly to the circular button.
      setImp(host,'clip-path',`ellipse(${tr.width/2}px ${tr.height/2}px at ${lx+tr.width/2}px ${ly+tr.height/2}px)`);
      setImp(host,'cursor','pointer');
    } else {
      for(const k of ['transform','clip-path','opacity','transform-origin','left','top','cursor','touch-action']) host.style.removeProperty(k);
      setImp(host,'right','calc(env(safe-area-inset-right) + 18px)'); setImp(host,'bottom','calc(env(safe-area-inset-bottom) + 194px)');
      setImp(host,'left','auto'); setImp(host,'top','auto');
      setImp(host,'border-radius','14px'); setImp(host,'overflow','auto'); setImp(host,'max-height','calc(100dvh - 211px)'); setImp(host,'box-shadow','0 0 0 3px #ffd36a, 0 12px 30px #000c');
    }
    jpxWrittenStyle=host.getAttribute('style');
    return host;
  }
  let jpxInput=0;
  function jpxPress(){ ++jpxInput; if (jpxView==='embed') post('jpx-press'); }
  let jpxFallback, jpxFrame;
  // Read the actual mode. Never predict it or replay the user's tap.
  function refreshWidget() {
    if (!uiReady || !overlay?.isConnected || !jpxHost?.isConnected ||
        !latestState?.jpx || !latestState.jpxPanel) { scheduleSync(); return; }
    const jpx = jpxStatus();
    if (!jpx || !jpxModeEl || !inside(jpxHost,jpxModeEl)) { scheduleSync(); return; }
    const previous = latestState.jpx;
    if (previous.mode !== jpx.mode || previous.delay !== jpx.delay || previous.stop !== jpx.stop) {
      latestState.jpx = jpx;
      post('jpx-status', {jpx, jpxPanel:{view:jpxView}});
      lastPostedSignature = JSON.stringify(latestState);
    }
    if ((readJpxStyle() || '') !== renderedStyle) scheduleSync();
    liftJpx(true);
  }
  function scheduleWidget() {
    if (!jpxFrame) jpxFrame=requestAnimationFrame(()=>{ jpxFrame=0; refreshWidget(); });
  }
  function jpxRefresh(){
    // The body observer cannot see changes inside shadow roots.
    scheduleWidget();
    clearTimeout(jpxFallback);
    jpxFallback=setTimeout(refreshWidget,750);
  }
  function dropJpx(){
    clearTimeout(jpxFallback);
    cancelAnimationFrame(jpxFrame); jpxFrame=0;
    if(!jpxHost) return;
    jpxHost.removeEventListener('pointerdown',jpxPress,true);
    jpxHost.removeEventListener('click',jpxRefresh,true);
    jpxView='embed';
    if(jpxHostStyle===null) jpxHost.removeAttribute('style'); else jpxHost.setAttribute('style',jpxHostStyle);
    jpxHost=null; jpxHostStyle=null; jpxWrittenStyle=null;
  }
  // JPX 상자를 'Active:' 글자로 찾는다 (선택자가 달라도 동작하도록). 우리 화면 안은 제외.
  function findJpxBlock(){
    const w=findJpxWidget(); if(w) return w;   // 0.16.47: 위젯 우선
    const tn=findJpxText();
    if(tn){ let box=tn.parentElement; for(let k=0;k<8&&box;k++){ if(/Network delay|Ready next|Battle style/i.test(box.textContent||'')) return box; box=box.parentElement; } return tn.parentElement; }
    if(activeWidget?.isConnected && JPX_LABEL.test(activeWidget.textContent||'')) return activeWidget;
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      if(!JPX_LABEL.test(node.nodeValue||'')) continue;
      let el=node.parentElement;
      if(el&&/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA)$/.test(el.tagName)) continue;
      if(!el||el.closest('#hvss-overlay')) continue;
      // 'Network delay'·'Ready next' 까지 포함하는 가장 가까운 상위 요소가 JPX 상자
      let box=el;
      for(let k=0;k<8&&box&&box!==document.body;k++){
        if(/Network delay|Ready next|Battle style/i.test(box.textContent||'')) return box;
        box=box.parentElement;
      }
      return el.parentElement||el;
    }
    // 0.16.45: JPX 언어팩(한국어·중국어 등)으로 'Active:' 글자가 바뀌어도 위젯 자체(#ctrl-widget)로 찾는다
    return findJpxWidget();
  }
  // JPX 모드 글자(언어팩 포함): 자동 / 수동
  const JPX_AUTO=/\bAuto\b|자동|오토|自動|自动|オート/i, JPX_MANUAL=/\bManual\b|수동|매뉴얼|메뉴얼|手動|手动|マニュアル/i;
  // Keyboard or an uncovered edge: a single activation, never retry a delayed switch.
  function toggleJpx(){
    if (jpxCovered) return;
    ++jpxInput;
    const before=jpxStatus()?.mode;
    const el=jpxModeEl;
    if (!el?.isConnected) return;
    // JPX-PLUS handles pointerdown on the info panel, not click on its label.
    if (el.matches('.jpx-widget-info[role="button"]')) {
      el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'mouse',isPrimary:true,button:0,buttons:1}));
    } else {
      el.click();
      // Some classic panels listen only for mouse down. Only bridge iframe clicks,
      // never replay native touches or delayed clicks on ordinary buttons.
      if (!el.matches('button,input,a,[onclick]') && !el.onclick) {
        const owner=jpxHost;
        const request=jpxInput;
        setTimeout(()=>{
          if (request!==jpxInput || !overlay || jpxCovered || owner!==jpxHost ||
              !el.isConnected || jpxStatus()?.mode!==before || jpxModeEl!==el) return;
          const r=el.getBoundingClientRect();
          const opts={bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,button:0};
          el.dispatchEvent(new MouseEvent('mousedown',{...opts,buttons:1}));
          el.dispatchEvent(new MouseEvent('mouseup',opts));
          scheduleSync();
        },850);
      }
    }
    jpxRefresh();
  }
  function jpxStatus(){
    const box=findJpxBlock();
    if(!box){ jpxModeEl=null; return null; }
    const info=box.querySelector('.jpx-widget-info[role="button"]') || box.querySelector('.jpx-widget-info');
    const value=id=>box.querySelector(`[data-row-id="${id}"] .jpx-widget-info-value`);
    const status=value('isActiveBattle');
    const raw=box.innerText||box.textContent||'';
    const text=raw.replace(/\s+/g,' ');
    const state=box.dataset.battleState;
    const pressed=info?.getAttribute('aria-pressed');
    const modeOf=t=>JPX_MANUAL.test(t)?'Manual':JPX_AUTO.test(t)?'Auto':'';
    const labelled=/\b(?:Active|Mode|Status)\s*[:：]\s*(Auto|Manual)\b/i;
    const labelMode=labelled.exec(text)?.[1];
    const modeLine=raw.split(/\n+/).map(t=>t.trim()).find(t=>t.length<40&&modeOf(t));
    const mode=(state==='auto'||state==='manual' ? state : '') ||
      modeOf(status?.textContent||'') || (pressed==='true'?'Auto':pressed==='false'?'Manual':'') ||
      labelMode || modeOf(modeLine||'');
    const delay=/\d{1,5}/.exec(value('networkDelay')?.textContent||'')?.[0] ||
      /(?:Network delay|Turn interval)\s*[:：]\s*(\d+)/i.exec(text)?.[1] ||
      /(\d{1,5})\s*ms\b/i.exec(text)?.[1] || '';
    // The complete info panel handles the gesture even when the status row is hidden.
    jpxModeEl=info;
    if(!jpxModeEl){
      const exact=/^(?:auto|manual|자동|수동|매뉴얼|메뉴얼|오토|自動|手動|自动|手动|オート|マニュアル)$/i;
      let row=null, anyMode=null, local=null;
      for(const el of box.querySelectorAll('*')){
        const own=(el.innerText||el.textContent||'').trim();
        if(!own || !el.getClientRects().length) continue;
        if(labelled.test(own) && (!row || row.contains(el))) row=el;
        if(!anyMode && exact.test(own)) anyMode=el;
        if(modeLine && own===modeLine && (!local || local.contains(el))) local=el;
      }
      const inner=row && [...row.querySelectorAll('*')].find(el=>exact.test(el.textContent.trim()) && el.getClientRects().length);
      // Legacy global JPX can put every line in one text node on the widget itself.
      const legacy=box.matches('#ctrl-widget,.jpx-control-widget') || JPX_LABEL.test(raw);
      const block=legacy && [...box.children].find(el=>el.getClientRects().length &&
        !el.matches('button,a,input,select') && (el.innerText||'').trim().split(/\n/).length>1 &&
        (!modeLine || el.innerText.includes(modeLine)));
      jpxModeEl=inner || row || local || anyMode || block ||
        (legacy && box!==document.body && box!==document.documentElement ? box : null);
    }
    // 0.16.16: JPX가 스스로 멈춘 이유('Ready next: Stop: Can't use Spirit Elixir' 등)를 버튼에 띄우도록 넘긴다
    // 'Ready next'가 숫자(대기 시간)가 아니면 진행이 막힌 것이다: 'Stop: …'은 그 뒤 이유를, 그 밖의 글자는 그대로 이유로 쓴다
    const ready=value('readyNext')?.textContent.trim() || /Ready\s*next\s*:\s*(.*?)\s*(?=(?:Network delay|Battle style|Battle type|Round)\s*:|$)/i.exec(text)?.[1]||'';
    let stop='';
    if(/^Stop\b/i.test(ready)) stop=ready.replace(/^Stop\s*:?\s*/i,'')||'Stop';
    // 다음 행동 이름(예: Cure)일 수도 있으니, 막힘을 뜻하는 말이 들어 있을 때만 이유로 쓴다
    else if(/\b(?:can'?t|cannot|unable|no|out of|not enough|wait(?:ing)?|paus(?:e|ed)|halt(?:ed)?|error|fail(?:ed)?|blocked|disabled|riddle|captcha)\b/i.test(ready)) stop=ready;
    // 퀴즈(리들마스터)가 떠서 전투가 멈춘 경우
    const riddle=document.querySelector('#riddlemaster');
    if(!stop && riddle && (riddle.textContent||'').trim() && riddle.getClientRects().length) stop='리들마스터 퀴즈 대기';
    return {mode:mode.toUpperCase(), delay, stop};
  }
  let modeSignature='';
  function syncJpxModes(widget){
    if(!jpxModes) return;
    const found=jpxModeButtons(widget);
    const isActive=el=>{ const node=el.closest('button,label,[onclick]')||el; return node.matches?.('[aria-pressed="true"],.active,.selected,.on,.checked,[class*="active" i],[class*="selected" i]')||node.querySelector?.('input:checked')!==null||(el.matches('input')&&el.checked); };
    const sig=JSON.stringify(found.map(({text,el})=>[text,isActive(el)]));
    if(sig===modeSignature) return; modeSignature=sig;
    jpxModes.style.display=found.length?'flex':'none';
    jpxModes.replaceChildren(...found.map(({el,text})=>{
      const auto=/auto|자동|오토/i.test(text), on=isActive(el);
      const narrow=innerWidth<560;
      const b=document.createElement('button'); b.type='button'; b.textContent=narrow?(auto?'자동':'수동'):(auto?'자동 AUTO':'수동 MANUAL');
      Object.assign(b.style,{padding:narrow?'8px 12px':'9px 14px',borderRadius:'999px',border:'0',cursor:'pointer',font:'900 13px/1 system-ui,sans-serif',color:on?'#1b1200':'#e9e3d6',background:on?(auto?'linear-gradient(#7dffb4,#22b866)':'linear-gradient(#ffe08a,#f0a020)'):'#ffffff14',boxShadow:on?'0 0 14px '+(auto?'#3ddc84aa':'#ffc14daa'):'none'});
      b.addEventListener('click',()=>{ (el.closest('button,label,[onclick],a')||el).click(); modeSignature=''; scheduleSync(); });
      return b;
    }));
  }
  function closeOverlay() {
    dismissedForPage=true;
    if(timer) clearInterval(timer); timer=undefined;
    pageObserver?.disconnect(); pageObserver=undefined; window.removeEventListener('jpx_ctrlWidget_update',scheduleWidget);
    sentAssets=new Set(); lastPostedSignature=''; lastHp=new Map(); hpDrop=new Map();
    if(frame) frame.removeEventListener('load',onFrameLoad);
    window.removeEventListener('message',onMessage);
    window.visualViewport?.removeEventListener('resize',fitOverlay); window.visualViewport?.removeEventListener('scroll',fitOverlay); window.removeEventListener('resize',fitOverlay);
    clearInterval(jpxLiftTimer); jpxLiftTimer=undefined;
    modeSignature=''; dropJpx(); setViewport(false); releaseMenus(); restoreJpx(); if(overlay) document.documentElement.style.overflow=pageOverflow||''; overlay?.remove(); overlay=undefined; frame=undefined; jpxBar=undefined;
    if(audioContext?.state==='running') audioContext.suspend().catch(()=>{});
    button?.classList.remove('is-open');
  }
  // ── 내 목소리 파일: 핸버스 쪽 브라우저 저장소(IndexedDB)에 보관 ──
  function voiceDb(){ return new Promise((ok,no)=>{ const r=indexedDB.open('hvss-voices',1); r.onupgradeneeded=()=>r.result.createObjectStore('v'); r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error); }); }
  async function voiceGet(){ try{ const db=await voiceDb(); return await new Promise(ok=>{ const q=db.transaction('v').objectStore('v').get('all'); q.onsuccess=()=>ok(q.result||{light:[],heavy:[]}); q.onerror=()=>ok({light:[],heavy:[]}); }); }catch{ return {light:[],heavy:[]}; } }
  async function voicePut(v){ try{ const db=await voiceDb(); await new Promise(ok=>{ const t=db.transaction('v','readwrite'); t.objectStore('v').put(v,'all'); t.oncomplete=ok; t.onerror=ok; }); }catch{} }
  async function sendVoices(){ const v=await voiceGet(); post('voices',{light:v.light||[],heavy:v.heavy||[],potion:v.potion||[]}); }
  let voiceChain=Promise.resolve();
  function saveVoices(data){ voiceChain=voiceChain.then(()=>saveVoicesNow(data)).catch(()=>{}); return voiceChain; }
  async function saveVoicesNow(data){
    let v=await voiceGet();
    if(data.clear) v={light:[],heavy:[],potion:[]};
    else if(data.group==='light'||data.group==='heavy'||data.group==='potion') v[data.group]=(Array.isArray(data.files)?data.files:[]).filter(f=>f&&f.buf instanceof ArrayBuffer&&f.buf.byteLength<=2*1024*1024).slice(0,12).map(f=>({name:String(f.name||''),buf:f.buf}));
    await voicePut(v); sendVoices();
  }
  // 0.16.42: 횡스크롤 화면에서 누른 키를 핸버스 페이지에 그대로 전달(JPX·jpx-plus 단축키용). 스크립트가 스스로 누르지는 않는다.
  function forwardKey(d){
    if(!['keydown','keypress','keyup'].includes(d.kind)||typeof d.key!=='string') return;
    const ev=new KeyboardEvent(d.kind,{key:d.key,code:String(d.code||''),shiftKey:!!d.shift,ctrlKey:!!d.ctrl,altKey:!!d.alt,metaKey:!!d.meta,repeat:!!d.repeat,bubbles:true,cancelable:true,composed:true});
    for(const [k,v] of [['keyCode',d.keyCode],['which',d.which],['charCode',d.charCode]]) { try{ Object.defineProperty(ev,k,{get:()=>Number(v)||0}); }catch{} }
    const target=(document.activeElement&&document.activeElement!==document.documentElement&&!document.activeElement.closest?.('#hvss-overlay'))?document.activeElement:(document.body||document.documentElement);
    target.dispatchEvent(ev);
    scheduleSync();
  }
  let uiReady=false;
  function onFrameLoad(){
    if (uiReady) return;
    uiReady=true;
    sentAssets.clear();
    sentPacks.clear();
    lastPostedSignature='';
    sync();
    sendVoices();
  }
  function onMessage(event){
    if(event.source!==frame?.contentWindow||!event.data||typeof event.data!=='object') return;
    if(event.data.type==='hv-side-scroll:ready') onFrameLoad();
    if(event.data.type==='hv-side-scroll-test:close') closeOverlay();
    if(event.data.type==='hv-side-scroll:refresh') { closeOverlay(); location.reload(); return; }
    if(event.data.type==='hv-side-scroll:continue') { continueBattle(); return; }
    if(event.data.type==='hv-side-scroll:voice-save') { saveVoices(event.data); return; }
    // 원래 결과창 보기: 횡스크롤을 닫고, 다음 라운드(결과창이 사라지면)에는 다시 자동으로 연다
    if(event.data.type==='hv-side-scroll:show-native') { closeOverlay(); nativeResultView=true; window.scrollTo(0,0); return; }
    if(event.data.type==='hv-side-scroll:command') { runCommand(String(event.data.key)); return; }
    if(event.data.type==='hv-side-scroll:jpx-toggle') { toggleJpx(); return; }
    if(event.data.type==='hv-side-scroll:key') { forwardKey(event.data); return; }
    if(event.data.type==='hv-side-scroll:jpx-panel') { ++jpxInput; jpxView=jpxView==='embed'?'full':'embed'; liftJpx(); scheduleSync(); return; }
    if(event.data.type==='hv-side-scroll:jpx-covered') {
      jpxCovered=event.data.covered===true;
      liftJpx();
      return;
    }
    if(event.data.type==='hv-side-scroll:jpx-rect') { const r=event.data; jpxRect={x:+r.x||0,y:+r.y||0,w:+r.w||0,h:+r.h||0}; liftJpx(); return; }
    if(event.data.type==='hv-side-scroll:quick') {
      const q=quickSlots().find(q=>q.id===event.data.id && q.src===event.data.src);
      if(q) clickNative(q.slot);
      else scheduleSync();
      return;
    }
    if(event.data.type==='hv-side-scroll:target') {
      const card=document.getElementById(String(event.data.id));
      if(!card||!/^mkey_\d+$/.test(card.id)) return;
      if(attackTargetPendingUntil>Date.now()) {
        attackTargetPendingUntil=0;
        // 원본 공격 명령이 전투 UI에 반영된 다음 실제 몬스터 카드를 지정한다.
        setTimeout(()=>clickNative(card),100);
      } else clickNative(card);
      return;
    }
    if(event.data.type==='hv-side-scroll:setting'){ const k=event.data.key, v=+event.data.value;
      if(k==='monsterScale'&&Number.isFinite(v)) settings.monsterScale=Math.min(3,Math.max(.5,v));
      if(k==='heroScale'&&Number.isFinite(v)) settings.heroScale=Math.min(2,Math.max(.5,v));
      if(k==='heroStyle'&&HERO_PACKS[event.data.value]) { settings.heroStyle=event.data.value; settings.heroChar='auto'; }
      if(k==='heroChar'&&typeof event.data.value==='string') settings.heroChar=event.data.value;
      if(k==='soundPack'&&typeof event.data.value==='string') settings.soundPack=event.data.value;
      if(k==='map'&&(event.data.value==='auto'||MAP_IDS.includes(event.data.value))) settings.map=event.data.value;
      if(k==='bgm'&&Number.isFinite(v)) settings.bgm=Math.min(1,Math.max(0,v));
      if(k==='hitVoice') settings.hitVoice=event.data.value!==false&&event.data.value!=='off';
      if(k==='quality') settings.quality=event.data.value==='performance'?'performance':'quality';
      saveSettings(); sync(); return; }
    if(event.data.type==='hv-side-scroll:res-keep'){
      const d=event.data, arr=v=>Array.isArray(v)?v.map(String):[];
      runResources('keep',{main:String(d.main||''),sub:String(d.sub||''),extra:arr(d.extra),skip:arr(d.skip)});
      return;
    }
    if(event.data.type==='hv-side-scroll:res-reset'){ runResources('reset'); return; }
    if(event.data.type==='hv-side-scroll:res-clear'){ runResources('clear'); return; }
    if(event.data.type==='hv-side-scroll:res-resume'){ runResources('resume'); return; }
    if(event.data.type==='hv-side-scroll:sound-toggle'){settings.sound=!settings.sound;saveSettings();sync();}
  }
  // 모바일(태블릿) 브라우저가 페이지를 축소해 보여 줄 때도 보이는 화면 전체를 덮는다
  let jpxLiftTimer;
  function fitOverlay(){
    if(!overlay) return;
    requestAnimationFrame(()=>{ if(overlay) liftJpx(); });
    const vv=window.visualViewport;
    if(!vv){ return; }
    Object.assign(overlay.style,{inset:'auto',left:`${vv.offsetLeft}px`,top:`${vv.offsetTop}px`,width:`${vv.width}px`,height:`${vv.height}px`});
  }
  function openOverlay(){
    if(overlay || document.getElementById('hvcb-overlay')) return;
    // Remember the selected view only for this page, including a manual dismissal.
    document.documentElement.dataset.hvBattleView='hvss';
    nativeResultView=false;
    ensureAudio();
    const shell=document.createElement('div'); shell.id='hvss-overlay';
    Object.assign(shell.style,{position:'fixed',inset:'0',margin:'0',maxWidth:'none',zIndex:'2147483646',display:'block',width:'100vw',height:'100vh',height:'100dvh',background:'#0b0d13',overflow:'hidden'});
    // JPX: 오른쪽 아래 둥근 버튼. 누르면 원래 JPX 창이 펼쳐지고, 수동/자동 버튼은 항상 크게 보인다
    const dock=buildJpxDock();
    const bar=dock.panel;
    const close=document.createElement('button'); close.type='button'; close.textContent='×'; close.setAttribute('aria-label','횡스크롤 닫기'); Object.assign(close.style,{position:'absolute',top:'max(5px, env(safe-area-inset-top))',right:'max(8px, env(safe-area-inset-right))',zIndex:'2147483647',width:'38px',height:'38px',border:'1px solid #8e8a9d',borderRadius:'10px',background:'#171a27ed',color:'#f4f1e8',font:'28px/1 system-ui,sans-serif',cursor:'pointer'}); close.addEventListener('click',closeOverlay);
    const child=document.createElement('iframe'); child.title='핸버스 횡스크롤 전투'; child.setAttribute('sandbox','allow-scripts'); child.setAttribute('allow','autoplay'); child.setAttribute('referrerpolicy','no-referrer'); Object.assign(child.style,{position:'absolute',inset:'0',display:'block',width:'100%',height:'100%',border:'0',zIndex:'1'}); child.srcdoc=UI_DOCUMENT;
    // Normal iframe clicks stay inside its document and never reach this listener.
    child.addEventListener('click',e=>{
      if (!e.isTrusted || e.target!==child || child!==frame || !uiReady || e.button!==0) return;
      const rect=child.getBoundingClientRect();
      post('frame-click',{x:e.clientX-rect.left,y:e.clientY-rect.top});
    });
    shell.append(child,dock.root); document.documentElement.append(shell);
    ensureMenuStyle(); setViewport(true);
    pageOverflow=document.documentElement.style.overflow; document.documentElement.style.overflow='hidden';
    jpxRect=null; jpxCovered=false; jpxView='embed';
    uiReady=false; overlay=shell;frame=child;jpxBar=bar;jpxDock=dock.root;button?.classList.add('is-open');
    if(!window.__hvssGestureRelay){ window.__hvssGestureRelay=true; for(const t of ['pointerup','touchend','click','keydown']) window.addEventListener(t,()=>{ if(overlay) post('gesture'); },true); }
    liftJpx(); fitOverlay(); jpxLiftTimer=setInterval(()=>{ if(overlay) liftJpx(); },1000); window.visualViewport?.addEventListener('resize',fitOverlay); window.visualViewport?.addEventListener('scroll',fitOverlay); window.addEventListener('resize',fitOverlay);
    window.addEventListener('message',onMessage); child.addEventListener('load',onFrameLoad);
    previousLogRows=readLogRows();
    if (!started) runResources('auto');
    dockJpx(); sync();
    // 0.5초 폴링 대신 전투 화면이 실제로 바뀔 때만 갱신한다. 횡스크롤 화면은 body 밖에 있어 자기 변경에는 반응하지 않는다.
    pageObserver=new MutationObserver(records => {
      let widgetChanged=false, battleChanged=false;
      for (const record of records) {
        if (record.attributeName==='style' && record.target===jpxHost &&
            jpxHost?.getAttribute('style')===jpxWrittenStyle) continue;
        if (jpxHost && jpxHost.contains(record.target)) {
          widgetChanged=true;
          if (jpxHost.querySelector('#battle_right,#textlog')) battleChanged=true;
        }
        else battleChanged=true;
      }
      if (widgetChanged) {
        cancelAnimationFrame(jpxFrame); jpxFrame=0;
        refreshWidget();
      }
      if (battleChanged) scheduleSync();
    });
    pageObserver.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','width','src','class','data-battle-state','aria-pressed','hidden','disabled','aria-disabled']});
    window.addEventListener('jpx_ctrlWidget_update',scheduleWidget);
    // 놓친 변경을 대비한 느린 안전 갱신(변화가 없으면 메시지를 보내지 않음)
    timer=setInterval(scheduleSync,3000);
  }
  let button;
  // 전투 화면이면 바로 연다. 닫으면 이 페이지에서는 다시 열지 않고, 오른쪽 위 버튼으로 다시 열 수 있다.
  // 매크로 확인(포니 퀴즈)이 뜨면 화면을 비켜 준다
  const riddleUp=()=>{ const r=document.getElementById('riddlemaster'); if(!r) return false; const b=r.getBoundingClientRect(); return b.height>40 && b.width>100 && getComputedStyle(r).visibility!=='hidden' && Boolean(r.querySelector('img,input')); };
  function battlePresent(){ return gameCards().length>0 && !riddleUp(); }
  setTimeout(()=>console.info('[핸버스 횡스크롤]', {version:'0.16.67', monsterCards:gameCards().length, riddle:riddleUp(), jpxFound:Boolean(findJpxWidget()||findJpxText()), realm:REALM}), 2000);
  function autoOpen(){
    if(document.documentElement.dataset.hvBattleView==='hvcb' || document.getElementById('hvcb-overlay')) { if(host) host.style.display=battlePresent()?'':'none'; return; }
    if(nativeResultView && !readCompletion()) { nativeResultView=false; dismissedForPage=false; } if(!overlay && !dismissedForPage && battlePresent()) openOverlay(); if(host) host.style.display=battlePresent()?'':'none'; }
  let host;
  function addLauncher(){
    document.documentElement.style.setProperty('--hvss-launcher-offset','46px');
    host=document.createElement('div'); host.id='hvss-launcher'; Object.assign(host.style,{position:'fixed',right:'12px',top:'max(12px, env(safe-area-inset-top))',zIndex:'2147483645'});
    const launch=document.createElement('button'); launch.type='button'; launch.textContent='⚔ 횡스크롤'; launch.title='핸버스 횡스크롤 전투 열기'; Object.assign(launch.style,{padding:'8px 12px',border:'1px solid #c9a66a',borderRadius:'9px',background:'linear-gradient(180deg,#403329,#211c20)',color:'#ffe6b1',font:'700 13px system-ui,sans-serif',boxShadow:'0 3px 12px #0008',cursor:'pointer'}); launch.addEventListener('click',()=>{dismissedForPage=false;openOverlay();}); host.append(launch); document.documentElement.append(host); button=launch;
  }
  function start(){
    addLauncher(); autoOpen();
    // Prepare the first encounter on a non-battle page without scanning IDB on every visit.
    if (!started && !battlePresent()) {
      try {
        if (!localStorage.getItem(pauseKey) && localStorage.getItem(readyKey)!==manifest()) runResources('auto');
      } catch {}
    }
    // 전투가 늦게 그려지는 경우를 위해 잠깐 동안만 확인한다
    // 전투가 늦게 그려지거나 퀴즈가 끝난 뒤 다시 열 수 있도록 페이지 변화를 가볍게 지켜본다
    let pending=false; const watch=new MutationObserver(()=>{ if(overlay||pending) return; pending=true; requestAnimationFrame(()=>{ pending=false; autoOpen(); }); });
    watch.observe(document.body,{childList:true,subtree:true});
    // 0.16.42: 포니 퀴즈를 푼 뒤 화면 변화가 없어도 다시 열리게 가볍게 확인(직접 닫은 경우는 열지 않음)
    setInterval(()=>{ if(!overlay&&(!dismissedForPage||nativeResultView)) autoOpen(); },1500);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true}); else start();
})();
