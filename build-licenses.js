// Schreibt die Lizenztexte der genutzten Projekte in assets/licenses.js, damit sie auch in der App stehen.
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, 'lib', name), 'utf8').trim();
const licenses = () => `'use strict';\n// Erzeugt von build-licenses.js, nicht von Hand ändern.\nconst LICENSES = ${JSON.stringify(`${read('THIRD-PARTY.txt')}\n\n${read('jsqr-LICENSE')}`)};\n`;
if (require.main === module) fs.writeFileSync(path.join(__dirname, 'assets', 'licenses.js'), licenses());
module.exports = { licenses };
