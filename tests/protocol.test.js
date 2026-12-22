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
  assert.deepEqual(p.parseMeasurement(f), [{ mv: 3836, mohm: 3.5 }, { mv: 3836, mohm: 4 }, { mv: 3834, mohm: null }]);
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
test('QR-Code hin und zurück, Fremdes wird abgelehnt', () => {
  const b = { ...pack, name: 'Hubi; grün 1' };
  assert.deepEqual(p.fromQrText(p.toQrText(b)), b);
  for (const t of ['https://x.de', 'AKKU1;abcd;LiPo;3;2200;99;1;x', 'AKKU1;abcd;LiPo;3;2200;2;1;%']) assert.equal(p.fromQrText(t), null);
});
