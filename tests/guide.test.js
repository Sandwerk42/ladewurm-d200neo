const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { program, currentWarning, batteryProblems } = require('../assets/protocol.js');
const { setLanguage } = require('../assets/texts.js');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

const rows = file => read(file).split('\n').filter(line => /^\| (Li|Ni|Pb)/.test(line)).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
const number = text => Number(text.replace(',', '.').split(' ')[0]);

test('Datenblatt nennt dieselben Grenzen, die die App benutzt', () => {
  setLanguage('de');
  for (const file of ['guide/ANLEITUNG.md', 'guide/GUIDE.md']) {
    assert.equal(rows(file).length, 7);
    for (const [type, , full, storage, empty, , most, cells] of rows(file)) {
      const count = Number(/^\d+/.exec(cells)[0]);
      const battery = { name: 'x', type, cells: count, capacity: 1000, chargeA: 1, dischargeA: 1 };
      assert.equal(program(battery, 'discharge').lower, Math.round(number(empty) * 1000), type);
      const top = program(battery, 'charge').upper;
      assert.equal(top, /^\d/.test(full) ? Math.round(number(full) * 1000) : 6, type);
      if (/^\d/.test(storage)) assert.equal(program(battery, 'storage').upper, Math.round(number(storage) * 1000), type);
      assert.equal(currentWarning({ ...battery, chargeA: number(most) }, 'charge'), '', type);
      assert.notEqual(currentWarning({ ...battery, chargeA: number(most) * 1.1 }, 'charge'), '', type);
      for (const allowed of cells.match(/\d+/g)) assert.deepEqual(batteryProblems({ ...battery, cells: Number(allowed) }), [], type);
      assert.notDeepEqual(batteryProblems({ ...battery, cells: count - 1 }), []);
    }
  }
});
test('beide Sprachen haben dieselben Kapitel, Bilder und Tabellen, und die App hat den aktuellen Stand', () => {
  const shape = file => read(file).split('\n').map(line => /^(## |!\[|\||- |\d+\. )/.exec(line)?.[0]).filter(Boolean).join(' ');
  assert.equal(shape('guide/ANLEITUNG.md'), shape('guide/GUIDE.md'));
  const { chapters } = require('../build-guide.js');
  for (const file of ['ANLEITUNG.md', 'GUIDE.md']) for (const { html } of chapters(file).list) assert.ok(read('assets/guide.js').includes(JSON.stringify(html).slice(1, -1)));
});
