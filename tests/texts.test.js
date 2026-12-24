const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { ENGLISH, t, setLanguage, decimal } = require('../assets/texts.js');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

/** Alle Texte, die auf dem Bildschirm landen können: aus der Seite, den Skripten und dem Android-Teil. */
function usedTexts() {
  const found = new Set();
  const hasWord = text => /[A-Za-zÄÖÜäöü]{2}/.test(text);
  const html = read('assets/index.html').replace(/[\s\S]*<body>/, '').replace(/<script[\s\S]*/, '');
  for (const [, text] of html.matchAll(/>([^<>]+)</g)) if (hasWord(text)) found.add(text.trim());
  for (const [, text] of html.matchAll(/(?:placeholder|aria-label)="([^"]+)"/g)) found.add(text);
  const scripts = read('assets/app.js') + read('assets/protocol.js');
  const notText = /^(Enter|NotFoundError|Android|use strict|English|Deutsch|LiPo|LiIon|LiFe|LiHV|NiMH|Wh|A|B)$/;
  // Schlüssel erkennt man daran, dass sie als ganzer deutscher Text dastehen.
  for (const [, text] of scripts.matchAll(/\bt\([^'()]*'([^']+)'/g)) found.add(text);
  for (const [, text] of scripts.matchAll(/'((?:[A-ZÄÖÜ]|\{0\}|[a-zäöü]+ )[^'\n]*[a-zäöüß ][^'\n]*)'/g)) if (hasWord(text) && !notText.test(text) && !/[$`;]|^\w+ \w+-|willReadFrequently/.test(text)) found.add(text);
  for (const [, text] of scripts.matchAll(/\d+: '([^']+)'/g)) found.add(text);
  for (const name of ['ChargerLink', 'MainActivity', 'Updater']) {
    const java = read(`src/de/akkuapp/d200neo/${name}.java`);
    for (const [, text] of java.matchAll(/(?:"(?:error|log|state)", |retryOrFail\(|fail\(|IOException\()"([^"]+)"/g)) if (!/^(MTU|HTTP|Code) $/.test(text)) found.add(text);
  }
  return [...found];
}
module.exports = { usedTexts };

test('jeder Text hat eine englische Fassung mit denselben Platzhaltern', () => {
  const slots = text => (text.match(/\{\d\}/g) || []).sort().join();
  const missing = usedTexts().filter(text => !Object.hasOwn(ENGLISH, text));
  assert.deepEqual(missing, []);
  for (const [german, english] of Object.entries(ENGLISH)) assert.equal(slots(english), slots(german), german);
});
test('Englisch ist die Standardsprache, Deutsch lässt sich einstellen', () => {
  assert.equal(t('Seite {0}', 'A'), 'Side A');
  assert.equal(decimal(4.2, 2), '4.20');
  setLanguage('de');
  assert.equal(t('Seite {0}', 'A'), 'Seite A');
  assert.equal(decimal(4.2, 2), '4,20');
  setLanguage('unbekannt');
  assert.equal(t('Seite {0}', 'A'), 'Side A');
});
test('die Lizenztexte in der App sind auf dem Stand von lib/', () => {
  assert.equal(read('assets/licenses.js'), require('../build-licenses.js').licenses());
  for (const name of ['Tom Välja', 'Sidhant Goel', 'Andreev Ivan', 'Kazuhiko Arase', 'Apache License']) assert.ok(read('assets/licenses.js').includes(name), name);
});
