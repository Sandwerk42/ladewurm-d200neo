// Baut aus assets/ eine einzelne HTML-Datei für Edge oder Chrome am PC.
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, 'assets', name), 'utf8');
const html = read('index.html')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, name) => `<script>\n${read(name).replace(/<\/script/gi, '<\\/script')}\n</script>`);
fs.writeFileSync(path.join(__dirname, 'akku-app-pc.html'), html);
