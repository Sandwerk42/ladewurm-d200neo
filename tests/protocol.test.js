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
  for (const bad of [{ chargeA: 20.1 }, { chargeA: NaN }, { cells: 7 }, { cells: 2.5 }, { type: 'NiMH' }, { type: 'NiMH', cells: 6 }, { type: 'Pb', cells: 6 }, { type: 'toString' }, { dischargeA: 3 }]) {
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
  assert.match(p.startBlockers(pack, status([]))[0], /keinen Kontakt/);
  assert.equal(status([], 11490, 1).wiring, '');
  assert.match(status(good, 500).wiring, /passen nicht/);
  assert.equal(status(good, 500, 1).wiring, '');
});
const sixCells = { id: 'pack', name: 'NiMH 6S', type: 'NiMH', cells: 6, capacity: 3000, chargeA: 3, dischargeA: 0.5 };
const lead = { ...sixCells, type: 'Pb', cells: 6, capacity: 7000, chargeA: 1 };
const startBytes = (battery, mode) => hex(p.startFrame('B', battery, mode)).slice(9, -3);
test('NiMH und Pb: Startbefehl wie im Mitschnitt des SkyRC-Programms', () => {
  // Mitschnitte aus pyskyrc: 02 04 06 00 0a 05 03 84 00 06 und 02 06 0c 00 0a 05 07 08 09 60, danach die Erhaltungsladung, hier aus.
  assert.equal(startBytes({ ...sixCells, chargeA: 1 }, 'charge'), '02 04 06 00 0a 05 03 84 00 06 00 00 00 00 00 00');
  assert.equal(startBytes({ ...lead, cells: 12 }, 'charge'), '02 06 0c 00 0a 05 07 6c 09 60 00 00 00 00 00 00');
  assert.equal(startBytes({ ...sixCells, type: 'NiCd' }, 'discharge'), '02 05 06 02 00 05 03 84 00 00 00 00 00 00 00 00');
  assert.equal(startBytes(lead, 'discharge'), '02 06 06 01 00 05 07 6c 00 00 00 00 00 00 00 00');
  for (const mode of ['balance', 'storage']) for (const b of [sixCells, lead]) assert.throws(() => p.startFrame('A', b, mode));
  for (const bad of [{ ...sixCells, cells: 3 }, { ...sixCells, cells: 16 }, { ...lead, cells: 5 }]) assert.throws(() => p.startFrame('A', bad, 'charge'));
});
test('NiMH und Pb: Gesamtspannung muss zu Typ und Zellenzahl passen', () => {
  const status = (volts, cells = []) => ({ ...p.parseStatus(sideB), state: 2, wiring: '', cells, volts });
  assert.deepEqual(p.startBlockers(sixCells, status(7.6), 'charge'), []);
  assert.deepEqual(p.startBlockers(lead, status(12.4), 'charge'), []);
  assert.match(p.startBlockers(sixCells, status(12.4), 'charge')[0], /glaubwürdig/);
  assert.match(p.startBlockers(lead, status(7.6), 'charge')[0], /glaubwürdig/);
  assert.match(p.startBlockers(sixCells, status(0.1), 'charge')[0], /Kein Akku/);
  assert.match(p.startBlockers(sixCells, status(7.6, [3800, 3800]), 'charge')[0], /Lithium/);
  assert.match(p.startBlockers(lead, status(11.4), 'discharge')[0], /schon bei 1,90 V/);
  assert.equal(p.chargeLimit(sixCells, 'charge'), 3900);
  assert.equal(p.chargeLimit(sixCells, 'discharge') + p.chargeLimit(lead, 'charge') + p.chargeLimit(pack, 'charge'), 0);
});
test('NiMH und Pb überstehen die Akku-Datei', () => {
  for (const b of [sixCells, lead]) {
    assert.equal(read(p.toFileText([b])).added[0].type, b.type);
    assert.equal(read(p.toFileText([b])).added[0].cells, 6);
  }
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
    assert.deepEqual(read(text), { added: [pack, other], changed: [], same: 0, errors: [], order: ['abcd', 'efgh'] });
    assert.deepEqual(read(text.replace(/\n/g, '\r\n'), [pack, { ...other, chargeA: 1 }]), { added: [], changed: [other], same: 1, errors: [], order: ['abcd', 'efgh'] });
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
  const wrong = [[1, 'Typ: NiZn'], [1, 'Typ: toString'], [2, 'Zellen: 16'], [2, 'Zellen: 2,5'], [3, 'Kapazität: 2.200'], [3, 'Kapazität: 2,2 Ah'],
    [4, 'Ladestrom: 22'], [4, 'Ladestrom: -1'], [4, 'Ladestrom: 1e1'], [4, 'Ladestrom: 2200 mA'], [4, 'Ladestrom:'], [5, 'Entladestrom: 5'], [4, 'Ladestorm: 2'], [5, 'Ladestrom: 2']];
  for (const [i, line] of wrong) {
    const result = read(change(i, line));
    assert.equal(result.added.length, 0, line);
    assert.match(result.errors[0], new RegExp(`^Zeile ${i + 1}:`), line);
  }
  assert.match(read(change(2, 'Zellen: 7')).errors[0], /1 bis 6/);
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
test('eigener Ladestrom fürs Lagern gilt nur beim Lagern', () => {
  const own = { ...pack, storageA: 1.5 };
  const amps = (battery, mode) => p.startFrame('A', battery, mode)[7];
  assert.deepEqual([amps(own, 'storage'), amps(own, 'balance'), amps(own, 'charge'), amps(own, 'discharge'), amps(pack, 'storage')], [15, 22, 22, 0, 22]);
  assert.match(p.startValues('A', own, 'storage'), /Ladestrom 1,5 A/);
  assert.match(p.currentWarning({ ...pack, storageA: 5 }, 'storage'), /5,0 A sind 2,3 C/);
  assert.equal(p.currentWarning({ ...pack, storageA: 5 }, 'balance'), '');
  for (const storageA of [0, 20.1, NaN, null, '2']) assert.throws(() => p.startFrame('A', { ...pack, storageA }, 'storage'));
  const run = p.forOneRun(own, 'storage', { storageA: '1,2' });
  assert.deepEqual([run.battery.storageA, run.battery.chargeA, run.changes], [1.2, 2.2, ['Ladestrom 1,2 A statt 1,5 A']]);
  assert.deepEqual(p.forOneRun(pack, 'storage', { storageA: '2,2' }).changes, []);
  const reply = [0x0f, 0x0c, 0x5f, 1, 1, 0, 3, 3, 15, 10, 3, 24, 1, 0];
  assert.ok(p.programMatches(reply, own, 'storage') && !p.programMatches(reply, pack, 'storage'));
});
test('eigener Ladestrom fürs Lagern in Datei und QR-Code', () => {
  const own = { ...pack, storageA: 1.5 };
  assert.deepEqual(p.fromQrText(p.toQrText(own)), own);
  assert.equal(p.toQrText(pack).split(';').length, 8);
  assert.equal(p.fromQrText(p.toQrText(pack) + ';99'), null);
  assert.ok(!p.toFileText([pack]).includes('Lagern'));
  assert.deepEqual(read(p.toFileText([own])).added, [own]);
  assert.equal(read(p.toFileText([own]), [own]).same, 1);
  assert.deepEqual(read(p.toFileText([own]), [pack]).changed, [own]);
  assert.deepEqual(read(p.toFileText([pack]), [own]).changed, [pack]);
  assert.match(read(p.toFileText([own]).replace('1,5 A', '50 A')).errors[0], /Ladestrom beim Lagern/);
});
test('Ladestand wird aus der Zellspannung geschätzt', () => {
  const level = (type, mv, state = 2, wiring = '') => p.chargeLevel(type, { cells: [mv, mv], state, wiring });
  assert.deepEqual([3000, 3270, 3800, 3870, 4200, 4210].map(mv => level('LiPo', mv)), [0, 0, 40, 60, 100, 100]);
  assert.deepEqual([level('LiIon', 3700), level('LiFe', 3300)], [50, 65]);
  assert.deepEqual([level('LiPo', 4200, 1), level('LiPo', 3200, 1)], [95, 5]);
  for (const nothing of [level('LiHV', 3800), level(undefined, 3800), level('toString', 3800), level('LiPo', 3800, 2, 'x'), p.chargeLevel('LiPo', { cells: [], state: 2, wiring: '' })]) assert.equal(nothing, null);
});
test('Restzeit passt zu einem nachgerechneten Ladevorgang', () => {
  // Einfaches Modell: Ruhespannung nach Tabelle, 15 mOhm je Zelle, erst gleicher Strom, dann 4,20 V bis ein Zehntel.
  // Echte Akkus brauchen am Ende bei 1 C länger als dieses Modell, deshalb darf die Schätzung darüber liegen.
  const simulate = (battery, startMv) => {
    const plan = p.runPlan(battery, 'balance', [startMv, startMv, startMv]);
    const curve = [[3800, 0.4], [3870, 0.6], [3950, 0.7], [4020, 0.8], [4110, 0.9], [4200, 1]];
    const rest = level => { const i = Math.max(1, curve.findIndex(([, l]) => l >= level)); const [[m0, l0], [m1, l1]] = [curve[i - 1], curve[i]]; return m0 + (m1 - m0) * (level - l0) / (l1 - l0); };
    let level = 0.4; let mah = 0; const points = []; const reads = [];
    for (let seconds = 0; seconds < 40000; seconds += 10) {
      const amps = Math.min(battery.chargeA, (4200 - rest(level)) / 15);
      if (amps < battery.chargeA / 10 || level >= 0.9999) return { plan, points, reads, total: seconds };
      const mv = rest(level) + amps * 15;
      points.push([seconds, mv * 3 / 1000, amps, mah]);
      reads.push({ seconds, amps, capacity: mah, cells: [mv, mv, mv], state: 1 });
      mah += amps * 10 / 3.6; level += amps * 10 / 3600 / (battery.capacity / 1000);
    }
    throw new Error('endet nicht');
  };
  for (const chargeA of [0.5, 1, 2.2]) {
    const { plan, points, reads, total } = simulate({ ...pack, chargeA }, 3800);
    for (const share of [0.05, 0.3, 0.6, 0.9]) {
      const i = Math.floor(reads.length * share);
      const left = p.secondsLeft(plan, 'balance', reads[i], points.slice(0, i + 1));
      assert.ok(Math.abs(left - (total - reads[i].seconds)) < total * (chargeA > 2 ? 0.35 : 0.2), `${chargeA} A bei ${share}: ${left} statt ${total - reads[i].seconds}`);
    }
  }
});
test('Restzeit beim Lagern und Entladen, und wann keine da ist', () => {
  const s = (over = {}) => ({ seconds: 120, amps: 1, capacity: 100, cells: [4100, 4100, 4100], state: 1, ...over });
  const plan = p.runPlan({ ...pack, capacity: 1000 }, 'storage', [4110, 4110, 4110]);
  assert.equal(Math.round(plan.mah), -500);
  assert.equal(Math.round(p.secondsLeft(plan, 'storage', s(), [])), 1440);
  assert.equal(p.secondsLeft(plan, 'storage', s({ capacity: 600 }), []), null);
  assert.equal(p.secondsLeft(plan, 'storage', s({ seconds: 30 }), []), null);
  assert.equal(p.secondsLeft(plan, 'storage', s({ amps: 0 }), []), null);
  assert.equal(p.secondsLeft(undefined, 'storage', s(), []), null);
  // 1 A, Stoppgrenze 100 mAh, nach 30 mAh fehlen noch gut 4 Minuten.
  assert.equal(Math.round(p.secondsToLimit(4500, 100, s({ capacity: 30, amps: 1 }))), 252);
  assert.equal(p.secondsToLimit(60, 100, s({ capacity: 30, amps: 1 })), 60);
  assert.equal(p.secondsToLimit(4500, 100, s({ capacity: 101, amps: 1 })), 0);
  assert.equal(p.secondsToLimit(4500, 0, s()), 4500);
  assert.equal(p.secondsToLimit(null, 100, s()), null);
  assert.equal(p.runPlan({ ...pack, type: 'LiHV' }, 'balance', [3800]), null);
  assert.ok(p.runPlan(pack, 'discharge', [3800, 3800, 3800]).mah < 0);
  assert.deepEqual([20, 400, 2500, 3500, 3600, 5000, 12000].map(p.roughTime), [['1', 'min'], ['7', 'min'], ['40', 'min'], ['1:00', 'h'], ['1:00', 'h'], ['1:25', 'h'], ['3:20', 'h']]);
});

test('SkyRC-Aufkleber: Nummer erkennen und in der Datei behalten', () => {
  assert.equal(p.stickerNumber(' SN12345678901234\n'), 'SN12345678901234');
  for (const other of ['SN', '12345678901234', 'https://example.com/SN12345678901234', p.toQrText(pack)]) assert.equal(p.stickerNumber(other), null);
  const one = { ...pack, stickers: 'SN12345678901234, SN00000000000001' };
  const text = p.toFileText([one]);
  assert.deepEqual(read(text).added, [one]);
  assert.equal(read(text, [one]).same, 1);
  assert.deepEqual(read(text, [pack]).changed, [one]);
  // Eine ältere Datei ohne die Zeile nimmt dem Akku seine Aufkleber nicht weg.
  assert.equal(read(p.toFileText([pack]), [one]).same, 1);
  assert.equal(read(p.toFileText([{ ...pack, chargeA: 1 }]), [one]).changed[0].stickers, one.stickers);
  // Jede Nummer gehört nur zu einem Akku.
  const twice = read(p.toFileText([one, { ...one, id: 'kopie1', name: 'Kopie' }])).added;
  assert.equal(twice[0].stickers, one.stickers);
  assert.ok(!('stickers' in twice[1]));
  // Der Aufkleber ist in der Datei zu einem anderen Akku gewandert.
  const moved = read(p.toFileText([pack, { ...one, id: 'neuer1', name: 'Neuer' }]), [one]);
  assert.equal(moved.same, 1);
  assert.equal(moved.added[0].stickers, one.stickers);
  assert.match(read(text.replace('SN00000000000001', 'quatsch')).errors[0], /Seriennummern/);
  assert.ok(!p.toQrText(one).includes('SN1234'));
});

test('Achsen im Verlauf: runde Schritte, die alle Werte einschließen', () => {
  assert.deepEqual(p.axisTicks(7.92, 8.07), [7.9, 7.95, 8, 8.05, 8.1]);
  assert.deepEqual(p.axisTicks(0, 0.98), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(p.axisTicks(8, 8), [7.95, 8, 8.05]);
  assert.deepEqual(p.axisTicks(0, 0), [0, 0.05, 0.1]);
  for (let min = 0; min < 60; min += 0.37) for (const span of [0, 0.01, 0.13, 0.9, 4.2, 20]) {
    const ticks = p.axisTicks(min, min + span);
    assert.ok(ticks[0] >= 0 && ticks[0] <= min + 1e-6 && ticks.at(-1) >= min + span - 1e-6, `${min} ${span}`);
    assert.ok(ticks.length >= 3 && ticks.length <= 6, `${min} ${span}`);
  }
});

test('Verlauf: fehlende Messwerte werden nicht verbunden', () => {
  const run = (from, to, step) => Array.from({ length: (to - from) / step + 1 }, (_, i) => [from + i * step, 8, 1, 0]);
  assert.deepEqual(p.withoutGaps([...run(0, 200, 10), ...run(1060, 1100, 10)]).map(part => part.length), [21, 5]);
  assert.equal(p.withoutGaps(run(0, 1000, 20)).length, 1);
  assert.equal(p.withoutGaps(run(0, 9000, 80)).length, 1);
  assert.equal(p.withoutGaps([[5, 8, 1, 0]]).length, 1);
});

test('Spannungsgrenze gilt nur beim Laden von NiMH und NiCd', () => {
  assert.deepEqual(p.voltageGuard({ type: 'NiMH', cells: 6 }, 'charge'), { high: 11100, jump: 900 });
  assert.deepEqual(p.voltageGuard({ type: 'NiMH', cells: 6 }, 'discharge'), { high: 0, jump: 0 });
  assert.deepEqual(p.voltageGuard({ type: 'Pb', cells: 6 }, 'charge'), { high: 0, jump: 0 });
});

test('Protokoll: wenige Messpunkte, aber jeder Sprung', () => {
  const run = Array.from({ length: 130 }, (_, i) => [i * 10, 8.35, 0.98, i * 3]);
  run[110][1] = run[111][1] = 13.08;
  const key = p.keyPoints(run);
  assert.ok(key.length < 32);
  assert.deepEqual([109, 110, 111, 112].map(i => key.includes(run[i])), [true, true, true, true]);
  assert.ok(key.includes(run[0]) && key.includes(run[129]));
  assert.ok(p.keyPoints(Array.from({ length: 1500 }, (_, i) => [i * 20, 8, 1, i])).length <= 42);
  assert.deepEqual(p.keyPoints([]), []);
});

test('Seite steht noch auf NiMH: nur dann umstellen, und nur mit passender Gesamtspannung', () => {
  const lipo = { ...pack, type: 'LiPo', cells: 3 };
  const idle = { state: 2, cells: [], wiring: '', volts: 11.5 };
  assert.equal(p.typeWithoutCells([0x0f, 12, 0x5f, 1, 2, 4, 6]), 'NiMH');
  assert.equal(p.typeWithoutCells([0x0f, 12, 0x5f, 1, 2, 0, 3]), '');
  assert.ok(p.needsSwitch(lipo, idle, 'NiMH'));
  assert.ok(!p.needsSwitch(lipo, idle, ''));
  assert.ok(!p.needsSwitch(lipo, { ...idle, cells: [3800, 3800, 3800] }, 'NiMH'));
  assert.ok(!p.needsSwitch(lipo, { ...idle, state: 1 }, 'NiMH'));
  assert.ok(!p.needsSwitch({ ...lipo, type: 'NiMH', cells: 6 }, idle, 'NiMH'));
  assert.deepEqual(p.switchBlockers(lipo, idle), []);
  assert.match(p.switchBlockers(lipo, { ...idle, volts: 16.4 })[0], /16,40 V/);
  assert.match(p.switchBlockers(lipo, { ...idle, volts: 0 })[0], /Kein Akku/);
  // 0,1 A Balance-Laden mit den üblichen Grenzen, egal was im Akkuprofil steht.
  assert.deepEqual([...p.startFrame('A', p.switchBattery({ ...lipo, chargeA: 9, chargeMv: 4100 }), 'balance')].slice(3, 13), [1, 0, 3, 0, 1, 1, 12, 228, 16, 104]);
});

test('Restzeit rechnet bis zur gesenkten Zielspannung', () => {
  const lion = { ...pack, type: 'LiIon', cells: 2, capacity: 5000, chargeA: 1.5 };
  const full = p.runPlan(lion, 'balance', [3850, 3850]);
  const lower = p.runPlan({ ...lion, chargeMv: 4000 }, 'balance', [3850, 3850]);
  assert.deepEqual([full, lower].map(plan => [Math.round(plan.mah), plan.targetMv]), [[1250, 4100], [750, 4000]]);
  const s = { seconds: 328, amps: 1.48, capacity: 160, cells: [4000, 4000], state: 1 };
  assert.deepEqual([full, lower].map(plan => p.roughTime(p.secondsLeft(plan, 'balance', s, []))), [['1:00', 'h'], ['40', 'min']]);
});

test('Restzeit passt zu einem echten Ladevorgang mit gesenkter Zielspannung', () => {
  const lion = { ...pack, type: 'LiIon', cells: 2, capacity: 5000, chargeA: 2, chargeMv: 4000 };
  const plan = p.runPlan(lion, 'balance', [3885, 3885]);
  // Am echten Ladegerät abgelesen, nach 2468 s mit 587 mAh von selbst fertig.
  const points = [[0, 7.77, 0, 0], [10, 7.94, 1.97, 3], [130, 8.02, 1.95, 70], [140, 8.02, 1.81, 76], [220, 8.02, 1.59, 115], [320, 8.02, 1.48, 156]];
  const s = { seconds: 328, amps: 1.48, capacity: 160, cells: [4000, 4000], state: 1 };
  const left = p.secondsLeft(plan, 'balance', s, points);
  assert.ok(Math.abs(left - (2468 - 328)) < 300, `${left} s`);
});

test('Eigene Stoppgrenze: leer heißt aus, sie lockert die Sicherung nie', () => {
  const nimh = { ...pack, type: 'NiMH', cells: 6, capacity: 3000 };
  assert.deepEqual([undefined, '', ' '].map(text => p.ownLimit(nimh, text).mah), [0, 0, 0]);
  assert.equal(p.ownLimit(nimh, '3300').mah, 3300);
  assert.equal(p.ownLimit(nimh, '3900').mah, p.chargeLimit(nimh, 'charge'));
  for (const text of ['3901', '9', '0', '-5', '33,5', 'abc']) {
    const { mah, problem } = p.ownLimit(nimh, text);
    assert.equal(mah, 0, text);
    assert.match(problem, /10.*3900 mAh/, text);
  }
});

test('fragt nach, wenn die Spannung auch zu einem Akkutyp mit niedrigerer Endspannung passt', () => {
  const doubt = (type, mv, mode = 'balance') => p.typeDoubt({ ...pack, type }, [mv, mv - 10, mv], mode);
  for (const type of ['LiPo', 'LiHV', 'LiIon']) {
    assert.match(doubt(type, 3300), /LiFe/);
    assert.match(doubt(type, 3300, 'storage'), /LiFe/);
    assert.equal(doubt(type, 3300, 'discharge') + doubt(type, 3600) + doubt(type, 3850), '');
  }
  assert.match(doubt('LiHV', 4190), /4,20 V/);
  assert.equal(doubt('LiHV', 4190, 'storage') + doubt('LiHV', 4050) + doubt('LiHV', 4300) + doubt('LiPo', 4190) + doubt('LiFe', 3300), '');
  assert.equal(p.typeDoubt(sixCells, [], 'charge'), '');
});

test('Einstellungen des Ladegeräts lesen und Tasten freigeben', () => {
  assert.equal(hex(p.settingsFrame()), '0f 03 5a 01 5b');
  assert.equal(hex(p.freeKeysFrame()), '0f 04 06 01 00 07');
  const reply = (...values) => [0x0f, 34, 0x5a, 1, 0, ...values, ...Array(24).fill(0)];
  assert.deepEqual(p.parseSettings(reply(1, 0, 120, 1, 0x13, 0x88)), { minutes: 120, mah: 5000 });
  assert.deepEqual(p.parseSettings(reply(0, 0, 120, 0, 0x13, 0x88)), { minutes: 0, mah: 0 });
  assert.equal(p.parseSettings(reply(7, 0, 120, 1, 0x13, 0x88)), null);
  assert.equal(p.parseSettings([0x0f, 3, 0x5a, 1, 0x5b]), null);
  assert.equal(p.loggedAnswer([0x0f, 4, 6, 0, 1, 7]), '0f 04 06 00 01 07');
  assert.equal(p.loggedAnswer(reply(1, 0, 120, 1, 0x13, 0x88, 0x77)), '0f 22 5a 01 00 01 00 78 01 13 88 …');
});

test('Safety Timer: warnt, wenn der Vorgang voraussichtlich länger dauert', () => {
  const big = { ...pack, capacity: 8500, chargeA: 1 };
  const warn = (battery, mode, cells, minutes = 240, own = 0) => p.timerWarning(battery, mode, cells, minutes, own);
  assert.match(warn(big, 'balance', [3850, 3850, 3850]), /etwa 4:\d\d h.*nach 240 min/);
  assert.equal(warn({ ...big, chargeA: 3 }, 'balance', [3850, 3850, 3850]), '');
  assert.equal(warn(big, 'balance', [3850, 3850, 3850], 0), '');
  assert.equal(warn(big, 'balance', [3850, 3850, 3850], null), '');
  assert.equal(warn(big, 'balance', [3850, 3850, 3850], 240, 500), '');
  // Zum Lagern zählt der Entladestrom, wenn der Akku voller ist als das Ziel.
  assert.match(warn({ ...big, chargeA: 8 }, 'storage', [4200, 4200, 4200]), /5:\d\d h/);
  assert.equal(warn(big, 'storage', [3790, 3790, 3790]), '');
  assert.match(warn(big, 'discharge', [4200, 4200, 4200]), /8:\d\d h/);
  // Ohne bekannten Ladestand zählt der längste Fall. Der geprüfte NiMH-Akku brauchte 2:12 h.
  const nimh = { ...pack, type: 'NiMH', cells: 6, capacity: 3000, chargeA: 1.5 };
  assert.equal(warn(nimh, 'charge', []), '');
  assert.match(warn(nimh, 'charge', [], 120), /bis zu 2:10 h/);
  assert.match(warn({ ...big, type: 'LiHV' }, 'balance', [3850, 3850, 3850]), /bis zu 8:30 h/);
});

test('Schwache Zelle nach der Widerstandsmessung', () => {
  const weak = (...mohms) => p.weakCells(mohms).map(({ cell }) => cell);
  // Am echten Ladegerät gemessen, gesunder Akku.
  assert.deepEqual(weak(5.5, 5.5, 5.0), []);
  assert.deepEqual(weak(5.1, 5.1, 5.1), []);
  assert.deepEqual(p.weakCells([5, 12, 6]), [{ cell: 2, mohm: 12, others: 5.5 }]);
  assert.deepEqual(weak(1.5, 1.5, 3), []);
  assert.deepEqual(weak(40, 50, 45), []);
  assert.deepEqual(weak(20, 40), [2]);
  assert.deepEqual(weak(5, null, 12), [3]);
  assert.deepEqual(weak(12), []);
  assert.deepEqual(weak(null, null), []);
});

test('Abstand der Zellen: Grenze nach Akkutyp und Funktion', () => {
  assert.deepEqual([['LiPo', 'balance'], ['LiIon', 'storage'], ['LiFe', 'charge'], ['LiPo', 'discharge'], ['NiMH', 'charge'], [undefined, 'balance'], ['LiPo', undefined]].map(([type, mode]) => p.driftLimit(type, mode)), [50, 50, 100, 0, 0, 0, 0]);
});
