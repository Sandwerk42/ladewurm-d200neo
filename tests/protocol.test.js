const test = require('node:test');
const assert = require('node:assert');
const p = require('../assets/protocol.js');
require('../assets/texts.js').setLanguage('de');
const bytes = text => text.trim().split(/\s+/).map(x => parseInt(x, 16));
const hex = f => [...f].map(b => b.toString(16).padStart(2, '0')).join(' ');
const pack = { id: 'abcd', name: 'Test', type: 'LiPo', cells: 3, capacity: 2200, chargeA: 2.2, dischargeA: 1 };
// Echte Antworten eines D200neo per Bluetooth.
const sideA = bytes('0f 22 55 01 02 00 00 00 00 2c f2 00 00 00 1f 00 00 0e fc 0e fc 0e fa 00 65 00 5e 00 5d 00 00 00 00 01 02 d4');
const sideB = bytes('0f 22 55 02 02 00 00 00 00 02 01 00 00 00 1e 00 00 00 01 00 01 00 01 00 01 00 01 00 03 00 00 00 00 01 02 85');

test('liest die echten Antworten', () => {
  const a = p.parseStatus(sideA);
  assert.deepEqual([a.side, a.state, a.volts, a.cells], ['A', 2, 11.506, [3836, 3836, 3834]]);
  assert.equal(p.parseStatus(sideB).cells.length, 0);
  assert.deepEqual([a.batteryTemp, a.chargerTemp, p.parseStatus(sideB).chargerTemp], [null, 31, 30]);
});
test('Startbefehl entspricht dem dokumentierten Beispiel', () => {
  // Beispiel aus pyskyrc: LiPo 6S, 1,0 A, Seite B, Abschaltung dort 3,0 V statt 3,3 V.
  const f = p.startFrame('B', { ...pack, cells: 6, chargeA: 1, dischargeA: 0.5 }, 'balance');
  assert.equal(hex(f), '0f 12 05 02 00 06 00 0a 05 0c e4 10 68 00 00 00 00 00 00 84');
});
test('Laden ohne Balance ist Funktion 1 und wird nicht mit Balance verwechselt', () => {
  assert.equal(hex(p.startFrame('A', pack, 'charge')), '0f 12 05 01 00 03 01 16 00 00 00 10 68 00 00 00 00 00 00 98');
  const balanceRuns = [0x0f, 0x0c, 0x5f, 1, 1, 0, 3, 0, 22, 10, 0, 0, 1, 0];
  const chargeRuns = [0x0f, 0x0c, 0x5f, 1, 1, 0, 3, 1, 22, 10, 0, 0, 1, 0];
  assert.ok(p.programMatches(chargeRuns, pack, 'charge') && !p.programMatches(balanceRuns, pack, 'charge'));
  assert.ok(p.programMatches(balanceRuns, pack, 'balance') && !p.programMatches(chargeRuns, pack, 'balance'));
});
test('Lagern nutzt bei LiPo 3,80 V als Ziel in beiden Feldern', () => {
  assert.equal(hex(p.startFrame('A', pack, 'storage')).slice(9, 39), '01 00 03 03 16 0a 0e d8 0e d8 ');
});
test('Lagerziele entsprechen der Anleitung', () => {
  const target = type => { const f = p.startFrame('A', { ...pack, type }, 'storage'); return f[11] * 256 + f[12]; };
  assert.deepEqual(['LiPo', 'LiIon', 'LiFe', 'LiHV'].map(target), [3800, 3700, 3300, 3850]);
});
test('unzulässige Werte werden nie gebaut', () => {
  for (const bad of [{ chargeA: 20.1 }, { chargeA: NaN }, { cells: 7 }, { cells: 2.5 }, { type: 'NiMH' }, { type: 'toString' }, { dischargeA: 3 }]) {
    assert.throws(() => p.startFrame('A', { ...pack, ...bad }, 'balance'));
  }
  assert.throws(() => p.startFrame('C', pack, 'balance'));
  assert.throws(() => p.startFrame('A', pack, 'parallel'));
});
test('blockiert falsche Akkus', () => {
  const a = p.parseStatus(sideA);
  assert.deepEqual(p.startBlockers(pack, a), []);
  assert.match(p.startBlockers({ ...pack, cells: 4 }, a)[0], /3 Zellen/);
  assert.match(p.startBlockers({ ...pack, type: 'LiFe' }, a)[0], /über/);
  assert.match(p.startBlockers(pack, p.parseStatus(sideB))[0], /Kein Akku/);
  assert.match(p.startBlockers(pack, { ...a, state: 1 })[0], /läuft schon/);
  assert.match(p.startBlockers(pack, { ...a, cells: [3800, 2900, 3800] })[0], /tiefentladen/);
});
test('Lücke im Balancer wird erkannt', () => {
  const f = [...sideA]; f[19] = 0; f[20] = 1; f[23] = 0x0e; f[24] = 0xfa;
  assert.match(p.startBlockers(pack, p.parseStatus(f))[0], /unklar/);
});
test('Entladen sendet keine Ladewerte und stoppt bei 3,3 V', () => {
  assert.equal(hex(p.startFrame('A', pack, 'discharge')), '0f 12 05 01 00 03 02 00 0a 0c e4 00 00 00 00 00 00 00 00 05');
  const a = p.parseStatus(sideA);
  assert.deepEqual(p.startBlockers(pack, a, 'discharge'), []);
  assert.match(p.startBlockers(pack, { ...a, cells: [3800, 3300, 3800] }, 'discharge')[0], /schon bei 3,30 V/);
});
test('warnt bei zu hohem Ladestrom', () => {
  const big = { ...pack, capacity: 5200, chargeA: 20 };
  assert.match(p.currentWarning(big, 'storage'), /20,0 A sind 3,8 C.*höchstens 1 C, hier also 5,2 A/);
  assert.equal(p.currentWarning(big, 'discharge'), '');
  assert.equal(p.currentWarning({ ...big, chargeA: 5.2 }, 'balance'), '');
  assert.equal(p.currentWarning({ ...big, type: 'LiFe' }, 'balance'), '');
});
test('jeder Start enthält den Strom des Akkus', () => {
  for (const mode of ['balance', 'charge', 'storage']) assert.equal(p.startFrame('A', pack, mode)[7], 22);
  for (const mode of ['balance', 'storage', 'discharge']) assert.equal(p.startFrame('A', pack, mode)[8], 10);
});
test('Wattstunden aus mAh und Spannung', () => {
  assert.equal(p.wattHours([[10, 11, 1, 100], [20, 12, 1, 300]]), (100 * 11 + 200 * 11.5) / 1000);
});
test('Messung: Spannung und Innenwiderstand je Zelle', () => {
  const f = [0x0f, 0, 0x58, 1, 0x2c, 0xf2, 0, 12, 0x0e, 0xfc, 0x80, 35, 0x0e, 0xfc, 0, 4, 0x0e, 0xfa, 0, 0, 0, 0, 0, 0, 0x99];
  assert.equal(p.totalResistance(f), 12);
  assert.equal(p.totalResistance([0x0f, 0, 0x58, 1, 0x2f, 0xa4, 0x80, 161, 0]), 16.1);
  assert.deepEqual(p.parseMeasurement(f), [{ mv: 3836, mohm: 3.5 }, { mv: 3836, mohm: 4 }, { mv: 3834, mohm: null }]);
});
test('Werte für einen Vorgang ändern den gespeicherten Akku nicht', () => {
  const saved = { ...pack };
  const run = p.forOneRun(pack, 'balance', { chargeA: '1,5', chargeMv: '4.1', dischargeA: '0.3' });
  assert.deepEqual(pack, saved);
  assert.deepEqual([run.battery.chargeA, run.battery.chargeMv, run.battery.dischargeA], [1.5, 4100, 1]); // Entladestrom gehört nicht zum Laden.
  assert.deepEqual([run.changes.length, run.problems.length], [2, 0]);
  const f = p.startFrame('B', run.battery, 'balance');
  assert.deepEqual([f[7], f[11] * 256 + f[12]], [15, 4100]);
  const empty = p.forOneRun(pack, 'discharge', { cutoffMv: '3,5', dischargeA: '' });
  const d = p.startFrame('A', empty.battery, 'discharge');
  assert.deepEqual([d[8], d[9] * 256 + d[10]], [10, 3500]);
  assert.deepEqual(p.forOneRun(pack, 'charge', { chargeA: '2,2', chargeMv: '4,20' }).changes, []);
  assert.equal(p.forOneRun(pack, 'storage', { chargeMv: '4,1' }).battery.chargeMv, undefined);
});
test('Werte für einen Vorgang: Grenzen', () => {
  const wrong = { balance: [['chargeA', '20,1'], ['chargeA', '0'], ['chargeA', 'x'], ['chargeA', '-1'], ['chargeMv', '4,21'], ['chargeMv', '3,9'], ['chargeMv', '4200']], discharge: [['dischargeA', '2,1'], ['cutoffMv', '3,2'], ['cutoffMv', '3,9']] };
  for (const [mode, list] of Object.entries(wrong)) for (const [field, text] of list) {
    const run = p.forOneRun(pack, mode, { [field]: text });
    assert.equal(run.problems.length, 1, field + text);
    assert.equal(run.battery[field], pack[field]);
  }
  assert.throws(() => p.startFrame('A', { ...pack, chargeMv: 4300 }, 'balance'));
  assert.throws(() => p.startFrame('A', { ...pack, cutoffMv: 3000 }, 'discharge'));
  const s = p.parseStatus(sideA);
  assert.match(p.startBlockers({ ...pack, chargeMv: 4000 }, { ...s, cells: [4010, 4005, 4000] }, 'balance')[0], /schon bei 4,00 V/);
  assert.match(p.startBlockers({ ...pack, cutoffMv: 3800 }, { ...s, cells: [3790, 3805, 3800] }, 'discharge')[0], /schon bei 3,80 V/);
});
test('Stecker: versetzt, ohne Kontakt, Hauptstecker lose', () => {
  const status = (slots, mv = 11490, state = 2) => {
    const f = [...sideA];
    f[4] = state; f[9] = mv >> 8; f[10] = mv & 255;
    [0, 1, 2, 3, 4, 5].forEach(i => { f[17 + i * 2] = (slots[i] || 0) >> 8; f[18 + i * 2] = (slots[i] || 0) & 255; });
    return p.parseStatus(f);
  };
  const good = [3830, 3830, 3830];
  assert.equal(p.parseStatus(sideA).wiring, '');
  assert.equal(p.parseStatus(sideB).wiring, '');
  assert.equal(status(good).wiring, '');
  assert.match(status([1, 0, 0, ...good]).wiring, /versetzt/); // So lagen die Werte am 2026-12-22 am echten Gerät.
  assert.match(p.startBlockers(pack, status([1, 0, 0, ...good]))[0], /versetzt/);
  assert.match(status([3830, 0, 3830, 3830]).wiring, /unklar/);
  assert.match(status([]).wiring, /keinen Kontakt/);
  assert.equal(status([], 11490, 1).wiring, '');
  assert.match(status(good, 500).wiring, /passen nicht/);
  assert.equal(status(good, 500, 1).wiring, '');
});
test('echte Messung eines D200neo', () => {
  const f = bytes('0f 1f 58 01 2c a9 80 99 0e e4 80 33 0e e2 80 33 0e e3 80 33 00 00 00 00 00 00 00 00 00 00 00 00 33');
  assert.deepEqual(new p.FrameReader().push(f), [f]);
  assert.equal(p.totalResistance(f), 15.3);
  assert.deepEqual(p.parseMeasurement(f), [{ mv: 3812, mohm: 5.1 }, { mv: 3810, mohm: 5.1 }, { mv: 3811, mohm: 5.1 }]);
});
test('Protokoll enthält nichts Vertrauliches', () => {
  assert.equal(p.withoutPrivate('device 12:34:56:78:9A:BC #Charger-9ABC'), 'device … …');
  assert.equal(p.withoutPrivate('Senden abgelehnt: ' + hex(p.programFrame('B', '1234'))), 'Senden abgelehnt: 0f 07 5f 02 …');
  const answer = '0f 0c 5f 01 02 00 03 00 0a 0a 00 00 01 7a';
  assert.equal(p.withoutPrivate(p.loggedAnswer(bytes(answer))), answer);
  assert.equal(p.loggedAnswer(bytes('0f 14 57 31 30 30')), '0f 14 57 …');
});
test('Protokoll nennt beim Start alle Werte, aber keinen Namen', () => {
  const secret = { ...pack, name: 'Geheim' };
  assert.equal(p.startValues('B', secret, 'balance'), 'Seite B: Balance-Laden, LiPo 3S, 2200 mAh, Ladestrom 2,2 A, Entladestrom 1,0 A, untere Spannung 3,30 V, obere Spannung 4,20 V');
  assert.equal(p.startValues('A', { ...secret, cutoffMv: 3500 }, 'discharge'), 'Seite A: Entladen, LiPo 3S, 2200 mAh, Entladestrom 1,0 A, untere Spannung 3,50 V');
});
test('Funktion eines laufenden Vorgangs', () => {
  const reply = (type, mode) => [0x0f, 0x0c, 0x5f, 2, 1, type, 3, mode, 10, 10, 3, 26, 1, 0];
  assert.deepEqual(p.parseProgram(reply(0, 3)), { mode: 'storage', type: 'LiPo', cells: 3 });
  assert.deepEqual(p.parseProgram(reply(3, 2)), { mode: 'discharge', type: 'LiHV', cells: 3 });
  assert.equal(p.parseProgram(reply(0, 4)).mode, null);
  assert.equal(p.parseProgram(Array(14).fill(0)).mode, null);
  assert.deepEqual(p.parseProgram(reply(4, 0)), { mode: null, type: null, cells: 3 });
});
test('Rückmeldung wird mit dem Auftrag verglichen', () => {
  const reply = [0x0f, 0x0c, 0x5f, 1, 1, 0, 3, 0, 22, 10, 3, 24, 1, 0];
  assert.ok(p.programMatches(reply, pack, 'balance'));
  assert.ok(!p.programMatches(reply, pack, 'storage'));
  assert.ok(!p.programMatches(reply, { ...pack, chargeA: 5 }, 'balance'));
});
test('Gerätecode steht als einzelne Ziffern in der Abfrage', () => {
  assert.equal(hex(p.programFrame('A', '4711')), '0f 07 5f 01 04 07 01 01 6d');
  assert.ok(p.validCode('0000') && !p.validCode('812') && !p.validCode('08a2'));
});
test('setzt Stücke zusammen und verwirft falsche Prüfsummen', () => {
  const r = new p.FrameReader();
  assert.equal(r.push(sideA.slice(0, 20)).length, 0);
  assert.equal(r.push([...sideA.slice(20), ...sideB]).length, 2);
  const broken = [...sideA]; broken[10] ^= 1;
  assert.equal(r.push(broken).length, 0);
  assert.equal(new p.FrameReader().push([0xaa, ...sideB]).length, 1);
});
const read = (text, existing = []) => { let n = 0; return p.compareFile(text, existing, () => 'neu' + ++n); };
test('Akku-Datei: Export lässt sich in beiden Sprachen unverändert zurücklesen', () => {
  const other = { ...pack, id: 'efgh', name: 'Zwei: #2', type: 'LiIon', dischargeA: 0.2 };
  const { setLanguage } = require('../assets/texts.js');
  for (const [name, line] of [['en', 'Charge current: 2.2 A'], ['de', 'Ladestrom: 2,2 A']]) {
    setLanguage(name);
    const text = p.toFileText([{ ...pack, geheim: 'x' }, other]);
    setLanguage('de');
    assert.ok(text.includes(line) && !text.includes('geheim'));
    for (const note of ['# You can change the values.', '# The ID (Kennung) belongs', '# Du kannst die Werte ändern.', '# Die Kennung (ID) gehört']) assert.ok(text.includes(note));
    assert.deepEqual(read(text), { added: [pack, other], changed: [], same: 0, errors: [] });
    assert.deepEqual(read(text.replace(/\n/g, '\r\n'), [pack, { ...other, chargeA: 1 }]), { added: [], changed: [other], same: 1, errors: [] });
  }
});
test('Akku-Datei: von Hand geschrieben', () => {
  const text = '\uFEFFMeine Liste\nNAME = Heli\n typ : li-po\nzellen: 3S\nKapazit\uFFFDt (mAh): 2200mah\nladestrom: 2.2\nEntladestrom:1 a\n';
  assert.deepEqual(read(text).added, [{ ...pack, id: 'neu1', name: 'Heli' }]);
  assert.equal(read(text, [{ ...pack, name: 'heli' }]).changed[0].id, 'abcd');
  const copied = p.toFileText([pack]) + p.toFileText([{ ...pack, name: 'Kopie' }]);
  assert.deepEqual(read(copied).added.map(b => b.id), ['abcd', 'neu1']);
});
test('Akku-Datei: falsche Werte werden mit Zeile abgelehnt', () => {
  const lines = ['Name: X', 'Typ: LiPo', 'Zellen: 3', 'Kapazität: 2200 mAh', 'Ladestrom: 2,2 A', 'Entladestrom: 1 A'];
  const change = (i, line) => lines.map((old, k) => k === i ? line : old).join('\n');
  const wrong = [[1, 'Typ: NiMH'], [1, 'Typ: toString'], [2, 'Zellen: 7'], [2, 'Zellen: 2,5'], [3, 'Kapazität: 2.200'], [3, 'Kapazität: 2,2 Ah'],
    [4, 'Ladestrom: 22'], [4, 'Ladestrom: -1'], [4, 'Ladestrom: 1e1'], [4, 'Ladestrom: 2200 mA'], [4, 'Ladestrom:'], [5, 'Entladestrom: 5'], [4, 'Ladestorm: 2'], [5, 'Ladestrom: 2']];
  for (const [i, line] of wrong) {
    const result = read(change(i, line));
    assert.equal(result.added.length, 0, line);
    assert.match(result.errors[0], new RegExp(`^Zeile ${i + 1}:`), line);
  }
  const good = lines.join('\n').replace('X', 'Gut');
  assert.deepEqual(read(change(4, 'Ladestrom: 99') + '\n' + good).added.map(b => b.name), ['Gut']);
  assert.match(read('Name: X\nTyp: LiPo').errors[0], /Es fehlt Zellen, Kapazität, Ladestrom, Entladestrom/);
  for (const foreign of ['', 'Hallo', '{"a":1}']) assert.equal(read(foreign), null);
});
test('Vorschlag für den Entladestrom richtet sich nach der Kapazität', () => {
  assert.deepEqual([100, 400, 1300, 2200, 5000].map(p.suggestedDischarge), [0.1, 0.2, 0.6, 1, 1]);
});
test('QR-Code hin und zurück, Fremdes wird abgelehnt', () => {
  const b = { ...pack, name: 'Hubi; grün 1' };
  assert.deepEqual(p.fromQrText(p.toQrText(b)), b);
  for (const t of ['https://x.de', 'AKKU1;abcd;LiPo;3;2200;99;1;x', 'AKKU1;abcd;LiPo;3;2200;2;1;%']) assert.equal(p.fromQrText(t), null);
});
