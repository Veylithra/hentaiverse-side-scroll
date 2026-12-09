const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const data = p => `data:${p.endsWith('.png') ? 'image/png' : 'image/svg+xml'};base64,${fs.readFileSync(path.join(root,p)).toString('base64')}`;
let html = read('src/ui/index.html');
const css = read('src/ui/style.css');
const js = read('src/ui/app.js');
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
  .replace('__HVS_PLAYER_ART__', JSON.stringify(data('assets/characters/fire-mage.png')))
  .replace('__HVS_MONSTER_PORTRAITS__', JSON.stringify({ordinary:JSON.parse(read('assets/monsters/ordinary.json')),elite:JSON.parse(read('assets/monsters/elite.json'))}))
  .replace('__HVS_SYSTEM_MONSTER_PORTRAITS__', JSON.stringify(JSON.parse(read('assets/monsters/system-map.json'))));
if (built.includes('__HVS_')) throw new Error('Unresolved build placeholder');
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
fs.writeFileSync(path.join(root,'dist','HentaiVerse-Side-Scroll.user.js'),built);
console.log(`Built standalone userscript (${Buffer.byteLength(built)} bytes, ${Object.keys(JSON.parse(read('assets/monsters/ordinary.json'))).length} normal and ${Object.keys(JSON.parse(read('assets/monsters/elite.json'))).length} elite portraits).`);
