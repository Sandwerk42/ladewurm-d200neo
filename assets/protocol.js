'use strict';
if (typeof require !== 'undefined') Object.assign(globalThis, require('./texts.js'));
// Befehle, Grenzwerte und Prüfungen für das SkyRC D200neo (Modell 100196).
// Grundlage: PROTOCOL.md aus lightheaded/ha-skyrc und die D200-Nex-Daten aus sidhantgoel/SkyCharger.
// Das Ladegerät prüft Startwerte selbst kaum. Deshalb gilt: nur startFrame() darf Startbefehle bauen.

const COMMAND = { STATUS: 0x55, PROGRAM: 0x5f, MEASURE: 0x58, START: 0x05, STOP: 0xfe, SETTINGS: 0x5a, KEYS: 0x06 };
const SIDES = { A: 1, B: 2 };
// Namen wie im Menü des Ladegeräts. Die Texte hier sind Schlüssel für t().
const MODES = {
  balance: { code: 0, name: 'Balance-Laden', question: '{0} auf Seite {1} mit Balance laden?', doing: 'Balance-Laden' },
  charge: { code: 1, name: 'Laden', question: '{0} auf Seite {1} ohne Balance laden?', doing: 'Laden' },
  storage: { code: 3, name: 'Lagern', question: '{0} auf Seite {1} lagern?', doing: 'Lagern' },
  discharge: { code: 2, name: 'Entladen', question: '{0} auf Seite {1} entladen?', doing: 'Entladen' },
};

// Spannungen je Zelle in mV. charge und storage stehen so in der Anleitung des D200neo, Seite 6, ebenso maxC,
// der übliche höchste Ladestrom im Verhältnis zur Kapazität. min: darunter startet die App nicht (tiefentladen).
const CHEMISTRIES = {
  LiPo: { code: 0, charge: 4200, cutoff: 3300, storage: 3800, min: 3000, maxC: 1 },
  LiIon: { code: 1, charge: 4100, cutoff: 3200, storage: 3700, min: 2500, maxC: 1 },
  LiFe: { code: 2, charge: 3650, cutoff: 2900, storage: 3300, min: 2000, maxC: 4 },
  LiHV: { code: 3, charge: 4350, cutoff: 3400, storage: 3850, min: 3000, maxC: 1 },
  // Ohne Balancer-Stecker: Das Ladegerät kennt nur die Gesamtspannung, resting ist der glaubwürdige Bereich je Zelle.
  // Werte aus der Anleitung und den SkyRC-Gerätedaten zu Modell 100196. peak ist der Spannungsabfall, der „voll“ bedeutet.
  // Im Startbefehl steht er dort, wo bei anderen Akkus die Ladespannung steht (Mitschnitt des SkyRC-Programms in pyskyrc).
  NiMH: { code: 4, peak: 6, cutoff: 900, cutoffMax: 1000, resting: [900, 1550], maxC: 2, usualC: 1, nominal: 1.2, cells: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
  NiCd: { code: 5, peak: 6, cutoff: 900, cutoffMax: 1000, resting: [900, 1550], maxC: 2, usualC: 1, nominal: 1.2, cells: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
  // In der Anleitung „Pb Lead-Acid Battery“ mit 6, 12 oder 24 V.
  Pb: { code: 6, charge: 2400, chargeMin: 2300, cutoff: 1900, cutoffMax: 2000, resting: [1750, 2350], maxC: 0.4, usualC: 0.2, nominal: 2, cells: [3, 6, 12] },
};
const LITHIUM_CELLS = [1, 2, 3, 4, 5, 6];
const cellChoices = type => CHEMISTRIES[type].cells || LITHIUM_CELLS;
/** true bei Akkus mit Balancer-Stecker. Nur dort kennt die App jede Zelle. */
const hasBalancer = type => !CHEMISTRIES[type].resting;
// Nummern der Funktionen im Befehl. Bei Lithium stehen sie in MODES.
const OTHER_MODES = { NiMH: { charge: 0, discharge: 2 }, NiCd: { charge: 0, discharge: 2 }, Pb: { charge: 0, discharge: 1 } };
const modeCode = (type, mode) => OTHER_MODES[type] ? OTHER_MODES[type][mode] : MODES[mode].code;
const supports = (type, mode) => modeCode(type, mode) !== undefined;

const LIMITS = { cells: [1, 15], capacity: [50, 50000], chargeA: [0.1, 20], storageA: [0.1, 20], dischargeA: [0.1, 2] };

// Ruhespannung je Zelle in mV und ungefährer Ladestand in Prozent, nach sidhantgoel/SkyCharger.
// Für LiHV gibt es dort keine Werte, deshalb zeigt die App dafür keinen Ladestand.
const CHARGE_LEVELS = {
  LiPo: [[3270, 0], [3610, 5], [3690, 10], [3710, 15], [3730, 20], [3750, 25], [3770, 30], [3790, 35], [3800, 40], [3820, 45], [3840, 50],
    [3850, 55], [3870, 60], [3910, 65], [3950, 70], [3980, 75], [4020, 80], [4080, 85], [4110, 90], [4150, 95], [4200, 100]],
  LiIon: [[3100, 0], [3200, 5], [3300, 10], [3400, 20], [3500, 30], [3600, 40], [3700, 50], [3800, 60], [3900, 70], [4000, 80], [4100, 90], [4200, 100]],
  LiFe: [[2500, 0], [3000, 10], [3200, 20], [3220, 30], [3250, 40], [3270, 50], [3290, 60], [3320, 70], [3350, 80], [3400, 90], [3650, 100]],
};

const STATE = { WORKING: 1, IDLE: 2, DONE: 3, ERROR: 4, READY: 5 };
const STATE_NAMES = { 1: 'läuft', 2: 'bereit', 3: 'fertig', 4: 'Fehler', 5: 'bereit', 6: 'Standby', 7: 'Netzteilbetrieb' };
const ERRORS = {
  1: 'Ladegerät zu heiß', 2: 'Akku zu heiß', 3: 'Eingangsspannung zu niedrig', 4: 'Eingangsspannung zu hoch',
  5: 'Zeitlimit erreicht', 6: 'Kapazitätslimit erreicht', 7: 'Akku verpolt', 11: 'Verbindung zum Akku unterbrochen',
  12: 'Zellspannung ungültig', 13: 'Balancer-Stecker prüfen', 14: 'kein Akku', 15: 'falsche Zellenzahl',
  16: 'Hauptstecker prüfen', 17: 'Akku war schon voll', 18: 'Laden nicht nötig', 19: 'Zellspannung zu hoch',
  20: 'Verbindung unterbrochen', 21: 'Verbindung unterbrochen', 22: 'Verbindung unterbrochen', 23: 'Akkufehler',
};

const stateName = state => STATE_NAMES[state] ? t(STATE_NAMES[state]) : t('Zustand {0}', state);

function frame(command, args) {
  const payload = [command, ...args];
  return Uint8Array.from([0x0f, payload.length + 1, ...payload, payload.reduce((sum, b) => sum + b, 0) & 0xff]);
}

const statusFrame = side => frame(COMMAND.STATUS, [SIDES[side]]);
// Diese Abfrage enthält den vierstelligen Gerätecode, jede Ziffer als eigenes Byte.
// Bei falschem Code blendet das Ladegerät den richtigen auf seinem Display ein.
const programFrame = (side, code) => frame(COMMAND.PROGRAM, [SIDES[side], ...[...code].map(Number)]);
// Eigene Einstellungen des Ladegeräts. Sie gelten für beide Seiten, die App liest sie nur.
const settingsFrame = () => frame(COMMAND.SETTINGS, [SIDES.A]);
// Jeder Befehl sperrt die Tasten am Ladegerät für etwa 20 Sekunden, dieser gibt sie wieder frei. Gefunden von
// stefanconea/ha-skyrc-q200neo, dort am Q200neo geprüft.
const freeKeysFrame = () => frame(COMMAND.KEYS, [SIDES.A, 0]);
const validCode = code => /^\d{4}$/.test(code);
const codeAccepted = f => f[12] === 1;
const measureFrame = side => frame(COMMAND.MEASURE, [SIDES[side]]);
const stopFrame = side => frame(COMMAND.STOP, [SIDES[side]]);

/** Gibt eine Liste verständlicher Fehler zurück, leer wenn alles passt. */
function batteryProblems(battery) {
  const problems = [];
  const inRange = (value, [min, max]) => typeof value === 'number' && value >= min && value <= max;
  if (!battery.name || !battery.name.trim()) problems.push(t('Bitte einen Namen eingeben.'));
  if (!Object.hasOwn(CHEMISTRIES, battery.type)) problems.push(t('Akkutyp fehlt.'));
  if (!Object.hasOwn(CHEMISTRIES, battery.type)) return problems;
  if (!cellChoices(battery.type).includes(battery.cells)) {
    problems.push(hasBalancer(battery.type) ? t('Zellenzahl: 1 bis 6.') : battery.type === 'Pb' ? t('Zellenzahl bei Pb: 3, 6 oder 12.') : t('Zellenzahl bei NiMH und NiCd: 4 bis 15.'));
  }
  if (!inRange(battery.capacity, LIMITS.capacity)) problems.push(t('Kapazität: 50 bis 50000 mAh.'));
  if (!problems.length) {
    for (const field of ['chargeMv', 'cutoffMv']) {
      if (battery[field] !== undefined && !inRange(battery[field], limits(battery.type, field))) problems.push(t('Zielspannung passt nicht zum Akkutyp.'));
    }
  }
  if (!inRange(battery.chargeA, LIMITS.chargeA)) problems.push(t('Ladestrom: 0,1 bis 20 A.'));
  if (battery.storageA !== undefined && !inRange(battery.storageA, LIMITS.storageA)) problems.push(t('Ladestrom beim Lagern: 0,1 bis 20 A.'));
  if (!inRange(battery.dischargeA, LIMITS.dischargeA)) problems.push(t('Entladestrom: 0,1 bis 2 A.'));
  return problems;
}

/** Ladestrom einer Funktion. Fürs Lagern kann ein Akku einen eigenen haben. */
const chargeCurrent = (battery, mode) => mode === 'storage' ? battery.storageA ?? battery.chargeA : battery.chargeA;

/** Erlaubte Werte. Die Zielspannung lässt sich nur zur schonenden Seite ändern: weniger voll oder weniger leer. */
function limits(type, field) {
  const { charge, chargeMin = charge - 200, cutoff, storage, cutoffMax = storage } = CHEMISTRIES[type];
  return { ...LIMITS, chargeMv: [chargeMin, charge], cutoffMv: [cutoff, cutoffMax] }[field];
}

// Was sich vor dem Start nur für einen Vorgang ändern lässt. chargeMv und cutoffMv gibt es im gespeicherten Akku nicht.
const RUN_FIELDS = {
  balance: ['chargeA', 'chargeMv'], charge: ['chargeA', 'chargeMv'],
  storage: ['storageA', 'dischargeA'], discharge: ['dischargeA', 'cutoffMv'],
};
// Bei NiMH und NiCd gibt es keine Ladespannung zum Einstellen.
const runFields = (type, mode) => (RUN_FIELDS[mode] || []).filter(field => field !== 'chargeMv' || CHEMISTRIES[type].charge);
const RUN_LABELS = { chargeA: 'Ladestrom', storageA: 'Ladestrom', dischargeA: 'Entladestrom', chargeMv: 'Zielspannung je Zelle', cutoffMv: 'Endspannung je Zelle' };

const isVoltage = field => field === 'chargeMv' || field === 'cutoffMv';
const runDefault = (battery, field) => field === 'chargeMv' ? CHEMISTRIES[battery.type].charge
  : field === 'cutoffMv' ? CHEMISTRIES[battery.type].cutoff
  : field === 'storageA' ? chargeCurrent(battery, 'storage') : battery[field];
const runText = (field, value) => isVoltage(field) ? volts(value) : decimal(value, 1) + ' A';

/** Akku mit den Eingaben für einen Vorgang, das Original bleibt gleich. Leere Eingaben nehmen den gespeicherten Wert. */
function forOneRun(battery, mode, inputs) {
  const run = { ...battery };
  const changes = [];
  const problems = [];
  for (const field of runFields(battery.type, mode)) {
    const text = (inputs[field] || '').trim().replace(',', '.');
    if (!text) continue;
    // Das Ladegerät kennt Schritte von 0,1 A, Spannungen gibt die App in 0,01 V an.
    const value = !/^\d+(\.\d+)?$/.test(text) ? NaN
      : isVoltage(field) ? Math.round(Number(text) * 100) * 10 : Math.round(Number(text) * 10) / 10;
    const [min, max] = limits(battery.type, field);
    const usual = runDefault(battery, field);
    if (!(value >= min && value <= max)) problems.push(t('{0}: {1} bis {2}.', t(RUN_LABELS[field]), runText(field, min), runText(field, max)));
    else if (value !== usual) {
      run[field] = value;
      changes.push(t('{0} {1} statt {2}', t(RUN_LABELS[field]), runText(field, value), runText(field, usual)));
    }
  }
  return { battery: run, changes, problems };
}

function program(battery, mode) {
  const chemistry = CHEMISTRIES[battery.type];
  const discharging = mode === 'discharge';
  // Bei NiMH, NiCd und Pb sendet auch das SkyRC-Programm beim Laden die Entladewerte mit.
  const onlyCharging = mode === 'charge' && hasBalancer(battery.type);
  return {
    chemistry: chemistry.code,
    cells: battery.cells,
    mode: modeCode(battery.type, mode),
    // Werte, die eine Funktion nicht kennt, bleiben null.
    charge: discharging ? 0 : Math.round(chargeCurrent(battery, mode) * 10),
    discharge: onlyCharging ? 0 : Math.round(battery.dischargeA * 10),
    lower: onlyCharging ? 0 : mode === 'storage' ? chemistry.storage : battery.cutoffMv ?? chemistry.cutoff,
    upper: discharging ? 0 : mode === 'storage' ? chemistry.storage : chemistry.peak ?? battery.chargeMv ?? chemistry.charge,
  };
}

/** Alle Werte, die ein Start sendet, für das Protokoll. Der selbst vergebene Name und die Kennung fehlen absichtlich. */
function startValues(side, battery, mode) {
  const p = program(battery, mode);
  const values = [`${t('Seite {0}', side)}: ${t(MODES[mode].name)}`, `${battery.type} ${battery.cells}S`, `${battery.capacity} mAh`];
  if (p.charge) values.push(`${t('Ladestrom')} ${decimal(p.charge / 10, 1)} A`);
  if (p.discharge) values.push(`${t('Entladestrom')} ${decimal(p.discharge / 10, 1)} A`);
  if (p.lower) values.push(`${t('untere Spannung')} ${volts(p.lower)}`);
  if (p.upper && CHEMISTRIES[battery.type].peak) values.push(`Delta-Peak ${p.upper} mV`);
  else if (p.upper) values.push(`${t('obere Spannung')} ${volts(p.upper)}`);
  return values.join(', ');
}

function startFrame(side, battery, mode) {
  if (!Object.hasOwn(SIDES, side) || !Object.hasOwn(MODES, mode)) throw new Error('Seite oder Modus fehlt.');
  const problems = batteryProblems(battery);
  if (problems.length) throw new Error(problems.join(' '));
  if (!supports(battery.type, mode)) throw new Error('Diese Funktion gibt es für diesen Akkutyp nicht.');
  const p = program(battery, mode);
  return frame(COMMAND.START, [
    SIDES[side], p.chemistry, p.cells, p.mode, p.charge, p.discharge,
    p.lower >> 8, p.lower & 0xff, p.upper >> 8, p.upper & 0xff, 0, 0, 0, 0, 0, 0,
  ]);
}

const signedByte = b => (b > 127 ? b - 256 : b);

// Leere Steckplätze liefern nur Rauschen bis etwa 0,1 V.
// Über 5 V kann keine einzelne Zelle haben.
const filled = mv => mv > 1000 && mv < 5000;
// Am Hauptstecker hängt etwas, am Balancer-Stecker nichts. Bei NiMH, NiCd und Pb ist das richtig.
const onlyMain = s => !s.cells.length && s.volts > 2.5;

/** Was an den Steckern nicht stimmt, sonst leer. Am Hauptstecker allein meldet das Ladegerät nur die Gesamtspannung. */
function wiringProblem(slots, { state, volts, cells }) {
  const working = state === STATE.WORKING;
  const first = slots.findIndex(filled);
  // Laden ohne Balancer-Stecker lässt sich am Ladegerät starten, das ist kein Fehler.
  // In Ruhe entscheidet erst der gewählte Akku, ob der Stecker fehlen darf, siehe startBlockers().
  if (first < 0) return '';
  if (!slots.slice(first, first + cells.length).every(filled)) return t('Zellen unklar erkannt. Bitte den Balancer-Stecker prüfen.');
  if (first > 0) return t('Der Balancer-Stecker sitzt versetzt oder hat schlechten Kontakt. Zieh ihn ab und steck ihn so ein, dass sein Minus am Minus der Buchse sitzt.');
  const sum = cells.reduce((total, mv) => total + mv, 0) / 1000;
  // Unter Last weicht die Gesamtspannung etwas ab, deshalb zählt der Vergleich nur in Ruhe.
  return !working && Math.abs(sum - volts) > sum * 0.1 ? t('Zellen und Gesamtspannung passen nicht zusammen. Bitte beide Stecker prüfen.') : '';
}

function parseStatus(f) {
  const word = i => f[i] * 256 + f[i + 1];
  const slots = [0, 1, 2, 3, 4, 5].map(i => word(17 + i * 2));
  const status = {
    side: f[3] === 1 ? 'A' : 'B',
    state: f[4],
    seconds: word(7),
    volts: word(9) === 0xffff ? 0 : word(9) / 1000,
    amps: word(11) === 0xffff ? 0 : word(11) / 1000,
    // Akku-Temperatur nur mit eingestecktem Fühler, sonst liefert das Ladegerät 0.
    batteryTemp: signedByte(f[13]) || null,
    chargerTemp: signedByte(f[14]) || null,
    cells: slots.filter(filled),
    wiring: '',
    capacity: 0,
    error: '',
  };
  if (status.state === STATE.ERROR) {
    const code = f[5] || f[6];
    status.error = ERRORS[code] ? t(ERRORS[code]) : t('Fehlercode {0}', code);
  } else {
    status.capacity = word(5);
  }
  status.wiring = wiringProblem(slots, status);
  return status;
}

/** Warnt, wenn der Ladestrom über dem liegt, was die Anleitung für diesen Akkutyp nennt. Sonst leer. */
function currentWarning(battery, mode) {
  const amps = chargeCurrent(battery, mode);
  const rate = amps / (battery.capacity / 1000);
  const { maxC, peak } = CHEMISTRIES[battery.type];
  if (mode === 'discharge') return '';
  if (peak && rate < 0.45) return t('{0} A sind nur {1} C. Unter 0,5 C erkennt das Ladegerät bei {2} womöglich nicht, wann der Akku voll ist.', decimal(amps, 1), decimal(rate, 1), battery.type);
  if (rate <= maxC * 1.05) return '';
  return t('{0} A sind {1} C. Für {2} nennt die Anleitung höchstens {3} C, hier also {4} A.',
    decimal(amps, 1), decimal(rate, 1), battery.type, maxC, decimal(maxC * battery.capacity / 1000, 1));
}

/** Ladestand in Prozent zu einer Zellspannung in mV oder null, wenn es für den Akkutyp keine Werte gibt. */
function levelAt(type, mv) {
  const curve = Object.hasOwn(CHARGE_LEVELS, type) ? CHARGE_LEVELS[type] : null;
  if (!curve) return null;
  const above = curve.findIndex(([limit]) => limit > mv);
  if (above <= 0) return above < 0 ? 100 : 0;
  const [[lowMv, low], [highMv, high]] = [curve[above - 1], curve[above]];
  return low + (high - low) * (mv - lowMv) / (highMv - lowMv);
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Was die Restzeit später braucht. Nur vor dem Start stimmt die Spannung, danach verfälscht sie der Strom. */
function runPlan(battery, mode, cells) {
  const { type, capacity } = battery;
  const p = program(battery, mode);
  const start = levelAt(type, mean(cells));
  const target = levelAt(type, mode === 'discharge' ? p.lower : p.upper);
  return start === null || target === null ? null : { mah: (target - start) / 100 * capacity, capacity, amps: p.charge / 10, targetMv: p.upper };
}

/**
 * Geschätzte Restzeit in Sekunden oder null. plan stammt aus runPlan(), points ist der Verlauf [Sekunden, Volt, Ampere, mAh].
 * Laden hat zwei Teile: erst gleicher Strom, dann gleiche Spannung mit sinkendem Strom bis etwa ein Zehntel.
 */
function secondsLeft(plan, mode, s, points) {
  // In der ersten Minute steigt der Strom noch an.
  if (!plan || s.seconds < 60 || s.amps < 0.03 || !s.cells.length) return null;
  const missing = Math.abs(plan.mah) - s.capacity;
  const charging = mode === 'balance' || mode === 'charge';
  if (!charging) return missing > 0 ? missing / 1000 / s.amps * 3600 : null;
  const end = plan.amps / 10;
  if (s.amps < plan.amps * 0.9 && mean(s.cells) > plan.targetMv - 40) {
    if (s.amps <= end) return null;
    // Der Strom sinkt schon: Aus den letzten zehn Minuten ablesen, wie schnell. Punkte mit vollem Strom zählen nicht.
    const before = points.find(point => point[0] >= s.seconds - 600 && point[2] < plan.amps * 0.95);
    const fall = before && s.seconds - before[0] >= 60 ? Math.log(before[2] / s.amps) : 0;
    const folds = Math.log(s.amps / end);
    const guesses = [];
    if (fall > 0.02) guesses.push(folds * (s.seconds - before[0]) / fall);
    // Zweiter Weg über die fehlende Menge und den mittleren Strom bis zum Ende.
    if (missing > 0) guesses.push(missing / 1000 / ((s.amps - end) / folds) * 3600);
    return guesses.length ? Math.min(...guesses) : null;
  }
  if (missing <= 0) return null;
  // Je höher der Strom zur Kapazität, desto mehr fließt erst im zweiten Teil. Dort ist er im Mittel 39 Prozent so hoch.
  const share = Math.min(0.3, 0.15 * plan.amps / (plan.capacity / 1000));
  const second = Math.min(missing, share * plan.capacity);
  return ((missing - second) + second / 0.39) / 1000 / s.amps * 3600;
}

/** Restzeit mit eigener Stoppgrenze in mAh: Es zählt, was zuerst kommt. */
function secondsToLimit(left, limitMah, s) {
  if (left === null || !limitMah) return left;
  return Math.min(left, Math.max(0, limitMah - s.capacity) / 1000 / s.amps * 3600);
}

/**
 * Warnt vor dem Start, wenn der Vorgang voraussichtlich länger dauert, als der Safety Timer im Ladegerät erlaubt. Sonst leer.
 * minutes ist dessen Wert, 0 heißt aus. own ist die eigene Stoppgrenze in mAh oder 0.
 */
function timerWarning(battery, mode, cells, minutes, own = 0) {
  if (!minutes) return '';
  const { type, capacity } = battery;
  const p = program(battery, mode);
  const plan = cells.length ? runPlan(battery, mode, cells) : null;
  const empties = mode === 'discharge' || mode === 'storage' && cells.length > 0 && mean(cells) > p.upper;
  const amps = (empties ? p.discharge : p.charge) / 10;
  let seconds;
  if (plan) seconds = secondsLeft({ ...plan, amps }, mode, { seconds: 60, amps, capacity: 0, cells }, []);
  // Ohne bekannten Ladestand zählt der längste Fall. Nickel und Blei brauchen beim Laden etwas mehr als ihre Kapazität.
  else seconds = capacity * (mode === 'storage' ? 0.6 : empties || hasBalancer(type) ? 1 : 1.1) / 1000 / amps * 3600;
  seconds = secondsToLimit(seconds, own, { capacity: 0, amps });
  // Die Schätzung ist ungenau, deshalb schon kurz davor warnen.
  if (seconds === null || seconds < minutes * 60 * 0.9) return '';
  const [time, unit] = roughTime(seconds);
  return `${plan || own ? t('Das dauert etwa {0} {1}.', time, unit) : t('Das dauert je nach Ladestand bis zu {0} {1}.', time, unit)} ${t('Der Safety Timer im Ladegerät bricht nach {0} min ab, dann ist der Vorgang vielleicht noch nicht fertig. Verträgt der Akku mehr Strom, stell ihn höher ein. Sonst erhöhe den Timer am Ladegerät.', minutes)}`;
}

/** Restzeit gerundet als [Zahl, Einheit], damit sie nicht genauer aussieht, als sie ist. */
function roughTime(seconds) {
  const minutes = seconds / 60;
  if (minutes < 10) return [String(Math.max(1, Math.round(minutes))), 'min'];
  const rounded = Math.round(minutes / 5) * 5;
  return rounded < 60 ? [String(rounded), 'min'] : [`${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`, 'h'];
}

/**
 * Geschätzter Ladestand in Prozent aus der mittleren Zellspannung, auf 5 gerundet, oder null.
 * Das Ladegerät schickt keinen Ladestand. Während eines Vorgangs verfälscht der Strom die Spannung,
 * dann zeigt die App nie 100 oder 0 Prozent.
 */
function chargeLevel(type, { cells, state, wiring }) {
  if (!cells.length || wiring) return null;
  const percent = levelAt(type, mean(cells));
  if (percent === null) return null;
  const rounded = Math.round(percent / 5) * 5;
  return state === STATE.WORKING ? Math.min(95, Math.max(5, rounded)) : rounded;
}

/** Wattstunden aus dem Verlauf [Sekunden, Volt, Ampere, mAh]. Das Ladegerät liefert sie per Bluetooth nicht. */
function wattHours(points) {
  let sum = 0;
  points.forEach((point, i) => {
    const before = points[i - 1] || [0, point[1], 0, 0];
    sum += (point[3] - before[3]) * (point[1] + before[1]) / 2;
  });
  return sum / 1000;
}

/** Innenwiderstand in mOhm ab Byte i. null heißt: kein Wert vom Ladegerät. */
function resistance(f, i) {
  const raw = (f[i] & 0x7f) * 256 + f[i + 1];
  return (f[i] & 0x80 ? raw / 10 : raw) || null;
}

/** Innenwiderstand des ganzen Akkus. */
const totalResistance = f => f.length > 8 ? resistance(f, 6) : null;

/**
 * Zellen mit deutlich höherem Innenwiderstand als die übrigen: [{ cell, mohm, others }], cell zählt ab 1.
 * Eigene, vorsichtige Schwelle: anderthalbmal so hoch und mindestens 3 mOhm mehr. Kleinere Abstände können am Stecker liegen.
 */
function weakCells(mohms) {
  return mohms.flatMap((mohm, i) => {
    const rest = mohms.filter((value, k) => k !== i && value).sort((a, b) => a - b);
    if (!mohm || !rest.length) return [];
    const others = (rest[Math.floor((rest.length - 1) / 2)] + rest[Math.ceil((rest.length - 1) / 2)]) / 2;
    return mohm >= others * 1.5 && mohm - others >= 3 ? [{ cell: i + 1, mohm, others }] : [];
  });
}

/** Spannung (mV) und Innenwiderstand (mOhm) je Zelle. */
function parseMeasurement(f) {
  const cells = [];
  // Der erste Eintrag ab Byte 4 ist der ganze Akku, danach folgen die Zellen.
  for (let i = 8; i + 4 < f.length && cells.length < 6; i += 4) {
    const mv = f[i] * 256 + f[i + 1];
    if (mv <= 1000) continue;
    cells.push({ mv, mohm: resistance(f, i + 2) });
  }
  return cells;
}

/** Was auf der Seite eingestellt ist. mode ist null, wenn die App die Funktion nicht kennt. */
function parseProgram(f) {
  const type = Object.keys(CHEMISTRIES).find(name => CHEMISTRIES[name].code === f[5] && cellChoices(name).includes(f[6]));
  const mode = type && Object.keys(MODES).find(name => modeCode(type, name) === f[7]);
  return { mode: mode || null, type: type || null, cells: f[6] };
}

/** Name des eingestellten Akkutyps, wenn das Ladegerät dabei den Balancer-Stecker nicht ausliest. Sonst leer. */
const typeWithoutCells = f => ({ 4: 'NiMH', 5: 'NiCd', 6: 'Pb', 7: 'Pb' })[f[5]] || '';

/** Zeit- und Mengengrenze des Ladegeräts, 0 heißt aus. null, wenn die Antwort nicht wie beim Q200neo aufgebaut ist. */
function parseSettings(f) {
  if (f.length < 12 || f[5] > 1 || f[8] > 1) return null;
  return { minutes: f[5] ? f[6] * 256 + f[7] : 0, mah: f[8] ? f[9] * 256 + f[10] : 0 };
}

const canStart = status => [STATE.IDLE, STATE.DONE, STATE.READY].includes(status.state);

/** true, wenn für diesen Akku Zellspannungen fehlen, weil die Seite am Ladegerät noch auf NiMH, NiCd oder Pb steht. */
const needsSwitch = (battery, status, setTo) => Boolean(status && setTo && hasBalancer(battery.type) && canStart(status) && !status.cells.length && !status.wiring);

const SWITCH_AMPS = 0.1;

/** Zum Umstellen kennt das Ladegerät nur den Startbefehl. Vorher muss wenigstens die Gesamtspannung zum Akku passen. */
function switchBlockers(battery, status) {
  if (!onlyMain(status)) return [t('Kein Akku erkannt.')];
  const { min, charge } = CHEMISTRIES[battery.type];
  const each = status.volts * 1000 / battery.cells;
  if (each >= min && each <= charge + 30) return [];
  return [t('Gemessen sind {0} V. Bei {1} mit {2} Zellen wären {3} bis {4} V glaubwürdig. Stimmen Akkutyp und Zellenzahl?',
    decimal(status.volts, 2), battery.type, battery.cells, decimal(min * battery.cells / 1000, 1), decimal(charge * battery.cells / 1000, 1))];
}

/** Derselbe Akkutyp mit dem kleinsten Strom, nur um die Seite umzustellen. */
const switchBattery = ({ id, name, type, cells, capacity }) => ({ id, name, type, cells, capacity, chargeA: SWITCH_AMPS, dischargeA: SWITCH_AMPS });

/** Vergleicht, was das Ladegerät eingestellt hat, mit dem, was gestartet werden sollte. */
function programMatches(f, battery, mode) {
  const p = program(battery, mode);
  const sameCurrents = (mode === 'discharge' || f[8] === p.charge) && (mode === 'charge' || f[9] === p.discharge);
  return f[5] === p.chemistry && f[6] === p.cells && f[7] === p.mode && sameCurrents;
}

/** Prüfungen für Akkus ohne Balancer-Stecker. Die Zellenzahl lässt sich nur an der Gesamtspannung abschätzen. */
function packBlockers(battery, status, mode) {
  if (status.cells.length || status.wiring) return [t('Am Balancer-Stecker sind Zellen angeschlossen, das passt nicht zu {0}. Ist das ein Lithium-Akku?', battery.type)];
  if (!onlyMain(status)) return [t('Kein Akku erkannt.')];
  const { resting: [low, high], cutoff } = CHEMISTRIES[battery.type];
  const each = status.volts * 1000 / battery.cells;
  if (each < low || each > high) {
    return [t('Gemessen sind {0} V. Bei {1} mit {2} Zellen wären {3} bis {4} V glaubwürdig. Stimmen Akkutyp und Zellenzahl?',
      decimal(status.volts, 2), battery.type, battery.cells, decimal(low * battery.cells / 1000, 1), decimal(high * battery.cells / 1000, 1))];
  }
  const empty = battery.cutoffMv ?? cutoff;
  if (mode === 'discharge' && each <= empty) return [t('Der Akku ist schon bei {0} je Zelle oder darunter.', volts(empty))];
  if (mode === 'charge' && battery.chargeMv && each >= battery.chargeMv) return [t('Der Akku ist schon bei {0} je Zelle oder darüber.', volts(battery.chargeMv))];
  return [];
}

/**
 * Sicherung für NiMH und NiCd: Erkennt das Ladegerät den Spannungsabfall nicht, lädt es immer weiter.
 * Spätestens bei 130 Prozent der Kapazität stoppt die Android-App. 0 heißt ohne Grenze.
 */
const chargeLimit = (battery, mode) => mode === 'charge' && CHEMISTRIES[battery.type].peak ? Math.round(battery.capacity * 1.3) : 0;

/**
 * Eigene Stoppgrenze in mAh für einen Vorgang. Sie darf nur früher greifen als die Sicherung der App, nie später.
 * Leer heißt ohne eigene Grenze, dann ist mah 0.
 */
function ownLimit(battery, input) {
  const text = (input || '').trim();
  const max = Math.round(battery.capacity * 1.3);
  if (!text) return { mah: 0, max, problem: '' };
  const mah = /^\d+$/.test(text) ? Number(text) : NaN;
  const fits = mah >= OWN_LIMIT_MIN && mah <= max;
  return { mah: fits ? mah : 0, max, problem: fits ? '' : t('{0}: {1} bis {2}.', t('Stopp bei'), OWN_LIMIT_MIN, `${max} mAh`) };
}
const OWN_LIMIT_MIN = 10;

/**
 * Um so viele mV darf der Abstand der Zellen beim Laden wachsen, bevor die App warnt. 0 heißt nicht prüfen.
 * Eigene Schätzung: Kurz vor voll steigt die Spannung steil, dann wächst der Abstand auch bei gesunden Akkus etwas, bei
 * LiFe am meisten. Beim Entladen gilt das am Ende noch stärker, deshalb dort keine Warnung.
 */
const driftLimit = (type, mode) => !type || !mode || mode === 'discharge' || !hasBalancer(type) ? 0 : type === 'LiFe' ? 100 : 50;

/**
 * Sicherung für NiMH und NiCd: Ohne Balancer-Stecker sieht das Ladegerät weder eine defekte Zelle noch einen schlechten Kontakt.
 * Beim normalen Laden liegen 1,4 bis 1,7 V je Zelle an, der Ladebaustein LTC4010 meldet ab 1,95 V einen Fehler (Analog Devices).
 * 1,85 V liegt dazwischen. Ein Sprung um 0,15 V je Zelle ist die Hälfte des normalen Bereichs. Beides in mV für den ganzen Akku.
 * Blei braucht das nicht: Dort begrenzt das Ladegerät selbst auf 2,4 V je Zelle.
 */
const voltageGuard = (battery, mode) => mode === 'charge' && CHEMISTRIES[battery.type].peak
  ? { high: 1850 * battery.cells, jump: 150 * battery.cells } : { high: 0, jump: 0 };

/** Gründe, warum dieser Akku auf dieser Seite jetzt nicht gestartet werden darf. */
function startBlockers(battery, status, mode) {
  if (!status) return [t('Noch keine Daten vom Ladegerät.')];
  if (status.state === STATE.WORKING) return [t('Auf dieser Seite läuft schon etwas.')];
  if (!canStart(status)) {
    return [status.error || t('Die Seite ist nicht bereit: {0}', stateName(status.state))];
  }
  if (!hasBalancer(battery.type)) return packBlockers(battery, status, mode);
  if (status.wiring) return [status.wiring];
  if (onlyMain(status)) return [t('Der Balancer-Stecker fehlt oder hat keinen Kontakt.')];
  if (!status.cells.length) return [t('Kein Akku erkannt. Ist der Balancer-Stecker eingesteckt?')];
  const blockers = [];
  if (status.cells.length !== battery.cells) {
    blockers.push(t('Angeschlossen sind {0} Zellen, dieser Akku hat {1}.', status.cells.length, battery.cells));
  }
  const { min, charge } = CHEMISTRIES[battery.type];
  const cutoff = battery.cutoffMv ?? CHEMISTRIES[battery.type].cutoff;
  const lowest = Math.min(...status.cells);
  if (mode === 'discharge' && lowest >= min && lowest <= cutoff) blockers.push(t('Der Akku ist schon bei {0} je Zelle oder darunter.', volts(cutoff)));
  if (lowest < min) blockers.push(t('Mindestens eine Zelle ist unter {0}. Der Akku ist tiefentladen.', volts(min)));
  if (Math.max(...status.cells) > charge + 30) blockers.push(t('Mindestens eine Zelle ist über {0}. Stimmt der Akkutyp?', volts(charge)));
  const charging = mode === 'balance' || mode === 'charge';
  if (charging && battery.chargeMv && Math.max(...status.cells) >= battery.chargeMv) blockers.push(t('Der Akku ist schon bei {0} je Zelle oder darüber.', volts(battery.chargeMv)));
  return blockers;
}

/**
 * Zellspannungen, die der gewählte Akkutyp haben kann, die aber auch zu einem Typ mit niedrigerer Endspannung passen.
 * Unmögliche Spannungen sperrt schon startBlockers(). LiPo und LiIon lassen sich an der Spannung nicht unterscheiden.
 * Ein LiFe-Akku liegt in Ruhe fast immer bei 3,2 bis 3,4 V, ein voller LiPo bei knapp 4,2 V.
 */
function typeDoubt(battery, cells, mode) {
  if (mode === 'discharge' || !hasBalancer(battery.type) || !cells.length) return '';
  const lowest = Math.min(...cells);
  const highest = Math.max(...cells);
  if (battery.type !== 'LiFe' && highest <= 3400) {
    return t('Die Zellen liegen bei {0}. Das passt zu einem fast leeren {1}, aber auch zu einem LiFe. Ein LiFe verträgt höchstens 3,65 V je Zelle. Mit diesen Einstellungen würde er überladen.', volts(highest), battery.type);
  }
  if (battery.type === 'LiHV' && mode !== 'storage' && lowest >= 4120 && highest <= 4230) {
    return t('Die Zellen liegen bei {0}. Das passt zu einem LiHV, aber auch zu einem vollen LiPo. Ein LiPo verträgt höchstens 4,20 V je Zelle. Mit diesen Einstellungen würde er überladen und könnte Feuer fangen.', volts(highest));
  }
  return '';
}

const volts = mv => decimal(mv / 1000, 2) + ' V';

// Das Protokoll kann man kopieren und weitergeben, deshalb bleibt Vertrauliches schon beim Schreiben draußen.
const hexText = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join(' ');

/** Ersetzt Bluetooth-Adresse, Gerätename und den Gerätecode in der Abfrage PROGRAM. */
function withoutPrivate(text) {
  return String(text)
    .replace(/([0-9a-f]{2}[:-]){5}[0-9a-f]{2}/gi, '…')
    .replace(/#?charger-\S+/gi, '…')
    .replace(/\b(0f 07 5f [0-9a-f]{2})( [0-9a-f]{2})+/gi, '$1 …');
}

/** Andere Antworten könnten eine Seriennummer enthalten, von ihnen steht nur der Anfang im Protokoll. */
function loggedAnswer(f) {
  const harmless = [COMMAND.START, COMMAND.STOP, COMMAND.PROGRAM, COMMAND.MEASURE, COMMAND.KEYS].includes(f[2]);
  // Was hinter den bekannten Einstellungen steht, ist nicht erforscht.
  if (f[2] === COMMAND.SETTINGS) return hexText(f.slice(0, 11)) + ' …';
  return harmless ? hexText(f) : hexText(f.slice(0, 3)) + ' …';
}

/** Setzt Antworten zusammen, die in mehreren Stücken ankommen, und prüft die Prüfsumme. */
class FrameReader {
  constructor() { this.buffer = []; }
  push(bytes) {
    this.buffer.push(...bytes);
    const frames = [];
    while (this.buffer.length) {
      const start = this.buffer.indexOf(0x0f);
      if (start < 0) { this.buffer = []; break; }
      this.buffer.splice(0, start);
      if (this.buffer.length < 2) break;
      const length = this.buffer[1] + 2;
      if (this.buffer.length < length) break;
      const candidate = this.buffer.slice(0, length);
      const sum = candidate.slice(2, -1).reduce((total, b) => total + b, 0) & 0xff;
      if (length > 3 && sum === candidate[length - 1]) {
        frames.push(candidate);
        this.buffer.splice(0, length);
      } else {
        this.buffer.shift();
      }
    }
    return frames;
  }
}

// QR-Inhalt: alle Akkudaten, damit der Aufkleber auch auf einem neuen Handy funktioniert.
function toQrText(b) {
  // Der Strom fürs Lagern steht nur darin, wenn es ihn gibt. So lesen auch ältere Versionen die übrigen Aufkleber.
  const own = b.storageA === undefined ? [] : [b.storageA];
  return ['AKKU1', b.id, b.type, b.cells, b.capacity, b.chargeA, b.dischargeA, encodeURIComponent(b.name), ...own].join(';');
}

function fromQrText(text) {
  const parts = String(text).split(';');
  if (![8, 9].includes(parts.length) || parts[0] !== 'AKKU1' || !/^[a-z0-9]{4,20}$/.test(parts[1])) return null;
  try {
    const battery = {
      id: parts[1], type: parts[2], cells: Number(parts[3]), capacity: Number(parts[4]),
      chargeA: Number(parts[5]), dischargeA: Number(parts[6]), name: decodeURIComponent(parts[7]).slice(0, 40),
    };
    if (parts.length === 9) battery.storageA = Number(parts[8]);
    return batteryProblems(battery).length ? null : battery;
  } catch {
    return null;
  }
}

// Akku-Datei: einfacher Text, den man auch am Handy ändern kann. Der Gerätecode gehört nicht hinein.
// Beim Lesen gelten deutsche und englische Feldnamen, Komma oder Punkt und jede Groß- und Kleinschreibung.
const FILE_FIELDS = {
  name: { label: 'Name', key: /^name$/, problem: 'Bitte einen Namen eingeben.' },
  type: { label: 'Akkutyp', key: /^(akkutyp|typ|battery type|type)$/, problem: 'Akkutyp: LiPo, LiHV, LiIon, LiFe, NiMH, NiCd oder Pb.' },
  cells: { label: 'Zellen', key: /^(zellen|zellenzahl|cells|cell count)$/, unit: 's', problem: 'Zellenzahl: Sie passt nicht zu einem Akku.' },
  // Manche Editoren zerstören Umlaute, deshalb zählt nur der Wortanfang.
  capacity: { label: 'Kapazität', key: /^(kapazit\S{1,3}|capacity)$/, unit: 'mah', shownUnit: ' mAh', problem: 'Kapazität: 50 bis 50000 mAh.' },
  chargeA: { label: 'Ladestrom', key: /^(ladestrom|charge current)$/, unit: 'a', shownUnit: ' A', problem: 'Ladestrom: 0,1 bis 20 A.' },
  storageA: { label: 'Ladestrom beim Lagern', key: /^(ladestrom beim lagern|storage charge current)$/, unit: 'a', shownUnit: ' A', optional: true, problem: 'Ladestrom beim Lagern: 0,1 bis 20 A.' },
  dischargeA: { label: 'Entladestrom', key: /^(entladestrom|discharge current)$/, unit: 'a', shownUnit: ' A', problem: 'Entladestrom: 0,1 bis 2 A.' },
  stickers: { label: 'SkyRC-Aufkleber', key: /^skyrc[- ](aufkleber|stickers?)$/, optional: true, problem: 'SkyRC-Aufkleber: Seriennummern wie SN12345678901234, getrennt mit Komma.' },
  id: { label: 'Kennung', key: /^(kennung|id)$/, optional: true, problem: 'Kennung ungültig. Lösch die Zeile oder lass sie unverändert.' },
};

/** Seriennummer von einem Aufkleber der SkyRC-App oder null. Akkudaten stehen dort nicht. */
function stickerNumber(text) {
  const number = String(text).trim();
  // Bekannt ist nur „SN“ mit 14 Ziffern. Andere Längen sind erlaubt, weil es weitere Ausgaben geben kann.
  return /^SN[A-Za-z0-9]{6,24}$/.test(number) ? number : null;
}

/** Ein Akku kann mehrere Aufkleber haben, zum Beispiel je einen für Laden und Lagern. Gespeichert als „SN…, SN…“. */
const stickersOf = battery => (battery.stickers || '').split(', ').filter(Boolean);

/** Setzt die Aufkleber eines Akkus. Ohne Aufkleber gibt es das Feld nicht. */
function setStickers(battery, numbers) {
  if (numbers.length) battery.stickers = [...new Set(numbers)].join(', ');
  else delete battery.stickers;
  return battery;
}

function toFileText(batteries) {
  const written = value => typeof value === 'number' ? (language() === 'de' ? String(value).replace('.', ',') : String(value)) : value;
  const blocks = batteries.map(b => Object.entries(FILE_FIELDS).filter(([field]) => b[field] !== undefined)
    .map(([field, { label, shownUnit = '' }]) => `${t(label)}: ${written(b[field])}${shownUnit}`).join('\n'));
  // Die Hinweise stehen in beiden Sprachen, weil die Datei auch weitergegeben wird.
  const notes = ['Du kannst die Werte ändern. Jeder Akku beginnt mit der Zeile „Name“.',
    'Die Kennung (ID) gehört zum QR-Code. Bei einem neuen Akku lässt du die Zeile weg.'];
  const help = ['Ladewurm', ...notes.map(note => ENGLISH[note]), ...notes].map(line => '# ' + line);
  return [help.join('\n'), ...blocks].join('\n\n') + '\n';
}

/** Wert eines Feldes oder null, wenn er nicht passt. */
function readField(field, text) {
  if (field === 'name') return text.slice(0, 40) || null;
  if (field === 'id') return /^[a-z0-9]{4,20}$/.test(text) ? text : null;
  if (field === 'stickers') {
    const numbers = text.split(/[,;\s]+/).filter(Boolean).map(stickerNumber);
    return numbers.length && !numbers.includes(null) ? setStickers({}, numbers).stickers : null;
  }
  const plain = text.toLowerCase().replace(/\s/g, '');
  if (field === 'type') return Object.keys(CHEMISTRIES).find(type => type.toLowerCase() === plain.replace('-', '')) || null;
  const { unit } = FILE_FIELDS[field];
  const digits = plain.endsWith(unit) ? plain.slice(0, -unit.length) : plain;
  if (!/^\d+([.,]\d+)?$/.test(digits)) return null;
  const value = Number(digits.replace(',', '.'));
  const [min, max] = LIMITS[field];
  return value >= min && value <= max && (field !== 'cells' || Number.isInteger(value)) ? value : null;
}

/**
 * Liest eine Akku-Datei und vergleicht sie mit den vorhandenen Akkus. newId() liefert eine neue Kennung.
 * Gibt null zurück, wenn kein Akku darin steht, sonst { added, changed, same, errors, order }.
 * Akkus mit einem Fehler fehlen im Ergebnis, der Fehler nennt die Zeile.
 */
function compareFile(text, existing, newId) {
  const blocks = [];
  const errors = [];
  String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const report = problem => { errors.push(t('Zeile {0}: {1}', i + 1, problem)); if (blocks.length) blocks.at(-1).broken = true; };
    const [, name, value] = /^([^:=]+)[:=](.*)$/.exec(line) || [];
    const key = (name || '').toLowerCase().replace(/\(.*\)/, '').trim();
    const field = Object.keys(FILE_FIELDS).find(f => FILE_FIELDS[f].key.test(key));
    if (field === 'name') blocks.push({ line: i + 1, battery: {} });
    if (!blocks.length) return; // Text vor dem ersten Akku
    if (!field) { report(t('Unbekannte Angabe „{0}“.', line.slice(0, 40))); return; }
    const { battery } = blocks.at(-1);
    if (field in battery) { report(t('„{0}“ steht doppelt.', t(FILE_FIELDS[field].label))); return; }
    battery[field] = readField(field, value.trim());
    if (battery[field] === null) report(t(FILE_FIELDS[field].problem));
  });
  if (!blocks.length) return null;

  const result = { added: [], changed: [], same: 0, errors, order: [] };
  const seen = new Set();
  const claimed = new Set(blocks.flatMap(({ battery, broken }) => broken ? [] : stickersOf(battery)));
  const given = new Set();
  for (const { line, battery, broken } of blocks.slice(0, 500)) {
    const missing = Object.keys(FILE_FIELDS).filter(field => !FILE_FIELDS[field].optional && !(field in battery));
    if (missing.length) errors.push(t('Akku ab Zeile {0}: Es fehlt {1}.', line, missing.map(field => t(FILE_FIELDS[field].label)).join(', ')));
    if (missing.length || broken) continue;
    // Eine Kennung, die schon vorkam, stammt meist von einem kopierten Block.
    const wantedId = seen.has(battery.id) ? undefined : battery.id;
    const known = existing.find(b => wantedId ? b.id === wantedId : b.name.toLowerCase() === battery.name.toLowerCase() && !seen.has(b.id));
    const entry = { id: known?.id || wantedId || newId(), name: battery.name, type: battery.type, cells: battery.cells,
      capacity: battery.capacity, chargeA: battery.chargeA, dischargeA: battery.dischargeA };
    if ('storageA' in battery) entry.storageA = battery.storageA;
    if (batteryProblems(entry).length) { errors.push(t('Akku ab Zeile {0}: {1}', line, batteryProblems(entry).join(' '))); continue; }
    seen.add(entry.id);
    // Jeder Aufkleber gehört zu einem Akku, in der Datei zählt der erste. Fehlt die Zeile, behält der Akku seine.
    const own = 'stickers' in battery ? stickersOf(battery).filter(number => !given.has(number)) : stickersOf(known || {}).filter(number => !claimed.has(number));
    own.forEach(number => given.add(number));
    setStickers(entry, own);
    result.order.push(entry.id);
    if (!known) result.added.push(entry);
    else if (Object.keys(FILE_FIELDS).every(field => entry[field] === known[field] || field === 'stickers' && !('stickers' in battery))) result.same++;
    else result.changed.push(entry);
  }
  return result;
}

/** Runde Achsenwerte, die min bis max einschließen: höchstens fünf Abschnitte, Schritte ab 0,05. */
function axisTicks(min, max) {
  const step = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find(s => Math.ceil(max / s - 1e-6) - Math.floor(min / s + 1e-6) <= 5) || 50;
  let first = Math.floor(min / step + 1e-6);
  let last = Math.ceil(max / step - 1e-6);
  // Eine gleichbleibende Spannung liegt sonst genau auf dem Rand.
  while (last - first < 2) { last++; if (first > 0 && last - first < 2) first--; }
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(2)));
}

/** Teilt einen Verlauf dort, wo Messwerte fehlen, damit dort keine Linie entsteht. */
function withoutGaps(points) {
  const steps = points.slice(1).map((point, i) => point[0] - points[i][0]).sort((a, b) => a - b);
  // Bei langen Vorgängen fehlt absichtlich jeder zweite Punkt, deshalb zählt auch der übliche Abstand.
  const most = Math.max(60, 4 * (steps[steps.length >> 1] || 0));
  const parts = [];
  points.forEach((point, i) => { if (i && point[0] - points[i - 1][0] <= most) parts.at(-1).push(point); else parts.push([point]); });
  return parts;
}

/** Wenige Messpunkte fürs Protokoll: in festen Abständen, dazu jeder Sprung mit dem Punkt davor. */
function keyPoints(points) {
  if (!points.length) return [];
  const step = Math.max(60, (points.at(-1)[0] - points[0][0]) / 40);
  const jumps = (a, b) => Math.abs(b[1] - a[1]) > 0.02 * a[1] || Math.abs(b[2] - a[2]) > Math.max(0.1, 0.1 * a[2]);
  let shownAt = -Infinity;
  return points.filter((point, i) => {
    const wanted = point[0] - shownAt >= step || i === points.length - 1 || jumps(point, points[i + 1]) || i && jumps(points[i - 1], point);
    if (wanted) shownAt = point[0];
    return wanted;
  });
}

/** Vorschlag für den Entladestrom: 0,5 C, höchstens 1 A. */
const suggestedDischarge = capacity => Math.min(1, Math.max(0.1, Math.floor(capacity / 200 + 1e-6) / 10));

if (typeof module !== 'undefined') {
  module.exports = { timerWarning, weakCells, driftLimit, program, chargeLimit, ownLimit, OWN_LIMIT_MIN, supports, runPlan, secondsLeft, secondsToLimit, roughTime, chargeLevel, startValues, withoutPrivate, loggedAnswer, forOneRun, toFileText, compareFile, suggestedDischarge, currentWarning, wattHours, measureFrame, parseMeasurement, parseProgram, totalResistance, validCode, codeAccepted, startFrame, stopFrame, statusFrame, programFrame, settingsFrame, parseSettings, freeKeysFrame, parseStatus, programMatches, startBlockers, typeDoubt, batteryProblems, FrameReader, toQrText, fromQrText, stickerNumber, stickersOf, setStickers, axisTicks, withoutGaps, voltageGuard, keyPoints, typeWithoutCells, needsSwitch, switchBlockers, switchBattery };
}
