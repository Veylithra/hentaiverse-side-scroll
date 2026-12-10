const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const mime = p => p.endsWith('.gif') ? 'image/gif' : p.endsWith('.png') ? 'image/png' : p.endsWith('.webp') ? 'image/webp' : 'image/svg+xml';
const data = p => `data:${mime(p)};base64,${fs.readFileSync(path.join(root,p)).toString('base64')}`;
// ComfyUI로 만든 일반 몬스터 스프라이트(분류별)가 있으면 기존 초상 대신 쓴다
const ordinary = JSON.parse(read('assets/monsters/ordinary.json'));
// 오른쪽 몬스터 목록용: 원래 핸버스 그래픽 초상(일반 13 + 네임드 33)
const cardArt = { normal: { ...ordinary }, elite: JSON.parse(read('assets/monsters/elite.json')) };
// 일반 13종 몬스터 카드: 새 그림의 눈 부분 아이콘
for (const key of Object.keys(cardArt.normal)) {
  const icon = `assets/generated/general-icons/${key}.webp`;
  if (fs.existsSync(path.join(root, icon))) cardArt.normal[key] = data(icon);
}
for (const key of Object.keys(ordinary)) {
  const file = `assets/generated/monster-${key}.webp`;
  if (fs.existsSync(path.join(root, file))) ordinary[key] = data(file);
}
let html = read('src/ui/index.html');
const css = read('src/ui/style.css').replaceAll('__HVS_STAGE_BG__', data('assets/generated/stage-cave.webp'));
// ComfyUI로 만든 이펙트 이미지(검은 배경 → 화면에서 screen 합성)를 UI 스크립트에 넣는다
const fx = {};
for (const name of ['explosion','hitspark','slash','fireball','magiccircle','dust']) {
  const file = `assets/generated/fx-${name}.webp`;
  if (fs.existsSync(path.join(root, file))) fx[name] = data(file);
}
const js = read('src/ui/app.js').replace('__HVS_FX__', JSON.stringify(fx));
const portrait = data('assets/placeholders/monster-portrait-pixel-tall.svg');
const silhouette = data('assets/placeholders/monster-shadow-walk-2f.svg');
html = html.replace('<link rel="stylesheet" href="style.css">', `<style>\n${css}\n</style>`)
  .replaceAll('../assets/placeholders/monster-portrait-pixel-tall.svg', portrait)
  .replaceAll('../assets/placeholders/monster-shadow-walk-2f.svg', silhouette)
  .replace('<script src="app.js" defer></script>', `<script>\n${js}\n</script>`)
  .replace('</body>', `<script>document.addEventListener('keydown',event=>{if(event.key==='Escape')parent.postMessage({type:'hv-side-scroll-test:close'},'*')});</script>\n</body>`);
const source = read('src/HentaiVerse-Side-Scroll.user.js');
const built = source
  .replace('__HVS_UI_DOCUMENT__', JSON.stringify(html))
  .replace('__HVS_HERO_PACKS__', JSON.stringify(Object.fromEntries(['mob','hanrorong','subculture'].map(k => [k, JSON.parse(read(`assets/characters/packs/${k}.json`))]))))
  .replace('__HVS_HERO_SIZE__', JSON.stringify(JSON.parse(read('assets/characters/packs/subculture-sizes.json'))))
  .replace('__HVS_MONSTER_PORTRAITS__', JSON.stringify({ordinary,elite:{}}))
  .replace('__HVS_NAMED__', JSON.stringify((() => {
    const meta = JSON.parse(read('assets/generated/named-meta.json')), art = {}, icon = {};
    for (const k of Object.keys(meta)) { art[k] = data(`assets/generated/named/${k}.webp`); icon[k] = data(`assets/generated/named-icons/${k}.webp`); }
    const gmeta = fs.existsSync(path.join(root, 'assets/generated/general-meta.json')) ? JSON.parse(read('assets/generated/general-meta.json')) : {};
    return { art, icon, meta, gmeta };
  })()))
  .replace('__HVS_CARD_ART__', JSON.stringify(cardArt))
  .replace('__HVS_SYSTEM_MONSTER_PORTRAITS__', JSON.stringify(JSON.parse(read('assets/monsters/system-map.json'))));
if (built.includes('__HVS_')) throw new Error('Unresolved build placeholder');
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
fs.writeFileSync(path.join(root,'dist','HentaiVerse-Side-Scroll.user.js'),built);
console.log(`Built standalone userscript (${Buffer.byteLength(built)} bytes, ${Object.keys(JSON.parse(read('assets/monsters/ordinary.json'))).length} normal and ${Object.keys(JSON.parse(read('assets/monsters/elite.json'))).length} elite portraits).`);
