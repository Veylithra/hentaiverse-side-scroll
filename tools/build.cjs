const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
// Keep multiline translation keys identical on Windows and Linux.
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
// HVS_LANG=ko|en|ja|zh-CN|zh-TW 로 언어별 독립 설치 스크립트를 빌드한다.
const LANG = process.env.HVS_LANG || 'ko';
const EN_I18N = LANG === 'ko' ? null : require('./i18n-en.cjs');
const LOCALE_I18N = ['ja', 'zh-CN', 'zh-TW'].includes(LANG) ? require(`./i18n-${LANG}.cjs`) : null;
if (!['ko', 'en', 'ja', 'zh-CN', 'zh-TW'].includes(LANG)) throw new Error(`Unsupported HVS_LANG: ${LANG}`);
function tr(text, list, strict = true) {
  for (const [from, to] of list || []) {
    if (!text.includes(from)) {
      if (strict) throw new Error(`i18n: 원문을 못 찾음 → ${from.slice(0, 80)}`);
      console.warn(`i18n: locale string not found → ${from.slice(0, 80)}`);
      continue;
    }
    text = text.split(from).join(to);
  }
  return text;
}
const resourceText = Object.fromEntries(Object.entries(require('./resource-text.json')).map(([key,values])=>
  [key,values[['ko','en','ja','zh-CN','zh-TW'].indexOf(LANG)]]));
const readSrc = p => {
  let text = read(p);
  if (EN_I18N) text = tr(text, EN_I18N[p]);
  if (LOCALE_I18N) text = tr(text, LOCALE_I18N[p], false);
  return text.replaceAll('__HVS_RESOURCE_TEXT__', JSON.stringify(resourceText))
    .replaceAll('__HVS_DELETE__', resourceText.clear).replaceAll('__HVS_HELP__', resourceText.help);
};
const mime = p => p.endsWith('.gif') ? 'image/gif' : p.endsWith('.png') ? 'image/png' : p.endsWith('.webp') ? 'image/webp' : 'image/svg+xml';
const data = p => `data:${mime(p)};base64,${(p.endsWith('.svg') ? Buffer.from(read(p), 'utf8') : fs.readFileSync(path.join(root,p))).toString('base64')}`;
// ── 에셋 묶음(0.16.48): 큰 그림·소리는 dist/packs/assets/<이름>.json 으로 따로 내보내고, 스크립트에는 '@이름/키' 참조만 넣는다 ──
const crypto0 = require('node:crypto');
const packs = {};             // 이름 → { 키: 데이터 }
const packMeta = {};          // 이름 → { cat, label }
const ref = (pack, key, value) => { (packs[pack] ||= {})[key] = value; return `@${pack}/${key}`; };
// ComfyUI로 만든 일반 몬스터 스프라이트(분류별)가 있으면 기존 초상 대신 쓴다
const ordinary = JSON.parse(read('assets/monsters/ordinary.json'));
// 오른쪽 몬스터 목록용: 원래 핸버스 그래픽 초상(일반 13 + 네임드 33)
const cardArt = { normal: { ...ordinary }, elite: JSON.parse(read('assets/monsters/elite.json')) };
// 일반 13종 몬스터 카드: 새 그림의 눈 부분 아이콘
for (const key of Object.keys(cardArt.normal)) {
  const icon = `assets/generated/general-icons/${key}.webp`;
  cardArt.normal[key] = ref('monsters', `cn-${key}`, fs.existsSync(path.join(root, icon)) ? data(icon) : cardArt.normal[key]);
}
for (const key of Object.keys(cardArt.elite)) cardArt.elite[key] = ref('monsters', `ce-${key}`, cardArt.elite[key]);
for (const key of Object.keys(ordinary)) {
  const file = `assets/generated/monster-${key}.webp`;
  ordinary[key] = ref('monsters', `o-${key}`, fs.existsSync(path.join(root, file)) ? data(file) : ordinary[key]);
}
packMeta.monsters = { cat: 'core', label: '몬스터 그림' };
let html = readSrc('src/ui/index.html');
const css = (read('src/ui/style.css') + '\n' + read('src/ui/fxplus.css')).replaceAll('__HVS_STAGE_BG__', data('assets/generated/stage-cave.webp'));
// Bundle impact art from this project, independently of downloaded hero and monster packs.
const fx = Object.fromEntries(['slash','cross','fire','cold','elec','wind','holy','dark','spark','crit','shatter','heal']
  .map(name => [name, data('assets/impact/' + name + '.webp')]));
// 효과음 묶음: assets/sounds/<묶음>/<소리이름>.wav|mp3|ogg|m4a + pack.json(이름·음량). 파일만 바꿔 넣고 빌드하면 교체된다.
const audioMime = p => p.endsWith('.mp3') ? 'audio/mpeg' : p.endsWith('.ogg') ? 'audio/ogg' : p.endsWith('.m4a') ? 'audio/mp4' : 'audio/wav';
const sounds = {};
const soundRoot = path.join(root, 'assets/sounds');
if (fs.existsSync(soundRoot)) for (const pack of fs.readdirSync(soundRoot).sort()) {
  const dir = path.join(soundRoot, pack);
  if (!fs.statSync(dir).isDirectory()) continue;
  const meta = fs.existsSync(path.join(dir, 'pack.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8')) : {};
  const files = {};
  for (const f of fs.readdirSync(dir).sort()) {
    const m = /^(.+)\.(wav|mp3|ogg|m4a)$/i.exec(f);
    if (m) files[m[1]] = `data:${audioMime(f.toLowerCase())};base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;
  }
  if (Object.keys(files).length) {
    // 스크립트에는 이름·음량만, 소리 파일은 sfx-<묶음> 으로. 폴더를 하나 더 넣으면 리소스 관리에 항목이 저절로 생긴다
    sounds[pack] = { label: meta.label || pack, volume: meta.volume || {}, files: {} };
    packs[`sfx-${pack}`] = { files }; packMeta[`sfx-${pack}`] = { cat: 'sfx', label: meta.label || pack };
  }
}
// 맵(배경)과 맵별 BGM: assets/stages/<맵>.webp, assets/bgm/<맵>.opus (동굴 배경은 CSS 기본값)
// 맵은 assets/bgm/<맵>.opus 또는 assets/stages/<맵>.webp 가 있으면 저절로 생긴다(이름은 assets/maps.json 에서). 그림·음악은 map-<맵> 묶음으로
const stages = {}, bgm = {};
const mapLabels = fs.existsSync(path.join(root, 'assets/maps.json')) ? JSON.parse(read('assets/maps.json')) : {};
const mapIds = [...new Set(['cave', ...['assets/stages', 'assets/bgm'].flatMap(d => fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).map(f => (/^([\w-]+)\.(?:webp|opus)$/.exec(f) || [])[1]).filter(Boolean) : [])])];
for (const m of mapIds) {
  const img = `assets/stages/${m}.webp`, mus = `assets/bgm/${m}.opus`, body = {};
  if (fs.existsSync(path.join(root, img))) body.stage = data(img);
  if (fs.existsSync(path.join(root, mus))) body.bgm = `data:audio/ogg;base64,${fs.readFileSync(path.join(root, mus)).toString('base64')}`;
  packs[`map-${m}`] = body; packMeta[`map-${m}`] = { cat: 'map', label: mapLabels[m]?.label || m };
}
const js = readSrc('src/ui/app.js').replace('/*@FXPLUS@*/', () => read('src/ui/fxplus.js')).replace('__HVS_STAGES__', JSON.stringify(stages)).replace('__HVS_BGM__', JSON.stringify(bgm)).replace('__HVS_FX__', JSON.stringify(fx)).replace('__HVS_SOUNDS__', JSON.stringify(sounds));
const portrait = data('assets/placeholders/monster-portrait-pixel-tall.svg');
const silhouette = data('assets/placeholders/monster-shadow-walk-2f.svg');
html = html.replace('<link rel="stylesheet" href="style.css">', `<style>\n${css}\n</style>`)
  .replaceAll('../assets/placeholders/monster-portrait-pixel-tall.svg', portrait)
  .replaceAll('../assets/placeholders/monster-shadow-walk-2f.svg', silhouette)
  .replace('<script src="app.js" defer></script>', `<script>\n${js}\n</script>`)
  .replace('</body>', `<script>document.addEventListener('keydown',event=>{if(event.key==='Escape')parent.postMessage({type:'hv-side-scroll-test:close'},'*')});</script>\n</body>`);
// 캐릭터 그림은 직업별 파일로 나눠 dist/packs/hero/<스타일>/<직업>.json 에 쓴다(첫 실행에 전체 다운로드)
const crypto = require('node:crypto');
const heroIndex = {};
let scriptIcon;
for (const st of ['mob','hanrorong','subculture']) {
  const pack = JSON.parse(read(`assets/characters/packs/${st}.json`));
  if (st === 'hanrorong') scriptIcon = pack.saint[0];
  heroIndex[st] = {};
  const dir = path.join(root, 'dist', 'packs', 'hero', st);
  fs.mkdirSync(dir, { recursive: true });
  for (const [job, frames] of Object.entries(pack)) {
    const body = JSON.stringify(frames);
    fs.writeFileSync(path.join(dir, `${job}.json`), body);
    heroIndex[st][job] = { n: frames.length, h: crypto.createHash('sha1').update(body).digest('hex').slice(0, 10), kb: Math.round(Buffer.byteLength(body) / 1024) };
  }
}
const namedObj = (() => {
    const meta = JSON.parse(read('assets/generated/named-meta.json')), art = {}, icon = {};
    for (const k of Object.keys(meta)) { art[k] = ref('monsters', `na-${k}`, data(`assets/generated/named/${k}.webp`)); icon[k] = ref('monsters', `ni-${k}`, data(`assets/generated/named-icons/${k}.webp`)); }
    const gmeta = fs.existsSync(path.join(root, 'assets/generated/general-meta.json')) ? JSON.parse(read('assets/generated/general-meta.json')) : {};
    return { art, icon, meta, gmeta };
  })();
// 묶음 파일 쓰기 + 지문(내용이 같으면 다시 받지 않음)
const assetIndex = {};
fs.mkdirSync(path.join(root, 'dist', 'packs', 'assets'), { recursive: true });
for (const [name, body] of Object.entries(packs)) {
  const text = JSON.stringify(body);
  fs.writeFileSync(path.join(root, 'dist', 'packs', 'assets', `${name}.json`), text);
  assetIndex[name] = { ...packMeta[name], h: crypto0.createHash('sha1').update(text).digest('hex').slice(0, 10), kb: Math.round(Buffer.byteLength(text) / 1024) };
}
const source = readSrc('src/HentaiVerse-Side-Scroll.user.js');
if (!scriptIcon?.startsWith('data:image/webp;base64,')) throw new Error('Missing userscript icon');
let built = source
  .replace('__HVS_SCRIPT_ICON__', scriptIcon)
  .replace('__HVS_UI_DOCUMENT__', JSON.stringify(html))
  .replace('__HVS_HERO_INDEX__', JSON.stringify(heroIndex))
  .replace('__HVS_ASSET_INDEX__', JSON.stringify(assetIndex))
  .replace('__HVS_MAP_IDS__', JSON.stringify(mapIds))
  .replace('__HVS_HERO_SIZE__', JSON.stringify(JSON.parse(read('assets/characters/packs/subculture-sizes.json'))))
  .replace('__HVS_MONSTER_PORTRAITS__', JSON.stringify({ordinary,elite:{}}))
  .replace('__HVS_NAMED__', JSON.stringify(namedObj))
  .replace('__HVS_CARD_ART__', JSON.stringify(cardArt))
  .replace('__HVS_SYSTEM_MONSTER_PORTRAITS__', JSON.stringify(JSON.parse(read('assets/monsters/system-map.json'))));
if (built.includes('__HVS_')) throw new Error('Unresolved build placeholder');
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
if (EN_I18N) built = tr(built, EN_I18N.final);
if (LOCALE_I18N) built = tr(built, LOCALE_I18N.final, false);
const suffix = { ko: '', en: '.en', ja: '.ja', 'zh-CN': '.zh-CN', 'zh-TW': '.zh-TW' }[LANG];
fs.writeFileSync(path.join(root,'dist',`HentaiVerse-Side-Scroll${suffix}.user.js`), built);
console.log(`Built standalone userscript (${Buffer.byteLength(built)} bytes, ${Object.keys(JSON.parse(read('assets/monsters/ordinary.json'))).length} normal and ${Object.keys(JSON.parse(read('assets/monsters/elite.json'))).length} elite portraits).`);
