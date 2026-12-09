// ==UserScript==
// @name         HentaiVerse Side Scroll
// @name:ko      핸버스 횡스크롤
// @namespace    local.hentaiverse.side-scroll
// @version      0.5.1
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
  const PLAYER_ART = __HVS_PLAYER_ART__;
  const MONSTER_PORTRAITS = __HVS_MONSTER_PORTRAITS__;
  const SYSTEM_MONSTER_PORTRAITS = __HVS_SYSTEM_MONSTER_PORTRAITS__;
  const SETTINGS_KEY = 'hvss-settings-v1';
  const gameStyleProperties = ['position','inset','top','right','bottom','left','float','grid-column','grid-row','order','width','height','min-height','max-height','max-width','margin','z-index','transform','overflow'];
  const settings = readSettings();
  let overlay, frame, jpxBar, timer, latestState, previousLogRows = [], activeWidget, widgetHome;
  let pageObserver, syncQueued = false, lastPostedSignature = '', lastHp = new Map(), hpDrop = new Map();
  let sentAssets = new Set(), shownRound = 0, shownTotal = 0, lastSoundRound = 0;
  const ORDINARY_KEYS = Object.keys(MONSTER_PORTRAITS.ordinary);
  const roundPattern = /(?:Round|라운드)\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/i;
  let audioContext, activeVoices = 0;
  const seenCombatEvents = new Set();

  function readSettings() {
    try { return { sound: JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}').sound !== false }; }
    catch { return { sound:true }; }
  }
  function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }
  function ensureAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioContext || audioContext.state === 'closed') audioContext = new Ctx();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  }
  // ── 효과음 (메이플·테일즈위버 느낌을 참고해 직접 합성한 소리, 외부 음원 없음) ──
  let noiseBuffer;
  function noise() {
    if (noiseBuffer) return noiseBuffer;
    noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate * .6, audioContext.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return noiseBuffer;
  }
  function out(gainValue, at) {
    const g = audioContext.createGain();
    g.gain.setValueAtTime(.0001, at);
    g.gain.linearRampToValueAtTime(gainValue, at + .004);
    g.connect(audioContext.destination);
    return g;
  }
  function tone(type, f0, f1, at, dur, vol) {
    const o = audioContext.createOscillator(), g = out(vol, at);
    o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
    g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    o.connect(g); o.start(at); o.stop(at + dur + .02);
  }
  function hiss(filterType, f0, f1, q, at, dur, vol) {
    const src = audioContext.createBufferSource(), f = audioContext.createBiquadFilter(), g = out(vol, at);
    src.buffer = noise(); f.type = filterType; f.Q.value = q;
    f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + dur);
    g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    src.connect(f).connect(g); src.start(at, Math.random() * .3, dur + .05);
  }
  const lastSfx = new Map();
  function sfx(name, opts = {}) {
    if (!settings.sound || !audioContext || audioContext.state !== 'running') return;
    const now = audioContext.currentTime;
    if (now - (lastSfx.get(name) ?? -1) < .04) return;  // 같은 소리가 한꺼번에 몰려 뭉개지지 않게
    lastSfx.set(name, now);
    const t = now + (opts.delay || 0);
    switch (name) {
      case 'swing':   // 휘두르는 바람 소리
        hiss('bandpass', 700, 2600, 1.2, t, .16, .16); break;
      case 'cast':    // 불 마법 영창: 반짝이는 상승음 + 점화
        [523, 659, 784, 1047].forEach((f, k) => tone('triangle', f, f * 1.01, t + k * .045, .22, .07));
        hiss('bandpass', 400, 3200, .8, t + .12, .3, .12); break;
      case 'hit':     // 일반 타격: 짧고 경쾌한 '탁'
        hiss('highpass', 3000, 1800, .7, t, .045, .32);
        tone('square', 1450, 620, t, .065, .07);
        if (opts.heavy) tone('sine', 170, 60, t, .14, .35);
        break;
      case 'boom':    // 마법 적중: 폭발
        hiss('lowpass', 1600, 160, .6, t, .34, .42);
        tone('sine', 110, 40, t, .3, .45);
        tone('triangle', 880, 300, t, .12, .06); break;
      case 'crit':    // 치명타: 맑은 종소리를 덧입힘
        tone('sine', 2093, 2093, t, .28, .09); tone('sine', 3136, 3136, t + .03, .24, .06); break;
      case 'hurt':    // 피격: 둔탁한 소리
        tone('sawtooth', 220, 70, t, .16, .14); hiss('lowpass', 900, 200, .5, t, .12, .2); break;
      case 'kill':    // 처치: 톡 터지며 내려가는 소리 + 반짝
        tone('sine', 900, 260, t, .22, .2); tone('triangle', 1568, 1568, t + .08, .18, .07); tone('triangle', 2093, 2093, t + .14, .2, .06); break;
      case 'round':   // 라운드 시작: 짧은 팡파르
        [523, 659, 784, 1047].forEach((f, k) => tone('square', f, f, t + k * .07, .12, .05)); break;
    }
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
  function stableHash(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return hash >>> 0;
  }
  // 같은 몬스터(MID, 없으면 이름)는 어느 칸에 나와도 항상 같은 그림을 쓴다.
  function portraitFor(mid, name) {
    const systemKey = SYSTEM_MONSTER_PORTRAITS[String(mid)] || '';
    const rarity = systemKey ? (systemKey.startsWith('rare-') ? 'rare' : 'elite') : 'normal';
    if (!ORDINARY_KEYS.length) return { key:'', rarity };
    // 네임드도 같은 스프라이트 세트를 쓰고, 화면에서 금색 오라와 큰 크기로 구분한다
    const seed = Number.isFinite(mid) ? String(mid) : String(name || '').toLowerCase();
    return { key:`ordinary:${ORDINARY_KEYS[stableHash(seed) % ORDINARY_KEYS.length]}`, rarity };
  }
  function assetSource(key) {
    if (key === 'player') return PLAYER_ART;
    const [group, name] = key.split(':');
    return (group === 'elite' ? MONSTER_PORTRAITS.elite : MONSTER_PORTRAITS.ordinary)[name] || '';
  }
  // 큰 이미지 문자열은 iframe마다 한 번만 보낸다. 이후 상태에는 키만 담는다.
  function sendAsset(key) {
    if (!key || sentAssets.has(key) || !frame?.contentWindow) return;
    const src = assetSource(key);
    if (!src) return;
    sentAssets.add(key);
    post('asset', { key, src });
  }
  function readRound(rows) {
    const battle = document.querySelector('#battle_main') || document.querySelector('#battle_right');
    const raw = roundPattern.exec(battle?.textContent || '') || rows.map(({line}) => roundPattern.exec(line)).find(Boolean);
    if (raw && Number(raw[1]) > 0 && Number(raw[1]) <= Number(raw[2])) { shownRound = Number(raw[1]); shownTotal = Number(raw[2]); }
    return { round:shownRound, total:shownTotal };
  }
  // 플레이어 체력·마나·스피릿 (헨버스 전투 그래픽의 읽기 방식을 단순화)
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
    return [...(document.querySelector('#textlog')?.querySelectorAll('tr') || [])].slice(0,100).map(row=>({row,line:row.textContent.trim().replace(/\s+/g,' ')}));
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
  function completionControl() {
    const pane=document.getElementById('pane_completion');
    if(!pane || !pane.getClientRects().length) return null;
    const img=pane.querySelector('img[src*="finishbattle"],img[src*="nextround"],img[src*="continue"],img[src*="arenacontinue"]');
    const target=img?.closest('[onclick],a[href],button') || img || pane.querySelector('[onclick],a[href],button,input[type="button"],input[type="submit"]');
    if(!target) return null;
    const src=img?.getAttribute('src')||'';
    return { target, kind:/nextround|continue/i.test(src)?'next':'finish' };
  }
  function continueBattle() {
    const control=completionControl();
    // 다음 라운드면 화면을 그대로 두고, 전투가 끝나면 닫은 뒤 원래 버튼을 누른다
    if(control?.kind==='next'){ control.target.click(); return; }
    closeOverlay();
    if(control){ control.target.click(); return; }
    // 버튼을 못 찾으면 핸버스 메인으로 이동
    location.href=location.origin+(/^\/isekai(?:\/|$)/i.test(location.pathname)?'/isekai/':'/');
  }
  function readBattleState(rows) {
    const cards = gameCards();
    const spawned = parseSpawnedMonsters(rows);
    const monsters = cards.map((card, index) => {
      const match = /^mkey_(\d+)$/i.exec(card.id);
      const slotIndex = match ? Number(match[1]) - 1 : index;
      const slot = slotIndex >= 0 && slotIndex < 26 ? String.fromCharCode(65 + slotIndex) : String.fromCharCode(65 + index);
      const name = nativeMonsterName(card);
      const image = portraitFor(spawned.get(slot), name);
      return {
        id:card.id, name, hp:readHp(card), portraitKey:image.key,
        rarity:image.rarity, slot, defeated:card.classList.contains('hv-battle-defeated'),
      };
    });
    const clock = [...document.querySelectorAll('#textlog, #battle_right, #battle_left')]
      .map(node => node.querySelector('#clock, .hv-hit-feedback-time')?.textContent.trim() || '')
      .find(Boolean) || '';
    const completion = document.querySelector('#pane_completion');
    return {
      type:'hv-side-scroll:state', battleActive:cards.length > 0, playerTurn:/^ready\b/i.test(clock), clock,
      ...readRound(rows), player:{name:'불법사',artKey:'player',...readVitals()}, monsters,
      completion:completion?.getClientRects().length ? completion.innerText.trim().replace(/\s+/g,' ').slice(0,240) || '전투 종료' : '',
      completionAction:completionControl()?.kind || '',
      battleType:/isekai/i.test(location.pathname) ? 'Isekai' : 'HentaiVerse', soundEnabled:settings.sound,
    };
  }
  function post(type, payload = {}) {
    if (frame?.contentWindow) frame.contentWindow.postMessage({type:`hv-side-scroll:${type}`,...payload}, '*');
  }
  function sync() {
    if (!overlay?.isConnected) return;
    const rows = readLogRows();
    latestState = readBattleState(rows);
    // 직전 상태와 비교해 체력이 줄어든 양을 기록한다. 같은 이름 몬스터 중 실제로 맞은 쪽을 고를 때 쓴다.
    for (const m of latestState.monsters) if (m.hp === 0 && (lastHp.get(m.id) ?? 0) > 0) sfx('kill', { delay:.3 });
    if (latestState.round && latestState.round !== lastSoundRound) { if (lastSoundRound) sfx('round'); lastSoundRound = latestState.round; }
    hpDrop = new Map(latestState.monsters.map(m => [m.id, Number.isFinite(lastHp.get(m.id)) && Number.isFinite(m.hp) ? lastHp.get(m.id) - m.hp : 0]));
    lastHp = new Map(latestState.monsters.map(m => [m.id, m.hp]));
    sendAsset('player');
    latestState.monsters.forEach(m => sendAsset(m.portraitKey));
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
    const cards=gameCards().filter(card=>!card.classList.contains('hv-battle-defeated')).map(card=>({card,name:normalizeMonster(nativeMonsterName(card))})).filter(({name})=>name);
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
    for(const {line} of fresh){
      const cast=/^You cast (.+?)\.?$/i.exec(line);
      if(cast){ post('events',{events:[{kind:'player-action',action:'skill'}]}); playCombatTone('magic'); continue; }
      const use=/^You (?:use|perform|execute|activate)\b/i.test(line);
      const didAttack=/^You (?:hit|crit(?:ically hit)?|counter(?:-attack)?|glance|strike)\b/i.test(line);
      if(use || didAttack){ post('events',{events:[{kind:'player-action',action:use?'skill':'attack'}]}); if(didAttack||use) playCombatTone(use?'skill':'normal'); }
      const amount=damageAmount.exec(line);
      if(!amount) continue;
      const clause=line.slice(0,amount.index).trim();
      const verb=amount[0].split(/\s/,1)[0].toLowerCase();
      if(incomingHit.test(clause)||incomingHit.test(`${clause} ${verb}`)){
        post('events',{events:[{kind:'player-hit',amount:amount[1],critical:/\b(?:crit\w*|blasts)\b/i.test(clause)}]});
        playCombatTone('incoming',amount[2]||'incoming'); continue;
      }
      const active=outgoingHit.exec(clause);
      const passive=passiveTarget.exec(verb==='for'?clause:`${clause} ${verb}`);
      const effect=effectTarget.exec(clause);
      const target=(active?.[2] || passive?.[1] || effect?.[1] || '').replace(/[,;]?\s+(?:causing|dealing)\s*$/i,'').replace(/[,:;]+$/,'').trim();
      if(!target || /^(?:you|yourself)(?:\s|$)/i.test(target)) continue;
      const card=findTargetCard(target);
      if(card){ post('events',{events:[{kind:'monster-hit',id:card.id,amount:amount[1],critical:/\b(?:crit\w*|blasts)\b/i.test(clause),action:use?'skill':didAttack?'normal':'magic'}]}); const kind=use?'skill':didAttack?'normal':'magic'; const crit=/\b(?:crit\w*|blasts)\b/i.test(clause); if(kind==='normal') sfx('hit',{delay:.22,heavy:/crush|slam|smash|slash|pierc|blunt|physical/i.test(amount[2]||'')}); else sfx('boom',{delay:.26}); if(crit) sfx('crit',{delay:.26}); }
    }
  }

  function findJpxWidget() {
    const nodes=[...document.querySelectorAll('#ctrl-widget,.jpx-control-widget')].filter(node=>node.isConnected && !node.closest('.hv-battle-grid .hv-battle-card'));
    const visible=nodes.filter(node=>{const s=getComputedStyle(node),b=node.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)!==0&&b.width>0&&b.height>0;});
    const pool=visible.length?visible:nodes;
    return pool.find(node=>node.id==='ctrl-widget') || pool.find(node=>!pool.some(other=>other!==node&&other.contains(node))) || pool[0] || null;
  }
  function dockJpx() {
    const widget=findJpxWidget();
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
  let dismissedForPage=false, pageOverflow='';
  function closeOverlay() {
    dismissedForPage=true;
    if(timer) clearInterval(timer); timer=undefined;
    pageObserver?.disconnect(); pageObserver=undefined; window.removeEventListener('jpx_ctrlWidget_update',scheduleSync);
    sentAssets=new Set(); lastPostedSignature=''; lastHp=new Map(); hpDrop=new Map();
    if(frame) frame.removeEventListener('load',onFrameLoad);
    window.removeEventListener('message',onMessage);
    restoreJpx(); if(overlay) document.documentElement.style.overflow=pageOverflow||''; overlay?.remove(); overlay=undefined; frame=undefined; jpxBar=undefined;
    if(audioContext?.state==='running') audioContext.suspend().catch(()=>{});
    button?.classList.remove('is-open');
  }
  function onFrameLoad(){sentAssets=new Set();lastPostedSignature='';sync();}
  function onMessage(event){
    if(event.source!==frame?.contentWindow||!event.data||typeof event.data!=='object') return;
    if(event.data.type==='hv-side-scroll:ready') onFrameLoad();
    if(event.data.type==='hv-side-scroll-test:close') closeOverlay();
    if(event.data.type==='hv-side-scroll:continue') { continueBattle(); return; }
    if(event.data.type==='hv-side-scroll:sound-toggle'){settings.sound=!settings.sound;saveSettings();sync();}
  }
  function openOverlay(){
    if(overlay) return;
    ensureAudio();
    const shell=document.createElement('div'); shell.id='hvss-overlay';
    Object.assign(shell.style,{position:'fixed',inset:'0',zIndex:'2147483646',display:'block',width:'100vw',height:'100vh',height:'100dvh',background:'#0b0d13',overflow:'hidden'});
    // JPX 조작부는 화면 오른쪽 아래에 떠 있는 창으로, 전투 화면보다 위에 둔다
    const bar=document.createElement('div'); bar.id='hvss-jpx-dock'; Object.assign(bar.style,{position:'absolute',right:'max(10px, env(safe-area-inset-right))',bottom:'max(10px, env(safe-area-inset-bottom))',zIndex:'2',width:'min(560px, calc(100vw - 20px))',maxHeight:'min(46vh, 420px)',overflow:'auto',padding:'8px',borderRadius:'12px',background:'#10131bee',border:'1px solid #ffd36a40',boxShadow:'0 10px 30px #000c',backdropFilter:'blur(4px)'});
    const close=document.createElement('button'); close.type='button'; close.textContent='×'; close.setAttribute('aria-label','횡스크롤 닫기'); Object.assign(close.style,{position:'absolute',top:'max(5px, env(safe-area-inset-top))',right:'max(8px, env(safe-area-inset-right))',zIndex:'2147483647',width:'38px',height:'38px',border:'1px solid #8e8a9d',borderRadius:'10px',background:'#171a27ed',color:'#f4f1e8',font:'28px/1 system-ui,sans-serif',cursor:'pointer'}); close.addEventListener('click',closeOverlay);
    const child=document.createElement('iframe'); child.title='핸버스 횡스크롤 전투'; child.setAttribute('sandbox','allow-scripts'); child.setAttribute('referrerpolicy','no-referrer'); Object.assign(child.style,{position:'absolute',inset:'0',display:'block',width:'100%',height:'100%',border:'0',zIndex:'1'}); child.srcdoc=UI_DOCUMENT;
    shell.append(child,bar); document.documentElement.append(shell);
    pageOverflow=document.documentElement.style.overflow; document.documentElement.style.overflow='hidden';
    overlay=shell;frame=child;jpxBar=bar;button?.classList.add('is-open');
    window.addEventListener('message',onMessage); child.addEventListener('load',onFrameLoad);
    previousLogRows=readLogRows();
    dockJpx(); sync();
    // 0.5초 폴링 대신 전투 화면이 실제로 바뀔 때만 갱신한다. 횡스크롤 화면은 body 밖에 있어 자기 변경에는 반응하지 않는다.
    pageObserver=new MutationObserver(scheduleSync);
    pageObserver.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','width','src','class']});
    window.addEventListener('jpx_ctrlWidget_update',scheduleSync);
    // 놓친 변경을 대비한 느린 안전 갱신(변화가 없으면 메시지를 보내지 않음)
    timer=setInterval(scheduleSync,3000);
  }
  let button;
  // 전투 화면이면 바로 연다. 닫으면 이 페이지에서는 다시 열지 않고, 오른쪽 위 버튼으로 다시 열 수 있다.
  function battlePresent(){ return gameCards().length>0 || Boolean(document.querySelector('#textlog')); }
  function autoOpen(){ if(!overlay && !dismissedForPage && battlePresent()) openOverlay(); if(host) host.style.display=battlePresent()?'':'none'; }
  let host;
  function addLauncher(){
    host=document.createElement('div'); host.id='hvss-launcher'; Object.assign(host.style,{position:'fixed',right:'12px',top:'max(12px, env(safe-area-inset-top))',zIndex:'2147483645'});
    const launch=document.createElement('button'); launch.type='button'; launch.textContent='⚔ 횡스크롤'; launch.title='핸버스 횡스크롤 전투 열기'; Object.assign(launch.style,{padding:'8px 12px',border:'1px solid #c9a66a',borderRadius:'9px',background:'linear-gradient(180deg,#403329,#211c20)',color:'#ffe6b1',font:'700 13px system-ui,sans-serif',boxShadow:'0 3px 12px #0008',cursor:'pointer'}); launch.addEventListener('click',()=>{dismissedForPage=false;openOverlay();}); host.append(launch); document.documentElement.append(host); button=launch;
  }
  function start(){
    addLauncher(); autoOpen();
    // 전투가 늦게 그려지는 경우를 위해 잠깐 동안만 확인한다
    if(!overlay){ const watch=new MutationObserver(()=>{ autoOpen(); if(overlay) watch.disconnect(); }); watch.observe(document.body,{childList:true,subtree:true}); setTimeout(()=>watch.disconnect(),15000); }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true}); else start();
})();
