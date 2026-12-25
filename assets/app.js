'use strict';
const $ = id => document.getElementById(id);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join(' ');
const POLL_MS = 500;
const RELAXED_POLL_MS = 1500;
const ANSWER_MS = 2500;

// ---------- Speicher ----------

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { log(t('Speichern fehlgeschlagen')); }
}

let batteries = load('akkus.v1', []).filter(b => !batteryProblems(b).length);
const jobs = load('jobs.v1', {}); // Was diese App je Seite gestartet hat, nur für die Anzeige.
const status = { A: null, B: null };
let current = null;
let picked = { side: '', mode: '' };
let editing = null;
let connected = false;
let busy = false;

function log(raw) {
  const text = withoutPrivate(raw);
  const time = new Date().toLocaleTimeString(locale());
  $('log').textContent = ($('log').textContent + `${time} ${text}\n`).slice(-12000);
}

// ---------- Optionen ----------

const LANGUAGES = [['en', 'English'], ['de', 'Deutsch']];
const THEMES = [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']];
const REMIND_MINUTES = [5, 15, 30];
const DISPLAYS = [
  ['cells', 'Zellspannungen'],
  ['left', 'Restzeit (geschätzt)'],
  ['level', 'Ladestand (geschätzt)'],
  ['resistance', 'Innenwiderstand'],
  ['power', 'Leistung in Watt'],
  ['temperature', 'Temperatur'],
  ['chart', 'Verlauf von Spannung und Strom'],
  ['measure', 'Akku messen'],
  ['labels', 'QR-Codes drucken und speichern'],
  ['protocol', 'Verbindungsprotokoll'],
];
const options = { language: 'en', theme: 'auto', hidden: [], autoUpdate: true, notes: true, ownLimit: false, remind: false, remindMinutes: 15, freeKeys: false, labelMm: 28, labelText: true, ...load('optionen.v1', {}) };
const shown = key => !options.hidden.includes(key);

function applyTheme() {
  const night = window.Ladegeraet ? window.Ladegeraet.isNight() : matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = options.theme === 'dark' || (options.theme === 'auto' && night);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  window.Ladegeraet?.setDark(dark);
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').onchange = applyTheme;

function switchRow(key, text) {
  const label = element('label', text);
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.id = 'show-' + key;
  box.checked = shown(key);
  box.onchange = () => {
    const hidden = options.hidden.filter(other => other !== key);
    if (!box.checked) hidden.push(key);
    // Ohne Funktion könnte man keinen Akku mehr starten.
    if (Object.keys(MODES).every(mode => hidden.includes(mode))) {
      box.checked = true;
      $('optionsHint').textContent = t('Mindestens eine Funktion muss sichtbar bleiben.');
      return;
    }
    $('optionsHint').textContent = '';
    options.hidden = hidden;
    save('optionen.v1', options);
    render();
  };
  label.append(box);
  return label;
}

function optionButton(key, value, title, apply) {
  const button = element('button', title);
  button.setAttribute('aria-pressed', options[key] === value);
  button.onclick = () => {
    options[key] = value;
    save('optionen.v1', options);
    apply();
    openOptions();
  };
  return button;
}

// ---------- Meldungen aufs Handy ----------

const canNotify = Boolean(window.Ladegeraet?.setNotes);

/** Gibt der Android-App alle Texte der Meldungen, weil sie auch ohne diese Seite melden muss. */
function sendNoteTexts() {
  if (!canNotify) return;
  window.Ladegeraet.setNotes(JSON.stringify({
    on: options.notes,
    language: language(),
    runChannel: t('Laufender Vorgang'),
    resultChannel: t('Fertig, Fehler und Verbindung'),
    running: t('Ladewurm überwacht'),
    searching: t('Verbindung unterbrochen, Ladewurm sucht'),
    side: t('Seite {0}'),
    finish: t('fertig etwa {0}'),
    done: t('Fertig: {0}'),
    amount: t('{0} mAh in {1} h'),
    error: t('Fehler: {0}'),
    errorCode: t('Fehlercode {0}'),
    ended: t('Beendet: {0}'),
    endedText: t('Das Ladegerät hat aufgehört, aber nicht „fertig“ gemeldet. Vielleicht hat jemand dort gestoppt, sonst bitte nachsehen.'),
    stopped: t('Gestoppt: {0}'),
    look: t('Bitte am Ladegerät nachsehen.'),
    freeKeys: options.freeKeys,
    remindMinutes: options.remind ? options.remindMinutes : 0,
    remind: t('Zeit zum Nachsehen'),
    limitText: t(LIMIT_TEXT),
    ownLimitText: t(OWN_LIMIT_TEXT),
    voltageText: t(VOLTAGE_TEXT),
    stopFailed: t(STOP_FAILED_TEXT),
    drift: t('Zellen laufen auseinander: {0}'),
    driftText: t(DRIFT_TEXT),
    driftCell: t(DRIFT_CELL),
    driftAdvice: t(DRIFT_ADVICE),
    lost: t('Verbindung zum Ladegerät verloren'),
    lostText: t('Der Vorgang läuft dort vermutlich weiter. Ob er fertig wird, sieht die App gerade nicht. Bitte nachsehen.'),
    killed: t('Überwachung unterbrochen'),
    killedText: t('Android hat Ladewurm beendet, deshalb kommt keine Meldung mehr. Öffne die App und sieh am Ladegerät nach.'),
    errors: Object.fromEntries(Object.entries(ERRORS).map(([code, text]) => [code, t(text)])),
  }));
}

const LIMIT_TEXT = 'Die App hat gestoppt, weil 130 Prozent der Kapazität geladen sind. Das Ladegerät hat das Ende nicht erkannt. Prüfe, ob der Akku warm ist.';
const OWN_LIMIT_TEXT = 'Die App hat bei {0} mAh gestoppt, wie du es eingestellt hast.';
const VOLTAGE_TEXT = 'Die App hat gestoppt, weil die Spannung unmöglich hoch oder plötzlich stark gestiegen ist. Oft ist ein Stecker lose oder eine Zelle defekt. Trenne den Akku, prüfe Stecker und Kabel und fühl, ob er heiß ist. Lade ihn nicht einfach weiter.';
const STOP_FAILED_TEXT = 'Die App wollte stoppen, aber das Ladegerät läuft weiter. Bitte sofort am Ladegerät stoppen!';
const DRIFT_TEXT = 'Der Unterschied zwischen den Zellen ist von {0} auf {1} mV gewachsen.';
const DRIFT_CELL = 'Zelle {0} weicht am stärksten ab.';
const DRIFT_ADVICE = 'Vielleicht ist eine Zelle schwächer, oder der Balancer-Stecker hat schlechten Kontakt. Die App stoppt nicht. Sieh nach und stoppe, wenn der Unterschied weiter wächst oder der Akku warm oder dick wird.';

const sharedInfo = { A: '', B: '' };

/** Name und geschätztes Ende für die Meldung. Schickt sie nur, wenn sich etwas deutlich ändert. */
function shareRunInfo(side) {
  const s = status[side];
  if (!canNotify || !s) return;
  if (s.state !== STATE.WORKING) { sharedInfo[side] = ''; return; }
  const running = programs[side];
  const name = jobs[side]?.name || (running?.type ? `${running.type} ${running.cells}S` : '');
  const mode = jobs[side]?.mode || running?.mode;
  const label = [name, mode && t(MODES[mode].name)].filter(Boolean).join(' · ');
  const left = timeLeft(side);
  // Kurz vor dem Ende wären fünf Minuten zu grob.
  const step = (left < 600 ? 1 : 5) * 60000;
  const finish = left === null ? 0 : Math.round((Date.now() + left * 1000) / step) * step;
  if (sharedInfo[side] === label + finish) return;
  sharedInfo[side] = label + finish;
  const { high = 0, jump = 0 } = jobs[side]?.guard || {};
  window.Ladegeraet.setRunInfo(side, label, String(finish), String(jobs[side]?.limit || 0), Boolean(jobs[side]?.own), String(high), String(jump),
    String(driftLimit(jobs[side]?.type || running?.type, mode)));
}

/** Android ruft das auch auf, wenn man aus den Einstellungen zurückkommt. */
function renderNotes() {
  $('notes').hidden = !canNotify;
  if (!canNotify) return;
  const allowed = window.Ladegeraet.notesAllowed();
  const free = window.Ladegeraet.batteryFree();
  $('notesText').textContent = !options.notes ? ''
    : allowed ? t('Ladewurm meldet sich, wenn ein Vorgang fertig ist, ein Fehler auftritt oder die Verbindung länger als eine Minute fehlt.')
      : t('Android erlaubt Ladewurm noch keine Meldungen. Beim ersten Start fragt Android danach, oder du erlaubst sie hier.');
  $('notesAllow').hidden = !options.notes || allowed;
  $('remind').hidden = !options.notes;
  $('remindChoice').hidden = !options.remind;
  $('batteryText').hidden = $('batteryFree').hidden = !options.notes || free;
}
$('notesAllow').onclick = () => window.Ladegeraet.openSettings('notes');
$('batteryFree').onclick = () => window.Ladegeraet.openSettings('app');

/** Schalter für eine Option mit nur an und aus. */
function toggle(key, text, apply = () => {}) {
  const label = element('label', text);
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = options[key];
  box.onchange = () => { options[key] = box.checked; save('optionen.v1', options); apply(); };
  label.append(box);
  return label;
}

function openOptions() {
  $('languageChoice').replaceChildren(...LANGUAGES.map(([value, title]) => optionButton('language', value, title, applyLanguage)));
  $('themeChoice').replaceChildren(...THEMES.map(([value, title]) => optionButton('theme', value, t(title), applyTheme)));
  $('functionSwitches').replaceChildren(...Object.entries(MODES).map(([key, mode]) => switchRow(key, t(mode.name))));
  $('displaySwitches').replaceChildren(...DISPLAYS.map(([key, text]) => switchRow(key, t(text))));
  $('updateSwitch').replaceChildren(toggle('autoUpdate', t('Beim Start nach Updates suchen')));
  const changed = () => { sendNoteTexts(); renderNotes(); };
  $('notesSwitch').replaceChildren(toggle('notes', t('Meldung aufs Handy'), changed));
  $('remindSwitch').replaceChildren(toggle('remind', t('Ans Nachsehen erinnern'), changed));
  $('remindChoice').replaceChildren(...REMIND_MINUTES.map(minutes => optionButton('remindMinutes', minutes, t('{0} min', minutes), sendNoteTexts)));
  // Stoppen kann nur die Android-App.
  $('ownLimit').hidden = !canNotify;
  $('keysSwitch').replaceChildren(toggle('freeKeys', t('Tasten am Ladegerät freigeben'), () => { keysFailed = 0; keysAnswer = ''; if (options.freeKeys) log(t('gesendet {0}', hex(freeKeysFrame()))); sendNoteTexts(); renderSettings(); }));
  settingsRead = false;
  renderSettings();
  $('ownLimitSwitch').replaceChildren(toggle('ownLimit', t('Eigene Stoppgrenze in mAh')));
  renderNotes();
  $('optionsHint').textContent = '';
  if (view !== 'options') show('options');
  return true;
}

// ---------- Verbindung: Android-App oder Bluetooth im PC-Browser ----------

const FFE0 = '0000ffe0-0000-1000-8000-00805f9b34fb';
const FFE1 = '0000ffe1-0000-1000-8000-00805f9b34fb';
const reader = new FrameReader();

const androidLink = window.Ladegeraet && {
  connect() { window.Ladegeraet.scan(); },
  send(frame) { window.Ladegeraet.send(hex(frame)); },
  close() { window.Ladegeraet.close(); },
};

const browserLink = {
  async connect() {
    if (!navigator.bluetooth) throw new Error(t('Dieser Browser kann kein Bluetooth. Bitte Edge oder Chrome benutzen.'));
    const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [FFE0] });
    this.device = device;
    device.ongattserverdisconnected = () => onLinkEvent('error', t('Verbindung getrennt.'));
    setLinkText('Verbinde …');
    const server = await device.gatt.connect();
    this.channel = await (await server.getPrimaryService(FFE0)).getCharacteristic(FFE1);
    this.channel.oncharacteristicvaluechanged = event => {
      const view = event.target.value;
      onBytes(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    };
    await this.channel.startNotifications();
    await wait(600); // Direkt nach dem Verbinden wird der erste Befehl sonst verschluckt.
    onLinkEvent('ready', device.name || t('Ladegerät'));
  },
  send(frame) { return this.channel.writeValueWithoutResponse(frame); },
  close() { this.device?.gatt.disconnect(); },
};
const link = androidLink || browserLink;

let linkMessage = ['Nicht verbunden'];
function setLinkText(...message) {
  linkMessage = message;
  $('linkText').textContent = t(...message);
}

async function connect() {
  $('connect').disabled = true;
  $('devices').replaceChildren();
  setLinkText('Suche Ladegerät …');
  try {
    await link.connect();
  } catch (error) {
    onLinkEvent('error', error.name === 'NotFoundError' ? t('Kein Ladegerät ausgewählt.') : error.message);
  }
}

/** Ereignisse der Verbindung. Die Android-App ruft diese Funktion direkt auf. */
function onLinkEvent(type, value, extra) {
  if (type === 'data') { onBytes(value.split(' ').map(b => parseInt(b, 16))); return; }
  // Bei Meldungen steht in extra der Wert für {0}.
  // Adresse und Name des Ladegeräts gehören nicht ins Protokoll, das man kopieren und weitergeben kann.
  log(type === 'device' || type === 'ready' ? type : `${type} ${t(value, extra && t(extra))}`);
  if (type === 'device') offerDevice(value, extra);
  if (type === 'state') setLinkText(value, extra);
  if (type === 'scanEnd') {
    $('connect').disabled = false;
    setLinkText($('devices').childElementCount ? 'Tippe dein Ladegerät an:' : 'Kein Ladegerät gefunden. Ist es an und die SkyRC-App geschlossen?');
  }
  if (type === 'ready') {
    connected = true;
    $('devices').replaceChildren();
    $('connect').disabled = false;
    render();
    setLinkText('Verbunden mit {0}', value);
    poll();
  }
  const alarm = { limit: LIMIT_TEXT, voltage: VOLTAGE_TEXT, stopFailed: STOP_FAILED_TEXT }[type];
  if (type === 'ownLimit') tell(`${t('Seite {0}', value)}: ${t(OWN_LIMIT_TEXT, extra)}`);
  if (type === 'drift') {
    const [from, to, cell] = extra.split(',').map(Number);
    const text = [`${t('Seite {0}', value)}:`, t(DRIFT_TEXT, from, to), ...(cell ? [t(DRIFT_CELL, cell)] : []), t(DRIFT_ADVICE)].join(' ');
    log(text);
    tell(text);
  }
  if (alarm) tell(`${t('Seite {0}', value)}: ${t(alarm)}`);
  if (type === 'error') {
    disconnected();
    setLinkText(value, extra && t(extra));
  }
}

function disconnected() {
  $('silent').hidden = true;
  connected = false;
  status.A = status.B = null;
  resistances.A = resistances.B = null;
  measuring?.resolve(null);
  programs.A = programs.B = null;
  setTo.A = setTo.B = null;
  settings = null;
  settingsRead = false;
  keysFailed = 0;
  renderSettings();
  // Nach dem Trennen kennt Android die Lademenge nicht mehr, deshalb muss sie neu geschickt werden.
  sharedInfo.A = sharedInfo.B = '';
  codeKnown = false;
  $('connect').disabled = false;
  render();
}

function offerDevice(address, name) {
  if (address === load('charger.v1', '')) { window.Ladegeraet.connect(address, name); return; }
  const button = document.createElement('button');
  button.textContent = name;
  button.onclick = () => {
    save('charger.v1', address);
    $('devices').replaceChildren();
    window.Ladegeraet.connect(address, name);
  };
  if (/charger|skyrc|d200/i.test(name)) $('devices').prepend(button);
  else $('devices').append(button);
}

// ---------- Fragen und Antworten: immer nur ein Befehl gleichzeitig ----------

let waiting = null;
let firmware = ''; // Nicht jedes Ladegerät nennt sie in seiner Antwort.
let queue = Promise.resolve();

function onBytes(bytes) {
  for (const frame of reader.push(bytes)) {
    // Laufende Abfragen würden das Protokoll füllen.
    if (!(waiting?.quiet && waiting.command === frame[2]) && ![COMMAND.STATUS, COMMAND.KEYS].includes(frame[2])) log(t('empfangen {0}', loggedAnswer(frame)));
    if (frame[2] === COMMAND.PROGRAM && (frame[10] || frame[11])) firmware = `${frame[10]}.${String(frame[11]).padStart(2, '0')}`;
    if (frame[2] === COMMAND.MEASURE) { if (measuring && SIDES[measuring.side] === frame[3]) measuring.resolve(frame); continue; }
    // Bestätigungen für Start, Stopp und Tasten nennen nicht immer die Seite.
    const isAck = [COMMAND.START, COMMAND.STOP, COMMAND.KEYS].includes(frame[2]);
    if (frame[2] === COMMAND.KEYS) logKeys(frame);
    if (waiting && waiting.command === frame[2] && (isAck || waiting.side === frame[3])) waiting.resolve(frame);
  }
}

function request(frame, quiet = false) {
  const answer = queue.then(() => new Promise((resolve, reject) => {
    if (!connected) { reject(new Error(t('Nicht verbunden.'))); return; }
    const finish = result => { clearTimeout(timer); waiting = null; resolve(result); };
    const timer = setTimeout(() => finish(null), ANSWER_MS);
    waiting = { command: frame[2], side: frame[3], quiet, resolve: finish };
    if (!quiet && ![COMMAND.STATUS, COMMAND.KEYS].includes(frame[2])) log(t('gesendet {0}', hex(frame)));
    Promise.resolve(link.send(frame)).catch(error => { log(t('Senden: {0}', error.message)); finish(null); });
  }));
  queue = answer.catch(() => {});
  return answer;
}

/** Sendet einen Befehl, dessen Antwort später kommt. Die nächsten Befehle warten nur kurz. */
function sendOnly(frame) {
  const sent = queue.then(async () => {
    if (!connected) throw new Error(t('Nicht verbunden.'));
    log(t('gesendet {0}', hex(frame)));
    await link.send(frame);
    await wait(300);
  });
  queue = sent.catch(() => {});
  return sent;
}

// ---------- Gerätecode ----------

const chargerCode = () => { const code = load('code.v1', '0000'); return validCode(code) ? code : '0000'; };

let codeKnown = false;

/** Prüft den Gerätecode einmal je Verbindung und fragt nach, wenn das Ladegerät einen anderen verlangt. */
async function checkCode() {
  let text = t('Dein Ladegerät zeigt gerade ein Passwort mit vier Ziffern an. Tippe es hier ein, die App merkt es sich.');
  for (;;) {
    // Der erste Befehl nach dem Verbinden geht am Ladegerät oft verloren, deshalb mehrere Versuche.
    let answer = null;
    for (let i = 0; i < 4 && !answer; i++) answer = await request(programFrame('A', chargerCode()));
    if (!answer) { log(t('Gerätecode: keine Antwort')); return; }
    if (codeAccepted(answer)) { codeKnown = true; log(t('Gerätecode angenommen')); return; }
    log(t('Gerätecode abgelehnt'));
    const code = await askCode(text);
    if (code === null || !connected) return;
    if (validCode(code)) save('code.v1', code);
    text = t('Das hat nicht gepasst. Bitte gib die vier Ziffern vom Display des Ladegeräts ein.');
  }
}

/** Hat am Ladegerät selbst ein neuer Vorgang begonnen, gehören Akku und Grenzen des letzten nicht dazu. */
function forgetOldJob(side, before) {
  const job = jobs[side];
  const now = status[side];
  if (!job || now?.state !== STATE.WORKING || Date.now() - job.at <= 15000) return;
  // Der Vergleichswert muss aus dem Vorgang der App stammen und nicht noch von dem davor.
  const restarted = before && before.at - job.at > 15000 && now.seconds < before.seconds && now.capacity <= before.capacity;
  if (!job.over && !restarted) return;
  delete jobs[side];
  save('jobs.v1', jobs);
}

const otherSide = side => side === 'A' ? 'B' : 'A';
const sentCells = { A: [], B: [] }; // Zellen aus der Antwort, bevor fremde aussortiert sind.

/** true, wenn das Ladegerät für beide Seiten dieselben Zellen meldet, bis auf die erlaubte Abweichung in mV. */
const sameCells = tolerance => sentCells.A.length > 0 && sentCells.A.length === sentCells.B.length
  && sentCells.A.every((mv, i) => Math.abs(mv - sentCells.B[i]) <= tolerance);

/**
 * Steht eine Seite auf NiMH, NiCd oder Pb, misst das Ladegerät dort keine Zellen. Der D200neo schickt in der Antwort
 * dann die Zellen der anderen Seite mit. Sie dürfen weder in die Anzeige noch in die Prüfungen vor dem Start.
 */
function withOwnCells(side, s) {
  sentCells[side] = s.cells;
  const running = programs[side]?.type || jobs[side]?.type;
  const type = s.state !== STATE.WORKING ? setTo[side]?.type : running && (hasBalancer(running) ? '' : running);
  // Ist der eingestellte Typ noch nicht gelesen, sind gleiche Zellen auf beiden Seiten verdächtig.
  return type || type === undefined && sameCells(5) ? { ...s, cells: [], wiring: '' } : s;
}

async function readStatus(side) {
  const answer = await request(statusFrame(side));
  const before = status[side];
  status[side] = answer ? { ...parseStatus(answer), at: Date.now() } : null;
  if (status[side]) status[side] = withOwnCells(side, status[side]);
  // Läuft die Zeit rückwärts, hat ein neuer Vorgang begonnen.
  if (before && status[side]?.seconds < before.seconds) programs[side] = null;
  remember(side, status[side]);
  // Ohne Akku gelten die Werte nicht mehr, es könnte danach ein anderer angesteckt werden.
  if (status[side] && (!status[side].cells.length || status[side].wiring)) resistances[side] = null;
  forgetOldJob(side, before);
  const job = jobs[side];
  // Kurz nach dem Start meldet das Ladegerät noch „bereit“. Erst danach gilt der Vorgang als beendet.
  if (job && status[side]?.state === STATE.IDLE && Date.now() - job.at > 15000) { delete jobs[side]; save('jobs.v1', jobs); }
  // Merkt sich das Ende, damit der Akku auch ohne Verbindung löschbar ist.
  else if (job && !job.over && [STATE.DONE, STATE.ERROR].includes(status[side]?.state) && Date.now() - job.at > 15000) { job.over = true; save('jobs.v1', jobs); }
  shareRunInfo(side);
  render();
  return status[side];
}

// Zuletzt gemessener Innenwiderstand je Seite { total, cells } in mOhm, bis der Akku abgesteckt wird.
const resistances = { A: null, B: null };
const MEASURE_MS = 15000;
let measuring = null; // { side, resolve } der laufenden Messung.

/** Prüft an den Spannungen, ob eine Messung zum Akku auf dieser Seite gehört. */
const matchesSide = (cells, side) => cells.length > 0 && cells.length === status[side]?.cells.length
  && cells.every((cell, i) => Math.abs(cell.mv - status[side].cells[i]) <= 100);

/**
 * Lässt das Ladegerät den Innenwiderstand messen. Gibt die Zellen zurück oder wirft einen verständlichen Fehler.
 * Die Antwort kommt erst nach etwa 6 Sekunden. Solange laufen die anderen Abfragen weiter, und es wird nur einmal
 * gefragt, weil jede neue Abfrage die Messung vermutlich von vorn beginnt.
 */
async function measureSide(side) {
  if (measuring) throw new Error(t('Es läuft schon eine Messung.'));
  if (status[side]?.state === STATE.WORKING) throw new Error(t('Während eines Vorgangs liefert das Ladegerät keine Messung. Miss bitte davor oder danach.'));
  try {
    const answer = await new Promise((resolve, reject) => {
      measuring = { side, resolve };
      setTimeout(() => resolve(null), MEASURE_MS);
      render();
      sendOnly(measureFrame(side)).catch(reject);
    });
    if (!answer) throw new Error(t('Das Ladegerät hat keine Messung geliefert.'));
    const cells = parseMeasurement(answer);
    if (!matchesSide(cells, side)) throw new Error(t('Die Messung passt nicht zur Zellenzahl. Bitte den Balancer-Stecker prüfen.'));
    resistances[side] = { total: totalResistance(answer), cells: cells.map(cell => cell.mohm) };
    return cells;
  } finally {
    measuring = null;
    render();
  }
}


// Je Seite { mode, type, cells, next } des laufenden Vorgangs, auch wenn er am Ladegerät gestartet wurde.
const programs = { A: null, B: null };

/** Liest einmal je Vorgang, welche Funktion läuft. */
async function readProgram(side) {
  if (status[side]?.state !== STATE.WORKING) { if (status[side]) programs[side] = null; return; }
  // Mit falschem Gerätecode würde das Ladegerät bei jeder Abfrage sein Passwort einblenden.
  if (busy || !codeKnown || programs[side]?.type || Date.now() < (programs[side]?.next || 0)) return;
  const answer = await request(programFrame(side, chargerCode()));
  programs[side] = { ...(answer ? parseProgram(answer) : {}), next: Date.now() + 30000 };
  // Läuft etwas anderes, als die App gestartet hat, gehört der gemerkte Akku nicht dazu.
  const { mode, type } = programs[side];
  if (answer && jobs[side] && (jobs[side].mode !== mode || jobs[side].type && jobs[side].type !== type)) { delete jobs[side]; save('jobs.v1', jobs); }
  render();
}

// Akkutyp ohne Zellmessung, auf dem eine Seite am Ladegerät steht, zum Beispiel NiMH: { type, next }. Bei Lithium ist type
// leer, ohne Antwort undefined.
const setTo = { A: null, B: null };

/** Liest, ob die Seite auf einem Typ ohne Zellmessung steht. Er lässt sich auch am Ladegerät ändern, deshalb immer wieder. */
async function readSetType(side, now = false) {
  const s = status[side];
  if (!s || s.state === STATE.WORKING || !sentCells[side].length && !onlyMain(s)) { setTo[side] = null; return; }
  if (!codeKnown || !now && (busy || measuring || Date.now() < (setTo[side]?.next || 0))) return;
  const before = setTo[side]?.type;
  const answer = await request(programFrame(side, chargerCode()), true);
  const type = answer ? typeWithoutCells(answer) : undefined;
  setTo[side] = { type, next: Date.now() + 15000 };
  if (type === before) return;
  if (answer) log(t('empfangen {0}', loggedAnswer(answer)));
  if (type && sentCells[side].length) log(t('Seite {0} steht auf {1}, diese Zellen gehören nicht dazu: {2} mV', side, type, sentCells[side].join(', ')));
  await readStatus(side);
}

const lostContact = { A: 0, B: 0 }; // Abfragen in Folge, bei denen die Zellen während eines Vorgangs fehlen.

/** Stoppt einen Vorgang dieser App, wenn der Balancer-Stecker den Kontakt verliert. Beim Start waren alle Zellen da. */
async function checkContact(side) {
  const s = status[side];
  if (!s || busy || stopping.has(side)) return;
  const lost = s.state === STATE.WORKING && jobs[side] && hasBalancer(jobs[side].type || 'LiPo') && (s.wiring || !s.cells.length);
  lostContact[side] = lost ? lostContact[side] + 1 : 0;
  if (lostContact[side] < 3) return;
  lostContact[side] = 0;
  const stopped = await stopSide(side);
  tell([t('Auf Seite {0} hat der Balancer-Stecker während des Vorgangs den Kontakt verloren.', side),
    stopped ? t('Der Vorgang ist gestoppt.') : t('Bitte sofort am Ladegerät stoppen!')].join(' '));
}

/** Meldung ohne Frage. Wartet, bis eine offene Frage beantwortet ist, und hält die Abfragen nicht auf. */
async function tell(text) {
  while ($('ask').open) await wait(500);
  await ask(text, '');
}

// ---------- Einstellungen und Tasten des Ladegeräts ----------

let settings = null; // Eigene Grenzen des Ladegeräts, null solange unbekannt.
let settingsRead = false;
let settingsMissed = 0;

/** Liest die eigenen Grenzen je Verbindung und bei jedem Öffnen der Optionen oder eines Akkus, denn sie lassen sich am Gerät ändern. */
async function readSettings() {
  if (busy || settingsRead) return;
  settingsRead = true;
  const answer = await request(settingsFrame());
  // Geht eine Abfrage verloren, fehlte sonst auch die Warnung vor dem Start.
  if (!answer && ++settingsMissed < 3) { settingsRead = false; return; }
  settingsMissed = 0;
  settings = answer && parseSettings(answer);
  renderSettings();
}

let keysFailed = 0; // Wie oft hintereinander keine Antwort kam.
let keysAnswer = ''; // Letzte Antwort im Protokoll, gleiche würden es füllen.

function logKeys(frame) {
  if (hex(frame) === keysAnswer) return;
  keysAnswer = hex(frame);
  log(t('empfangen {0}', loggedAnswer(frame)));
}

async function freeKeys() {
  if (!options.freeKeys || busy || measuring || stopping.size) return;
  if (keysFailed >= 3) {
    // Ohne Antwort zu warten hielte die Abfragen auf. Der Befehl kann trotzdem wirken.
    await link.send(freeKeysFrame());
    await wait(100);
    return;
  }
  keysFailed = await request(freeKeysFrame()) ? 0 : keysFailed + 1;
  if (keysFailed === 3) { log(t('Das Ladegerät bestätigt die Freigabe nicht. Probier trotzdem, ob die Tasten gehen.')); renderSettings(); }
}

function renderSettings() {
  const value = (number, unit) => !connected ? '–' : !settings ? t('unbekannt') : number ? `${number} ${unit}` : t('aus');
  $('safetyTimer').textContent = value(settings?.minutes, 'min');
  $('maxCapacity').textContent = value(settings?.mah, 'mAh');
  $('keysText').textContent = options.freeKeys && keysFailed >= 3 ? t('Das Ladegerät bestätigt die Freigabe nicht. Probier trotzdem, ob die Tasten gehen.')
    : t('Normalerweise sperrt das Ladegerät seine Tasten, solange die App verbunden ist. Mit der Freigabe wechselt sein Bluetooth-Symbol ständig zwischen Rot und Blau, das ist normal.');
}

let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  try {
    checkCode().catch(error => log(t('Gerätecode: {0}', error.message)));
    while (connected) {
      try {
        await readStatus('A');
        await readStatus('B');
        await checkContact('A');
        await checkContact('B');
        await readProgram('A');
        await readProgram('B');
        await readSetType('A');
        await readSetType('B');
        $('silent').hidden = !connected || Boolean(status.A || status.B);
        if (codeKnown) await readSettings();
        await freeKeys();
      } catch (error) {
        // Weiter abfragen, sonst bliebe eine veraltete Anzeige stehen.
        log(t('Abfrage: {0}', error.message));
      }
      // Jede Abfrage sperrt die Tasten kurz. Seltener fragen lässt mehr Zeit zum Drücken.
      await wait(options.freeKeys ? RELAXED_POLL_MS : POLL_MS);
    }
  } finally {
    polling = false;
  }
}

// ---------- Starten und Stoppen ----------

// Solange ein Stopp noch nachprüft, darf auf der Seite nichts Neues starten: Er würde es sonst mit stoppen.
const stopping = new Set();

async function stopSide(side) {
  stopping.add(side);
  try {
    return await sendStop(side);
  } finally {
    stopping.delete(side);
    render();
  }
}

async function sendStop(side) {
  // Es zählt der gelesene Zustand, nicht die Bestätigung.
  for (let attempt = 0; attempt < 3; attempt++) {
    await request(stopFrame(side));
    for (let check = 0; check < 5; check++) {
      await wait(400);
      const now = await readStatus(side);
      if (now && now.state !== STATE.WORKING) {
        delete jobs[side];
        save('jobs.v1', jobs);
        return true;
      }
    }
  }
  return false;
}

/**
 * Stellt eine Seite von NiMH, NiCd oder Pb auf den Lithium-Akku um, damit das Ladegerät die Zellen misst. Dafür gibt es
 * keinen eigenen Befehl: Die App startet Balance-Laden mit 0,1 A und stoppt sofort wieder, die Einstellung bleibt.
 * Gibt einen Text zurück, wenn etwas nicht geklappt hat. Alle Prüfungen vor dem richtigen Start kommen danach wie sonst.
 */
async function switchSide(side, battery) {
  if (stopping.has(side)) return t('Der Stopp auf dieser Seite läuft noch. Bitte gleich noch einmal versuchen.');
  if (measuring) return t('Es läuft schon eine Messung.');
  const before = await readStatus(side);
  if (!needsSwitch(battery, before, setTo[side]?.type)) return t('Bitte noch einmal versuchen.');
  const blockers = switchBlockers(battery, before);
  if (blockers.length) return blockers.join(' ');
  const helper = switchBattery(battery);
  let settings = null;
  let failed = '';
  try {
    await request(startFrame(side, helper, 'balance'));
    settings = await request(programFrame(side, chargerCode()));
  } catch (error) {
    failed = error.message;
  }
  // Der Start kann verzögert anlaufen. Deshalb gilt der Stopp erst, wenn die Seite eine Weile ruhig bleibt.
  let calm = 0;
  for (let i = 0; i < 12 && calm < 4; i++) {
    if (!calm && !await stopSide(side)) return t('Stopp nicht bestätigt. Bitte am Ladegerät stoppen!');
    await wait(600);
    const now = await readStatus(side);
    if (now?.state === STATE.ERROR) failed ||= t('Das Ladegerät meldet: {0}.', now.error);
    calm = now && canStart(now) ? calm + 1 : 0;
  }
  if (calm < 4) return `${failed} ${t('Bitte am Ladegerät nachsehen, ob etwas läuft.')}`.trim();
  await readSetType(side, true);
  await readStatus(side);
  if (status[side]?.cells.length) return '';
  if (failed) return failed;
  if (!settings || !programMatches(settings, helper, 'balance')) return t('Das Ladegerät hat die Umstellung nicht übernommen. Trenne in der App die Verbindung, dann lässt sich das Ladegerät wieder direkt bedienen, und stell die Seite dort auf {0}.', battery.type);
  return t('Die Seite steht jetzt auf {0}, aber es kommen keine Zellspannungen. Bitte den Balancer-Stecker prüfen.', battery.type);
}

async function switchPicked() {
  const { side } = picked;
  const battery = current;
  const text = [t('Seite {0} auf {1} umstellen?', side, battery.type),
    t('Die Seite steht am Ladegerät noch auf {0}. Damit misst es keine einzelnen Zellen.', setTo[side].type),
    t('Zum Umstellen startet die App kurz Balance-Laden mit {0} A für {1} mit {2} Zellen und stoppt sofort wieder. Danach prüft sie die Zellen, und du startest wie gewohnt.', decimal(SWITCH_AMPS, 1), battery.type, battery.cells),
    t('Prüfe vorher: Ist es wirklich dieser Akku, und steckt der Balancer-Stecker richtig?')];
  if (!await ask(text.join('\n\n'), t('Umstellen'))) return;
  busy = true;
  render();
  log(t('Seite {0} auf {1} umstellen?', side, battery.type));
  let problem = '';
  try { problem = await switchSide(side, battery); } catch (error) { problem = `${error.message} ${t('Bitte am Ladegerät nachsehen, ob etwas läuft.')}`; }
  busy = false;
  log(problem || t('Umgestellt, das Ladegerät misst die Zellen.'));
  render();
  if (problem) await ask(problem, '');
}

/** Startet und liest danach zurück, was das Ladegerät wirklich eingestellt hat. Passt es nicht, wird gestoppt. */
async function startSide(side, battery, mode, own = 0) {
  if (stopping.has(side)) return t('Der Stopp auf dieser Seite läuft noch. Bitte gleich noch einmal versuchen.');
  if (measuring) return t('Es läuft schon eine Messung.');
  let before = await readStatus(side);
  let blockers = startBlockers(battery, before, mode);
  if (blockers.length) return blockers.join(' ');
  if (hasBalancer(battery.type)) {
    // Alle Prüfungen stützen sich auf die Zellen. Deshalb direkt vor dem Start sicherstellen, dass es die eigenen sind.
    await readSetType(side, true);
    const type = setTo[side]?.type;
    if (type === undefined) return t('Das Ladegerät hat nicht gemeldet, auf welchen Akkutyp die Seite eingestellt ist. Bitte noch einmal versuchen.');
    if (type) return t('Die Seite steht am Ladegerät noch auf {0}. Damit misst es keine einzelnen Zellen.', type);
    await readStatus(otherSide(side));
    before = await readStatus(side);
    blockers = startBlockers(battery, before, mode);
    if (sameCells(0)) blockers.push(t('Das Ladegerät meldet für beide Seiten genau dieselben Zellen. Prüfe die Balancer-Stecker und versuch es noch einmal.'));
    if (blockers.length) return blockers.join(' ');
  }
  jobs[side] = { id: battery.id, name: battery.name, mode, type: battery.type, plan: before.cells.length ? runPlan(battery, mode, before.cells) : null, limit: own || chargeLimit(battery, mode), own: own > 0, guard: voltageGuard(battery, mode), at: Date.now() };
  save('jobs.v1', jobs);
  let problem = '';
  try {
    const accepted = await request(startFrame(side, battery, mode));
    await wait(500);
    const settings = await request(programFrame(side, chargerCode()));
    if (settings && programMatches(settings, battery, mode)) {
      for (let i = 0; i < 8; i++) {
        const now = await readStatus(side);
        if (now?.state === STATE.WORKING || now?.state === STATE.DONE) return '';
        if (now?.state === STATE.ERROR) { problem = t('Das Ladegerät meldet: {0}.', now.error); break; }
        await wait(700);
      }
      problem ||= t('Das Ladegerät hat nicht gestartet.');
    } else {
      log(t('Rückmeldung: {0}', settings ? hex(settings) : t('fehlt')));
      if (!accepted) log(t('Start nicht bestätigt'));
      problem = settings ? t('Das Ladegerät hat andere Werte übernommen als gewollt.') : t('Das Ladegerät hat die Werte nicht bestätigt.');
    }
    const stopped = await stopSide(side);
    delete jobs[side];
    save('jobs.v1', jobs);
    return `${problem} ${stopped ? t('Der Vorgang ist gestoppt.') : t('Bitte sofort am Ladegerät stoppen!')}`;
  } catch (error) {
    return `${error.message} ${t('Bitte am Ladegerät nachsehen, ob etwas läuft.')}`;
  }
}

function ask(text, yes, no = t('Abbrechen')) {
  // Warnungen fallen sonst zwischen den übrigen Absätzen nicht auf.
  const alarm = t('Achtung: {0}', '');
  $('askText').replaceChildren(...text.split(/(?<=\n\n)/).map(part => element('span', part, part.startsWith(alarm) ? 'alarm' : '')));
  $('askYes').textContent = yes;
  $('askYes').hidden = !yes;
  $('askNo').textContent = yes ? no : 'OK';
  $('ask').returnValue = '';
  $('ask').showModal();
  return new Promise(resolve => { $('ask').onclose = () => resolve($('ask').returnValue === 'yes'); });
}

/** Gibt die Eingabe zurück oder null, wenn abgebrochen wurde. */
async function askCode(text) {
  $('askInput').value = '';
  $('askInput').hidden = false;
  const ok = await ask(text, t('Speichern'));
  $('askInput').hidden = true;
  return ok ? $('askInput').value.trim() : null;
}
$('askInput').onkeydown = event => { if (event.key === 'Enter') $('ask').close('yes'); };
$('askYes').onclick = () => $('ask').close('yes');
$('askNo').onclick = () => $('ask').close('');

function summary(battery, mode, own = 0) {
  const chemistry = CHEMISTRIES[battery.type];
  const pack = `${battery.type} ${battery.cells}S`;
  const charge = decimal(chargeCurrent(battery, mode), 1);
  const discharge = decimal(battery.dischargeA, 1);
  if (mode === 'discharge') return t('{0}, entlädt mit {1} A bis {2} je Zelle', pack, discharge, volts(battery.cutoffMv ?? chemistry.cutoff));
  if (chemistry.peak) return t('{0}, {1} A bis zum Delta-Peak von {2} mV, die App stoppt spätestens bei {3} mAh', pack, charge, chemistry.peak, own || chargeLimit(battery, mode));
  if (mode === 'storage') return t('{0}, lädt mit {1} A oder entlädt mit {2} A, Ziel {3} je Zelle', pack, charge, discharge, volts(chemistry.storage));
  return t('{0}, {1} A, Ziel {2} je Zelle', pack, charge, volts(battery.chargeMv ?? chemistry.charge));
}

async function startPicked() {
  const { battery, changes, problems, own } = oneRun();
  if (problems.length) return;
  const { side, mode } = picked;
  const cells = status[side]?.cells || [];
  const spread = cells.length ? Math.max(...cells) - Math.min(...cells) : 0;
  const tooStrong = currentWarning(battery, mode);
  const chemistry = CHEMISTRIES[battery.type];
  if (!hasBalancer(battery.type)) {
    const nominal = decimal(chemistry.nominal * battery.cells, 1);
    const sure = `${t('Ohne Balancer-Stecker kann die App Akkutyp und Zellenzahl nicht prüfen. Eine falsche Angabe kann den Akku zerstören oder in Brand setzen.')}\n\n${t('Steht auf deinem Akku wirklich {0} mit {1} V, also {2} Zellen?', battery.type, nominal, battery.cells)}`;
    if (!await ask(sure, t('Ja, das stimmt'))) return;
  }
  const doubt = typeDoubt(battery, cells, mode);
  if (doubt) {
    const sure = [t('Stimmt der Akkutyp?'), doubt, t('Sieh auf dem Aufdruck nach. Die App kann nicht jede Verwechslung erkennen.')];
    if (!await ask(sure.join('\n\n'), t('Ja, es ist {0}', battery.type))) return;
  }
  const question = mode === 'charge' && !hasBalancer(battery.type) ? '{0} auf Seite {1} laden?' : MODES[mode].question;
  const parts = [t(question, battery.name, side), summary(battery, mode, own)];
  if (changes.length) parts.push(t('Nur für diesen Vorgang: {0}.', changes.join(', ')));
  if (mode === 'discharge' && !battery.cutoffMv) parts.push(t('Danach ist der Akku leer. Bitte bald wieder laden oder auf Lagerspannung bringen.'));
  const warnings = [];
  if (tooStrong) warnings.push(t('Achtung: {0}', tooStrong));
  if (spread > 200) warnings.push(t('Achtung: Die Zellen liegen {0} mV auseinander.', spread));
  const slow = timerWarning(battery, mode, cells, settings?.minutes, own);
  if (slow) warnings.push(t('Achtung: {0}', slow));
  // NiMH ist am echten Ladegerät geprüft.
  if (battery.type === 'NiMH') warnings.push(t('Vergleiche gleich nach dem Start Typ, Zellenzahl und Strom mit dem Display.'));
  else if (!hasBalancer(battery.type)) warnings.push(t('Achtung: {0} ist noch nie am echten Ladegerät getestet. Vergleiche gleich nach dem Start Typ, Zellenzahl und Strom mit dem Display.', battery.type));
  const limit = chargeLimit(battery, mode);
  if (own && !limit) warnings.push(t('Der Stopp bei {0} mAh klappt nur, solange die App mit dem Ladegerät verbunden ist.', own));
  if (limit) warnings.push(t('Der Stopp bei {0} mAh oder bei zu hoher Spannung klappt nur, solange die App mit dem Ladegerät verbunden ist.', own || limit));
  parts.push(...warnings);
  parts.push(t('Bitte bleib in der Nähe.'));
  const ok = await ask(parts.join('\n\n'), t('Jetzt starten'));
  if (!ok) return;
  log(t('Start {0}', startValues(side, battery, mode)));
  if (changes.length) log(t('Nur für diesen Vorgang: {0}.', changes.join(', ')));
  for (const warning of doubt ? [doubt, ...warnings] : warnings) log(t('Trotz Warnung gestartet. {0}', warning));
  busy = true;
  render();
  const problem = await startSide(side, battery, mode, own);
  busy = false;
  log(problem || t('Gestartet und geprüft'));
  if (problem) { render(); await ask(problem, ''); } else { liveSide = side; show('home'); }
}

// ---------- Anzeige ----------

const VIEWS = ['home', 'list', 'use', 'form', 'options', 'guide', 'qr', 'labelPick', 'sticker', 'camera'];
let view = 'home';
function show(name) {
  if (view === 'camera' && name !== 'camera') stopCamera();
  view = name;
  if (name !== 'list') hideUndo();
  // Der Safety Timer lässt sich am Ladegerät ändern, vor einem Start deshalb mit der nächsten Abfrage neu lesen.
  if (name === 'use') settingsRead = false;
  for (const id of VIEWS) $(id).hidden = id !== name;
  const tab = ['use', 'form', 'qr', 'labelPick', 'sticker'].includes(name) ? 'list' : name === 'guide' ? 'options' : name;
  for (const button of $('nav').children) button.setAttribute('aria-current', button.dataset.view === tab ? 'page' : 'false');
  scrollTo(0, 0);
  render();
}

/** Zurück-Taste. Gibt false zurück, wenn die App geschlossen werden darf. */
function appBack() {
  if ($('ask').open) { $('ask').close(''); return true; }
  if (view === 'home') return false;
  if (view === 'guide') show('options');
  else if (view === 'qr' || view === 'form') show(current ? 'use' : 'list');
  else show(['use', 'labelPick', 'sticker'].includes(view) ? 'list' : 'home');
  return true;
}

function facts(b) { return `${b.type} ${b.cells}S, ${b.capacity} mAh, ${decimal(b.chargeA, 1)} A`; }

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function stopPressed(side, button) {
  button.disabled = true;
  let stopped = false;
  try { stopped = await stopSide(side); } catch (error) { log(error.message); }
  button.disabled = false;
  if (!stopped) await ask(t('Stopp nicht bestätigt. Bitte am Ladegerät stoppen!'), '');
}

const sideTabs = {};
for (const side of ['A', 'B']) {
  const tab = element('button', '', 'side ' + side.toLowerCase());
  const parts = { tab, state: element('strong', ''), info: element('span', '') };
  tab.append(parts.state, parts.info);
  tab.onclick = () => { liveSide = side; picking = null; render(); };
  $('sides').append(tab);
  sideTabs[side] = parts;
}

function activity(side, s) {
  const mode = jobs[side]?.mode || programs[side]?.mode;
  return s.state === STATE.WORKING && mode ? t(MODES[mode].doing) : stateName(s.state);
}

function renderSide(side) {
  const parts = sideTabs[side];
  const s = status[side];
  parts.tab.setAttribute('aria-pressed', side === liveSide);
  parts.state.textContent = t('Seite {0}', side);
  if (!s) parts.info.textContent = t('keine Daten');
  else if (s.error) parts.info.textContent = s.error;
  else if (s.state === STATE.WORKING || s.state === STATE.DONE) parts.info.textContent = activity(side, s);
  else if (s.wiring) parts.info.textContent = t('Stecker prüfen');
  else parts.info.textContent = s.cells.length ? t('{0}S bereit', s.cells.length) : onlyMain(s) ? setTo[side]?.type ? t('steht auf {0}', setTo[side].type) : t('ohne Balancer') : t('kein Akku');
}

function renderBatteries() {
  $('batteries').replaceChildren(...batteries.map(batteryTile));
  $('listHint').hidden = !batteries.length;
  if (!batteries.length) $('batteries').append(element('p', t('Noch kein Akku angelegt.')));
  $('print').disabled = $('exportFile').disabled = !batteries.length;
}

function choice(container, options, key) {
  container.replaceChildren(...options.map(([value, title, note]) => {
    const button = element('button', title);
    button.dataset.value = value;
    button.append(element('span', note));
    button.onclick = () => { picked[key] = value; if (key === 'mode') buildRunFields(); render(); };
    return button;
  }));
}

function buildChoices() {
  choice($('sideChoice'), ['A', 'B'].map(side => [side, t('Seite {0}', side), '']), 'side');
  const notes = { balance: t('empfohlen'), charge: t('ohne Balance'), storage: t('auf Lagerspannung'), discharge: t('bis leer') };
  choice($('modeChoice'), Object.entries(MODES).map(([key, mode]) => [key, t(mode.name), notes[key]]), 'mode');
}

/** Funktionen für diesen Akkutyp. Sind alle davon in den Optionen ausgeblendet, zählen sie trotzdem, sonst ginge nichts. */
function modesFor(type) {
  const possible = Object.keys(MODES).filter(mode => supports(type, mode));
  const visible = possible.filter(shown);
  return visible.length ? visible : possible;
}

let runInputs = {}; // Eingaben nur für den nächsten Vorgang, je Feld als Text.
const limitOffered = () => canNotify && options.ownLimit;
function oneRun() {
  const run = { ...forOneRun(current, picked.mode, runInputs), own: 0 };
  if (!limitOffered()) return run;
  const { mah, problem } = ownLimit(current, runInputs.limitMah);
  if (problem) run.problems.push(problem);
  if (mah) run.changes.push(t('Stopp bei {0} mAh', mah));
  return { ...run, own: mah };
}

const HOLD_MS = 450;
const REPEAT_MS = 90;

/** Minus oder Plus. Beim Festhalten läuft der Wert weiter, bis der Finger loslässt oder die Seite wechselt. */
function stepButton(sign, name, step) {
  const button = element('button', sign);
  button.type = 'button';
  button.setAttribute('aria-label', name);
  let timer = 0;
  let held = false;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const repeat = () => {
    if (!button.offsetParent || document.hidden) { stop(); return; }
    held = true;
    step();
    timer = setTimeout(repeat, REPEAT_MS);
  };
  button.onpointerdown = event => { if (event.button) return; stop(); held = false; timer = setTimeout(repeat, HOLD_MS); };
  button.onpointerup = button.onpointerleave = button.onpointercancel = stop;
  button.oncontextmenu = event => event.preventDefault();
  // Nach dem Festhalten folgt noch ein Klick, der nicht mehr zählen darf.
  button.onclick = () => { if (!held) step(); held = false; };
  return button;
}

/** Baut die Felder neu. Nur bei anderem Akku oder anderer Funktion, sonst ginge beim Tippen der Cursor verloren. */
function buildRunFields() {
  $('runFields').replaceChildren(...runFields(current.type, picked.mode).map(field => {
    const [factor, digits, unit] = isVoltage(field) ? [1000, 2, 'V'] : [1, 1, 'A'];
    const name = t(RUN_LABELS[field]);
    const [min, max] = limits(current.type, field).map(value => value / factor);
    const usual = runDefault(current, field) / factor;
    const input = document.createElement('input');
    input.inputMode = 'decimal';
    input.dataset.field = field;
    input.setAttribute('aria-label', `${name} (${unit})`);
    input.value = runInputs[field] ?? decimal(usual, digits);
    input.oninput = () => { runInputs[field] = input.value; render(); };
    const step = direction => {
      const typedValue = Number(input.value.trim().replace(',', '.') || NaN);
      const from = Number.isFinite(typedValue) ? typedValue : usual;
      input.value = runInputs[field] = decimal(Math.min(max, Math.max(min, from + direction * 10 ** -digits)), digits);
      render();
    };
    const line = element('div', '', 'runField');
    const title = element('div', name);
    title.append(element('span', t('{0} bis {1}', decimal(min, digits), `${decimal(max, digits)} ${unit}`)));
    line.append(title, stepButton('−', t('{0} verringern', name), () => step(-1)), input, element('span', unit), stepButton('+', t('{0} erhöhen', name), () => step(1)));
    return line;
  }));
  if (picked.mode && limitOffered()) $('runFields').append(limitField());
}

/** Feld für die eigene Stoppgrenze. Es beginnt leer, die erste Taste schlägt die Kapazität vor. */
function limitField() {
  const name = t('Stopp bei');
  const { max } = ownLimit(current, '');
  const input = document.createElement('input');
  input.inputMode = 'numeric';
  input.dataset.field = 'limitMah';
  input.placeholder = t('aus');
  input.setAttribute('aria-label', `${name} (mAh)`);
  input.value = runInputs.limitMah ?? '';
  input.oninput = () => { runInputs.limitMah = input.value; render(); };
  const step = direction => {
    const from = /^\d+$/.test(input.value.trim()) ? Number(input.value) : null;
    const next = from === null ? current.capacity : from + direction * (current.capacity < 1000 ? 10 : 100);
    input.value = runInputs.limitMah = String(Math.min(max, Math.max(OWN_LIMIT_MIN, next)));
    render();
  };
  const line = element('div', '', 'runField');
  const title = element('div', name);
  title.append(element('span', t('höchstens {0} mAh, leer: aus', max)));
  line.append(title, stepButton('−', t('{0} verringern', name), () => step(-1)), input, element('span', 'mAh'), stepButton('+', t('{0} erhöhen', name), () => step(1)));
  line.classList.add('wide');
  return line;
}
$('runReset').onclick = () => { runInputs = {}; buildRunFields(); render(); };

/** Zellen, Spannung und geschätzter Ladestand einer Seite für den gewählten Akku. */
function sideFacts(s) {
  const level = shown('level') && s.cells.length === current.cells ? chargeLevel(current.type, s) : null;
  return [...(s.cells.length ? [`${s.cells.length}S`] : []), `${decimal(s.volts, 2)} V`, ...(level === null ? [] : [`≈ ${level} %`])].join(', ');
}

function renderUse() {
  if (!current) return;
  const run = oneRun();
  $('run').hidden = !picked.mode;
  $('run').classList.toggle('changed', run.changes.length > 0);
  $('runReset').hidden = !run.changes.length && !run.problems.length;
  $('useName').textContent = current.name;
  $('useFacts').textContent = facts(current);
  for (const button of $('sideChoice').children) {
    const s = status[button.dataset.value];
    button.setAttribute('aria-pressed', button.dataset.value === picked.side);
    button.lastChild.textContent = !s ? t('keine Daten') : s.state === STATE.WORKING ? t('läuft') : s.wiring ? t('Stecker prüfen') : s.cells.length || onlyMain(s) ? sideFacts(s) : t('leer');
  }
  for (const button of $('modeChoice').children) {
    button.hidden = !modesFor(current.type).includes(button.dataset.value);
    if (button.dataset.value === 'charge') button.lastChild.textContent = hasBalancer(current.type) ? t('ohne Balance') : t('bis voll');
    button.setAttribute('aria-pressed', button.dataset.value === picked.mode);
  }
  $('measure').hidden = $('measured').hidden = !shown('measure') || !hasBalancer(current.type);
  let hint = '';
  let blocked = true;
  let switching = false;
  if (busy) hint = t('Startet und prüft …');
  else if (!connected) hint = t('Zuerst auf der Startseite mit dem Ladegerät verbinden.');
  else if (measuring) hint = t('Misst, das dauert einige Sekunden …');
  else if (!picked.side) hint = t('Seite wählen.');
  else if (stopping.has(picked.side)) hint = t('Stopp wird noch geprüft …');
  else {
    const blockers = [...run.problems, ...startBlockers(run.battery, status[picked.side], picked.mode)];
    blocked = blockers.length > 0 || !picked.mode;
    switching = needsSwitch(current, status[picked.side], setTo[picked.side]?.type);
    hint = blockers.join(' ') || (picked.mode ? summary(run.battery, picked.mode, run.own) : t('Laden oder Lagern wählen.'));
  }
  if (switching) {
    const wrong = switchBlockers(current, status[picked.side]);
    hint = [t('Die Seite steht am Ladegerät noch auf {0}. Damit misst es keine einzelnen Zellen.', setTo[picked.side].type), ...wrong].join(' ');
    blocked = wrong.length > 0;
  }
  $('useHint').textContent = hint;
  $('start').disabled = blocked;
  $('start').onclick = switching ? switchPicked : startPicked;
  $('start').textContent = switching ? t('Seite {0} auf {1} umstellen', picked.side, current.type) : !picked.mode || !picked.side ? t('Starten') : t('{0} auf Seite {1}', t(MODES[picked.mode].name), picked.side);
  $('measure').disabled = busy || Boolean(measuring) || status[picked.side]?.cells.length !== current.cells;
}

function render() {
  $('connect').textContent = connected ? t('Trennen') : t('Verbinden');
  renderSide('A');
  renderSide('B');
  $('print').hidden = !shown('labels');
  $('protocol').hidden = !shown('protocol');
  if (view === 'use') renderUse();
  if (view === 'home') renderLive();
}

function openBattery(battery) {
  current = battery;
  renderMeasurements();
  // Ist nur an einer Seite ein passender Akku, wird sie vorgeschlagen.
  const fitting = ['A', 'B'].filter(side => !startBlockers(battery, status[side]).length);
  const modes = modesFor(battery.type);
  picked = { side: fitting.length === 1 ? fitting[0] : '', mode: modes.length === 1 ? modes[0] : '' };
  runInputs = {};
  buildRunFields();
  show('use');
}

// ---------- Live-Daten ----------

let liveSide = 'A';
const SAMPLE_S = 10;
const traces = { A: [], B: [], ...load('verlauf.v1', {}) }; // Je Seite [Sekunden, Volt, Ampere, mAh] des letzten Vorgangs.
for (const side of ['A', 'B']) traces[side] = traces[side].filter(point => point.length === 4);

function duration(seconds) {
  const two = value => String(value).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

/** Merkt sich alle 10 Sekunden einen Punkt. Läuft die Zeit rückwärts, hat ein neuer Vorgang begonnen. */
/** Holt die Messpunkte, die Android aufgezeichnet hat, während diese Seite im Hintergrund war. */
function catchUp(side) {
  const points = JSON.parse(window.Ladegeraet?.history?.(side) || '[]').map(([seconds, mv, ma, mah]) => [seconds, mv / 1000, ma / 1000, mah]);
  if (!points.length) return;
  // Android zeichnet erst auf, seit die App läuft. Davor zählt der gespeicherte Verlauf.
  traces[side] = [...traces[side].filter(point => point[0] < points[0][0]), ...points];
  save('verlauf.v1', traces);
}

const wasRunning = { A: false, B: false };
/** Wie oft hintereinander nichts lief. Ein einzelnes Mal kann ein Übergang sein. */
const idleReads = { A: 0, B: 0 };

function remember(side, s) {
  if (!s) return;
  if (s.state !== STATE.WORKING) {
    // Das Ende kann im Hintergrund gewesen sein.
    if (wasRunning[side]) catchUp(side);
    wasRunning[side] = false;
    idleReads[side]++;
    return;
  }
  // Auch ein sehr kurzer Vorgang davor, etwa beim Umstellen, gehört nicht in den neuen Verlauf.
  if (idleReads[side] >= 2) traces[side] = [];
  idleReads[side] = 0;
  const before = traces[side].at(-1);
  if (!wasRunning[side] || before && s.seconds - before[0] > 2 * SAMPLE_S) catchUp(side);
  wasRunning[side] = true;
  const last = traces[side].at(-1);
  if (last && s.seconds < last[0]) traces[side] = [];
  else if (last && s.seconds - last[0] < SAMPLE_S) return;
  traces[side].push([s.seconds, s.volts, s.amps, s.capacity]);
  // Bei sehr langen Vorgängen jeden zweiten alten Punkt weglassen.
  if (traces[side].length > 1500) traces[side] = traces[side].filter((_, i) => i % 2 === 0);
  save('verlauf.v1', traces);
}

/** Geschätzte Restzeit in Sekunden. Nur für Vorgänge aus der App, sonst fehlen Kapazität und Ladestand vor dem Start. */
const timeLeft = side => jobs[side] && status[side]?.state === STATE.WORKING
  ? secondsToLimit(secondsLeft(jobs[side].plan, jobs[side].mode, status[side], traces[side]), jobs[side].own ? jobs[side].limit : 0, status[side]) : null;

const energy = (side, s) => wattHours([...traces[side].filter(point => point[0] < s.seconds), [s.seconds, s.volts, s.amps, s.capacity]]);

function renderLive() {
  const s = status[liveSide];
  const job = jobs[liveSide];
  const working = s?.state === STATE.WORKING;
  const active = working || s?.state === STATE.DONE;
  $('live').className = 'live ' + liveSide.toLowerCase();
  $('liveStop').hidden = !working;
  $('pick').hidden = working;
  $('liveMeasure').hidden = !shown('resistance') || !s?.cells.length || working || Boolean(s.wiring);
  $('liveMeasure').disabled = busy || Boolean(measuring);
  $('liveMeasure').textContent = measuring?.side === liveSide ? t('Misst, das dauert einige Sekunden …') : t('Widerstand messen');
  $('wiring').textContent = s?.wiring || '';
  $('noBalancer').hidden = !s || !onlyMain(s) || active;
  $('noBalancer').textContent = setTo[liveSide]?.type
    ? t('Die Seite steht am Ladegerät auf {0}. Damit misst es keine einzelnen Zellen. Ist es ein Lithium-Akku, wähle ihn aus, dann kannst du die Seite umstellen.', setTo[liveSide].type)
    : t('Kein Balancer-Stecker erkannt. Bei NiMH, NiCd und Pb ist das richtig. Bei LiPo, LiHV, Li-Ion und LiFe bitte einstecken.');
  $('liveCells').hidden = !shown('cells') || !s?.cells.length || Boolean(s.wiring);
  $('liveChart').hidden = !shown('chart') || !active || traces[liveSide].length < 2;
  if (!s) {
    $('liveState').textContent = connected ? t('Warte auf Daten …') : t('Nicht verbunden');
    $('liveVolts').textContent = '–';
    $('liveValues').replaceChildren();
    return;
  }
  const running = working ? programs[liveSide] : null;
  const pack = active && job ? job.name : running?.type ? `${running.type} ${running.cells}S` : '';
  $('liveState').textContent = s.error || [pack, s.wiring && !active ? t('Stecker prüfen') : activity(liveSide, s)].filter(Boolean).join(' · ');
  const attached = s.cells.length || onlyMain(s) || s.wiring || working;
  $('liveVolts').textContent = attached ? decimal(s.volts, 2) : t('kein Akku');
  if (attached) $('liveVolts').append(element('small', 'V'));
  const values = [];
  if (active) {
    values.push([t('Strom'), decimal(s.amps, 2), 'A']);
    if (shown('power')) values.push([t('Leistung'), decimal(s.volts * s.amps, 1), 'W']);
    values.push([t('Laufzeit'), duration(s.seconds), ''], [t('Menge'), s.capacity, 'mAh'], [t('Energie'), decimal(energy(liveSide, s), 1), 'Wh']);
  }
  // Ohne laufenden Vorgang ist der Akkutyp nicht bekannt, dann steht der Ladestand nur beim gewählten Akku.
  const level = shown('level') && active ? chargeLevel(job?.type || running?.type, s) : null;
  if (level !== null) values.push([t('Ladestand'), `≈ ${level}`, '%']);
  const left = shown('left') && working ? timeLeft(liveSide) : null;
  if (left !== null) { const [time, unit] = roughTime(left); values.push([t('Restzeit'), `≈ ${time}`, unit]); }
  if (working && job?.own) values.push([t('Stopp bei'), job.limit, 'mAh']);
  const measured = shown('resistance') && s.cells.length && !s.wiring ? resistances[liveSide] : null;
  if (measured) values.push([t('Widerstand'), measured.total === null ? t('kein Wert') : decimal(measured.total, 1), measured.total === null ? '' : 'mΩ']);
  if (shown('temperature')) {
    if (s.batteryTemp !== null) values.push([t('Akku'), s.batteryTemp, '°C']);
    if (s.chargerTemp !== null) values.push([t('Ladegerät'), s.chargerTemp, '°C']);
  }
  $('liveValues').replaceChildren(...values.map(([name, value, unit]) => {
    const pair = document.createElement('div');
    const number = element('dd', value);
    if (unit) number.append(element('small', unit));
    pair.append(element('dt', name), number);
    return pair;
  }));
  const average = s.cells.reduce((sum, mv) => sum + mv, 0) / s.cells.length;
  $('cellRows').replaceChildren(...s.cells.map((mv, i) => {
    const mohm = measured?.cells[i];
    const line = element('div', '', 'cell');
    if (mohm) line.classList.add('measured');
    // Farbe nach Abstand zum Mittelwert, die Zahl daneben sagt dasselbe ohne Farbe.
    const off = Math.round(mv - average);
    const dot = element('i', '', Math.abs(off) <= 10 ? 'good' : Math.abs(off) <= 50 ? 'fair' : 'poor');
    line.append(dot, element('span', t('Zelle {0}', i + 1)), element('span', `${off > 0 ? '+' : off < 0 ? '−' : '±'}${Math.abs(off)} mV`), ...(mohm ? [element('span', ohms(mohm))] : []), element('b', decimal(mv / 1000, 3) + ' V'));
    return line;
  }));
  if (s.cells.length) $('spread').textContent = t('Größter Unterschied: {0} mV', Math.max(...s.cells) - Math.min(...s.cells));
  $('weak').textContent = measured ? weakText(measured.cells) : '';
  if (!$('liveChart').hidden) renderCharts();
}

let picking = null; // Zeitpunkt, den der Finger im Verlauf gerade zeigt.
function renderCharts() {
  const points = traces[liveSide];
  $('charts').replaceChildren(chart(points, 1, t('Spannung'), 'V'), chart(points, 2, t('Strom'), 'A'));
  if (withoutGaps(points).length > 1) $('charts').append(element('p', t('Wo die Linie unterbrochen ist, fehlen Messwerte.')));
}

function svg(tag, attributes, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text) node.textContent = text;
  return node;
}

function chart(points, column, title, unit) {
  const width = $('charts').clientWidth;
  const box = { left: 44, right: width - 8, top: 8, bottom: 128 };
  const values = points.map(point => point[column]);
  // Der Strom beginnt immer bei 0 A, sonst sieht das langsame Anlaufen wie ein Sprung aus.
  const ticks = axisTicks(unit === 'A' ? 0 : Math.min(...values), Math.max(...values));
  const low = ticks[0];
  const high = ticks.at(-1);
  const digits = ticks[1] - ticks[0] < 0.09 ? 2 : 1;
  const from = points[0][0];
  const to = points.at(-1)[0];
  const x = seconds => box.left + (seconds - from) / (to - from || 1) * (box.right - box.left);
  const y = value => box.bottom - (value - low) / (high - low) * (box.bottom - box.top);
  const picked = picking === null ? points.at(-1)
    : points.reduce((best, point) => Math.abs(point[0] - picking) < Math.abs(best[0] - picking) ? point : best);

  const picture = svg('svg', { viewBox: `0 0 ${width} 150`, role: 'img', 'aria-label': t('{0} im Verlauf', title) });
  for (const value of ticks) {
    picture.append(svg('line', { x1: box.left, x2: box.right, y1: y(value), y2: y(value), stroke: 'var(--line)', 'stroke-width': 1 }));
    picture.append(svg('text', { x: box.left - 6, y: y(value) + 4, 'text-anchor': 'end' }, decimal(value, digits)));
  }
  picture.append(svg('text', { x: box.left, y: 146 }, duration(from)), svg('text', { x: box.right, y: 146, 'text-anchor': 'end' }, duration(to)));
  for (const part of withoutGaps(points)) {
    // Ein einzelner Punkt wird durch die runden Enden sichtbar.
    const line = part.length > 1 ? part : [part[0], part[0]];
    picture.append(svg('polyline', {
      points: line.map(point => `${x(point[0]).toFixed(1)},${y(point[column]).toFixed(1)}`).join(' '),
      fill: 'none', stroke: `var(--line-${liveSide})`, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
    }));
  }
  if (picking !== null) picture.append(svg('line', { x1: x(picked[0]), x2: x(picked[0]), y1: box.top, y2: box.bottom, stroke: 'var(--soft)', 'stroke-width': 1 }));
  picture.append(svg('circle', { cx: x(picked[0]), cy: y(picked[column]), r: 4, fill: `var(--line-${liveSide})`, stroke: 'var(--panel)', 'stroke-width': 2 }));

  const figure = document.createElement('figure');
  const caption = document.createElement('figcaption');
  caption.append(element('b', title), element('span', t('{0} {1} bei {2}', decimal(picked[column], 2), unit, duration(picked[0]))));
  figure.append(caption, picture);
  return figure;
}

function pickTime(event) {
  const picture = event.target.closest('svg');
  if (!picture) return;
  const area = picture.getBoundingClientRect();
  const points = traces[liveSide];
  const share = Math.min(1, Math.max(0, (event.clientX - area.left - 44) / (area.width - 52)));
  picking = points[0][0] + share * (points.at(-1)[0] - points[0][0]);
  renderCharts();
}
$('charts').onpointerdown = pickTime;
$('charts').onpointermove = pickTime;
$('charts').onpointerleave = () => { picking = null; render(); };
$('liveMeasure').onclick = () => measureSide(liveSide).catch(error => ask(error.message, ''));
$('liveStop').onclick = () => stopPressed(liveSide, $('liveStop'));

// ---------- Akku Messung ----------

const measurements = load('messungen.v1', {}); // Je Akku die letzten 20 Messungen, neueste zuerst.

async function measure() {
  const battery = current;
  try {
    const cells = await measureSide(picked.side);
    if (cells.length !== battery.cells) throw new Error(t('Die Messung passt nicht zur Zellenzahl. Bitte den Balancer-Stecker prüfen.'));
    measurements[battery.id] = [{ at: Date.now(), cells }, ...(measurements[battery.id] || [])].slice(0, 20);
    save('messungen.v1', measurements);
    if (current) renderMeasurements();
  } catch (error) {
    await ask(error.message, '');
  }
}

/** Ein Satz je Zelle, die beim Innenwiderstand deutlich schlechter ist als die übrigen. */
const weakText = mohms => weakCells(mohms).map(({ cell, mohm, others }) => t('Zelle {0} hat {1} mΩ, der Rest etwa {2} mΩ. Vielleicht ist sie schwächer oder gealtert, oder ihr Kontakt am Balancer-Stecker ist schlecht. Steck den Akku neu an und miss noch einmal.', cell, decimal(mohm, 1), decimal(others, 1))).join(' ');

const ohms = value => value === null ? t('kein Wert') : decimal(value, 1) + ' mΩ';

function row(tag, values) {
  const line = document.createElement('tr');
  line.append(...values.map(value => element(tag, value)));
  return line;
}

function renderMeasurements() {
  const list = measurements[current.id] || [];
  $('measured').replaceChildren();
  if (!list.length) return;
  const date = at => new Date(at).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
  const latest = document.createElement('table');
  latest.append(row('th', [t('Messung {0}', date(list[0].at)), t('Spannung'), t('Innenwiderstand')]));
  list[0].cells.forEach((cell, i) => latest.append(row('td', [t('Zelle {0}', i + 1), decimal(cell.mv / 1000, 3) + ' V', ohms(cell.mohm)])));
  $('measured').append(latest);
  const weak = weakText(list[0].cells.map(cell => cell.mohm));
  if (weak) $('measured').append(element('p', weak, 'weak'));
  const older = list.slice(1, 6).filter(m => m.cells.some(cell => cell.mohm !== null));
  if (!older.length) return;
  const history = document.createElement('table');
  history.append(row('th', [t('Früher'), t('Innenwiderstand je Zelle')]));
  for (const m of older) history.append(row('td', [date(m.at), m.cells.map(cell => ohms(cell.mohm)).join(', ')]));
  $('measured').append(history);
}

// ---------- Akku anlegen und ändern ----------

const typed = value => language() === 'de' ? String(value).replace('.', ',') : String(value);
const number = id => Number($(id).value.trim().replace(',', '.') || NaN);

let formSticker = ''; // Eben gescannter SkyRC-Aufkleber, der zum neuen Akku gehören soll

function openForm(battery, sticker = '') {
  editing = battery;
  formSticker = sticker;
  const b = battery || { name: '', type: 'LiPo', cells: 3, capacity: '', chargeA: '', dischargeA: 1 };
  $('formTitle').textContent = battery ? t('Akku bearbeiten') : t('Akku anlegen');
  $('fName').value = b.name;
  $('fType').value = b.type;
  fillCells(b.cells);
  $('fCapacity').value = b.capacity;
  $('fCharge').value = typed(b.chargeA);
  $('fDischarge').value = typed(b.dischargeA);
  $('fStorage').value = b.storageA === undefined ? '' : typed(b.storageA);
  $('formError').textContent = '';
  $('remove').hidden = !battery;
  chargeTyped = dischargeTyped = Boolean(battery);
  showRate();
  show('form');
}

/** Zellenzahlen, die es für den Akkutyp gibt. Ohne Balancer-Stecker steht die Nennspannung dabei, denn die steht auf dem Akku. */
function fillCells(wanted) {
  const type = $('fType').value;
  const { nominal } = CHEMISTRIES[type];
  const choices = cellChoices(type);
  $('fCells').replaceChildren(...choices.map(count => {
    const option = element('option', nominal ? t('{0} Zellen ({1} V)', count, decimal(nominal * count, 1)) : String(count));
    option.value = count;
    return option;
  }));
  $('fCells').value = choices.includes(wanted) ? wanted : nominal ? 6 : 3;
  $('storageRow').hidden = !hasBalancer(type);
}

let chargeTyped = false;
let dischargeTyped = false;
function showRate() {
  const rate = number('fCharge') / (number('fCapacity') / 1000);
  const tooHigh = rate > CHEMISTRIES[$('fType').value].maxC * 1.05;
  $('rate').textContent = Number.isFinite(rate) ? t(tooHigh ? 'Das sind {0} C. Das ist mehr, als die Anleitung für diesen Akkutyp nennt.' : 'Das sind {0} C.', decimal(rate, 1)) : t('{0} C ist der übliche Wert.', decimal(CHEMISTRIES[$('fType').value].usualC || 1, 1));
}
$('fCapacity').oninput = () => {
  const amps = number('fCapacity') / 1000;
  const usual = amps * (CHEMISTRIES[$('fType').value].usualC || 1);
  if (!chargeTyped && amps) $('fCharge').value = decimal(Math.min(20, Math.max(0.1, Math.floor(usual * 10 + 1e-6) / 10)), 1);
  if (!dischargeTyped && amps) $('fDischarge').value = decimal(suggestedDischarge(amps * 1000), 1);
  showRate();
};
$('fType').onchange = () => { fillCells(Number($('fCells').value)); $('fCapacity').oninput(); };
$('fDischarge').oninput = () => { dischargeTyped = true; };
$('fCharge').oninput = () => { chargeTyped = true; showRate(); };

const newId = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(36).padStart(2, '0')).join('');

$('batteryForm').onsubmit = event => {
  event.preventDefault();
  const battery = {
    id: editing?.id || newId(),
    name: $('fName').value.trim(), type: $('fType').value, cells: Number($('fCells').value),
    capacity: number('fCapacity'), chargeA: number('fCharge'), dischargeA: number('fDischarge'),
  };
  if (hasBalancer(battery.type) && $('fStorage').value.trim()) battery.storageA = number('fStorage');
  setStickers(battery, editing ? stickersOf(editing) : formSticker ? [formSticker] : []);
  const problems = batteryProblems(battery);
  $('formError').textContent = problems.join(' ');
  if (problems.length) return;
  storeBattery(battery);
  openBattery(battery);
};

function storeBattery(battery) {
  // Ein Aufkleber öffnet nur einen Akku. Der zuletzt gespeicherte bekommt ihn.
  const numbers = stickersOf(battery);
  for (const other of batteries) {
    if (other.id !== battery.id && stickersOf(other).some(number => numbers.includes(number))) setStickers(other, stickersOf(other).filter(number => !numbers.includes(number)));
  }
  const index = batteries.findIndex(b => b.id === battery.id);
  if (index < 0) batteries.push(battery);
  else batteries[index] = battery;
  save('akkus.v1', batteries);
  renderBatteries();
}

$('remove').onclick = async () => {
  if (inUse(editing)) { await ask(t(IN_USE_TEXT, editing.name), ''); return; }
  if (!await ask(t('{0} löschen?', editing.name), t('Löschen'))) return;
  removeBattery(editing);
  show('list');
};

// ---------- Akkuliste: sortieren und löschen ----------

const IN_USE_TEXT = 'Mit {0} läuft gerade ein Vorgang. Löschen geht erst, wenn er beendet ist.';

/** true, wenn diese App mit dem Akku etwas gestartet hat, das noch läuft oder ohne Verbindung noch laufen könnte. */
function inUse(battery) {
  return ['A', 'B'].some(side => {
    const job = jobs[side];
    // Ältere Versionen haben die Kennung nicht gespeichert.
    if (!job || (job.id ? job.id !== battery.id : job.name !== battery.name)) return false;
    const age = Date.now() - job.at;
    if (status[side]) return status[side].state === STATE.WORKING || age < 15000;
    return !job.over && age < 24 * 3600000;
  });
}

let undoTimer = 0;
function removeBattery(battery) {
  const index = batteries.findIndex(b => b.id === battery.id);
  if (index < 0) return;
  const [removed] = batteries.splice(index, 1);
  save('akkus.v1', batteries);
  if (current?.id === removed.id) current = null;
  renderBatteries();
  $('undoText').textContent = t('{0} gelöscht', removed.name);
  $('undo').hidden = false;
  $('undoButton').onclick = () => {
    hideUndo();
    if (batteries.some(b => b.id === removed.id)) return;
    batteries.splice(Math.min(index, batteries.length), 0, removed);
    save('akkus.v1', batteries);
    renderBatteries();
  };
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 8000);
}
function hideUndo() { clearTimeout(undoTimer); $('undo').hidden = true; }

const LIFT_MS = 450;
const SWIPE_OPEN = 104; // So weit rückt eine Kachel zur Seite, passend zur Breite der Löschtaste in style.css.
let gesture = null; // Finger auf einer Kachel: { tile, kind, held, … }
let skipClick = false;

function batteryTile(battery) {
  const tile = element('div', '', 'tile');
  tile.dataset.id = battery.id;
  const remove = element('button', t('Löschen'), 'tileRemove');
  remove.hidden = true;
  remove.setAttribute('aria-label', t('{0} löschen', battery.name));
  remove.onclick = async () => {
    if (inUse(battery)) { closeTiles(); await ask(t(IN_USE_TEXT, battery.name), ''); return; }
    removeBattery(battery);
  };
  const face = element('button', battery.name, 'tileFace');
  face.append(element('span', facts(battery)));
  face.onclick = () => {
    if (skipClick) return;
    if (tile.dataset.open) closeTiles();
    else openBattery(battery);
  };
  tile.append(remove, face);
  return tile;
}

/** Schiebt die Kachel zur Seite. Nach links gezogen steht die Löschtaste rechts, nach rechts gezogen links. */
function slide(tile, x) {
  const remove = tile.firstChild;
  tile.lastChild.style.transform = x ? `translateX(${x}px)` : '';
  remove.hidden = !x;
  remove.classList.toggle('atLeft', x > 0);
}
function closeTiles(except) {
  for (const tile of $('batteries').querySelectorAll('.tile')) if (tile !== except) { delete tile.dataset.open; slide(tile, 0); }
}

/** Setzt die festgehaltene Kachel unter den Finger. Es wandern die Nachbarn, sonst verliert der Finger die Kachel. */
function dragTo(y) {
  const { tile, grab } = gesture;
  const top = y + scrollY - grab;
  for (let next; (next = tile.nextElementSibling) && top + tile.offsetHeight > next.offsetTop + next.offsetHeight / 2;) tile.before(next);
  for (let before; (before = tile.previousElementSibling) && top < before.offsetTop + before.offsetHeight / 2;) tile.after(before);
  tile.style.transform = `translateY(${top - tile.offsetTop}px)`;
}
/** Am oberen und unteren Rand rollt die Liste mit. */
function dragScroll() {
  if (gesture?.kind !== 'sort') return;
  const bottom = $('nav').getBoundingClientRect().top;
  const speed = gesture.y < 90 ? -8 : gesture.y > bottom - 70 ? 8 : 0;
  if (speed) { scrollBy(0, speed); dragTo(gesture.y); }
  requestAnimationFrame(dragScroll);
}

function endGesture(cancelled) {
  if (!gesture) return;
  const { tile, kind, x, hold } = gesture;
  clearTimeout(hold);
  gesture = null;
  tile.classList.remove('lifted', 'sliding');
  tile.style.transform = '';
  if (kind === 'swipe') {
    const open = !cancelled && Math.abs(x) > SWIPE_OPEN / 2;
    if (open) tile.dataset.open = '1'; else delete tile.dataset.open;
    slide(tile, open ? Math.sign(x) * SWIPE_OPEN : 0);
  }
  if (kind !== 'sort') return;
  if (cancelled) { renderBatteries(); return; }
  const order = [...$('batteries').querySelectorAll('.tile')].map(t => t.dataset.id);
  batteries.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  save('akkus.v1', batteries);
}

$('batteries').onpointerdown = event => {
  skipClick = false;
  const face = event.target.closest('.tileFace');
  if (!face || !event.isPrimary || event.button || gesture) return;
  const tile = face.parentElement;
  closeTiles(tile);
  const from = tile.dataset.open ? (tile.firstChild.classList.contains('atLeft') ? SWIPE_OPEN : -SWIPE_OPEN) : 0;
  const started = { tile, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, y: event.clientY, x: from, from, kind: '', held: false };
  started.hold = setTimeout(() => {
    started.held = true;
    skipClick = true;
    tile.classList.add('lifted');
  }, LIFT_MS);
  gesture = started;
};
$('batteries').onpointermove = event => {
  if (!gesture || event.pointerId !== gesture.pointer) return;
  const { tile, startX, startY, from } = gesture;
  const dx = event.clientX - startX;
  const dy = event.clientY - startY;
  gesture.y = event.clientY;
  if (!gesture.kind) {
    if (Math.hypot(dx, dy) < 10) return;
    clearTimeout(gesture.hold);
    if (Math.abs(dx) > Math.abs(dy)) {
      gesture.kind = 'swipe';
      tile.classList.remove('lifted');
      tile.classList.add('sliding');
    } else if (gesture.held) {
      closeTiles();
      gesture.kind = 'sort';
      gesture.grab = startY + scrollY - tile.offsetTop;
      dragScroll();
    } else { endGesture(true); return; } // Das ist Scrollen.
    skipClick = true;
    tile.setPointerCapture(event.pointerId);
  }
  if (gesture.kind === 'sort') dragTo(event.clientY);
  else {
    gesture.x = Math.max(-SWIPE_OPEN - 20, Math.min(SWIPE_OPEN + 20, from + dx));
    slide(tile, gesture.x);
  }
};
$('batteries').onpointerup = event => { if (event.pointerId === gesture?.pointer) endGesture(false); };
$('batteries').onpointercancel = event => { if (event.pointerId === gesture?.pointer) endGesture(true); };
// Nach dem Festhalten darf der Browser nicht mehr scrollen und kein Menü öffnen.
$('batteries').addEventListener('touchmove', event => { if ((gesture?.held || gesture?.kind) && event.cancelable) event.preventDefault(); }, { passive: false });
$('batteries').oncontextmenu = event => event.preventDefault();

// ---------- QR-Codes ----------

function qrOf(battery) {
  const code = qrcode(0, 'M');
  code.addData(toQrText(battery));
  code.make();
  return code;
}
const qrSvg = battery => qrOf(battery).createSvgTag({ cellSize: 4, margin: 16, scalable: true });
const labelFacts = battery => `${battery.type} ${battery.cells}S ${battery.capacity} mAh`;

function openQr() {
  $('qrName').textContent = current.name;
  $('qrImage').innerHTML = qrSvg(current);
  $('qrActions').hidden = $('qrSize').hidden = !shown('labels');
  $('qrSize').append($('labelSize'));
  renderStickers();
  show('qr');
  renderLabelSize();
}

/** Zeigt beim QR-Code, welche SkyRC-Aufkleber denselben Akku öffnen. */
function renderStickers() {
  const numbers = stickersOf(current);
  $('stickers').hidden = !numbers.length;
  $('stickerRows').replaceChildren(...numbers.map(number => {
    const row = element('div', '', 'link');
    const button = element('button', t('Lösen'));
    button.onclick = async () => {
      if (!await ask(t('Aufkleber {0} von {1} lösen? Danach kannst du ihn beim Scannen neu zuordnen.', number, current.name), t('Lösen'))) return;
      current = setStickers({ ...current }, stickersOf(current).filter(other => other !== number));
      storeBattery(current);
      renderStickers();
    };
    row.append(element('span', number), button);
    return row;
  }));
}

/** Ein SkyRC-Aufkleber, den noch kein Akku hat: fragen, wohin er gehört. */
function openSticker(number) {
  $('stickerNumber').textContent = number;
  $('stickerList').replaceChildren(...batteries.map(battery => {
    const button = element('button', battery.name, 'tileFace');
    button.append(element('small', facts(battery)));
    button.onclick = async () => {
      const question = [t('Diesen Aufkleber mit {0} verknüpfen?', battery.name), facts(battery), t('Vergleiche die Werte mit dem Aufdruck auf dem Akku.')].join('\n\n');
      if (!await ask(question, t('Verknüpfen'))) return;
      const linked = setStickers({ ...battery }, [...stickersOf(battery), number]);
      storeBattery(linked);
      openBattery(linked);
    };
    return button;
  }));
  $('stickerNew').onclick = () => openForm(null, number);
  show('sticker');
}

// Breite eines Codes mit seinem weißen Rand in Millimetern. Der Rand gehört dazu, ohne ihn erkennt die Kamera den Code nicht.
const LABEL_MM = [10, 60];
const QUIET = 4; // weißer Rand in Kästchen
const SMALLEST_DOT_MM = 0.35; // Darunter werden Druck und Scannen unsicher.
const fontMm = () => Math.max(1.7, Math.min(3.2, options.labelMm * 0.114));

function setLabelMm(value) {
  options.labelMm = Math.min(LABEL_MM[1], Math.max(LABEL_MM[0], Math.round(value) || 28));
  save('optionen.v1', options);
  renderLabelSize();
}
/** Akkus, um die es auf dem offenen Bildschirm geht. */
const labelsInView = () => view === 'qr' ? [current] : pickedBatteries();

function renderLabelSize() {
  $('labelMm').value = options.labelMm;
  $('labelText').checked = options.labelText;
  const dots = Math.max(0, ...labelsInView().map(battery => qrOf(battery).getModuleCount() + 2 * QUIET));
  const small = dots * SMALLEST_DOT_MM > options.labelMm;
  $('labelHint').textContent = small
    ? t('Bei dieser Größe lässt sich der Code vielleicht schlecht scannen. Ab etwa {0} mm sollte es gut gehen. Mach zuerst einen Probedruck.', Math.ceil(dots * SMALLEST_DOT_MM)) : '';
}
$('labelMm').before(stepButton('−', t('{0} verringern', t('Größe')), () => setLabelMm(options.labelMm - 1)));
$('labelMm').parentElement.append(stepButton('+', t('{0} erhöhen', t('Größe')), () => setLabelMm(options.labelMm + 1)));
$('labelMm').onchange = () => setLabelMm(Number($('labelMm').value.replace(',', '.')));
$('labelText').onchange = () => { options.labelText = $('labelText').checked; save('optionen.v1', options); };

function printLabels(chosen) {
  $('labels').style.setProperty('--qr', `${options.labelMm}mm`);
  $('labels').style.setProperty('--font', `${fontMm()}mm`);
  $('labels').replaceChildren(...chosen.map(battery => {
    const label = element('div', '', 'label');
    label.innerHTML = qrSvg(battery);
    if (options.labelText) label.append(element('div', battery.name), element('div', labelFacts(battery)));
    return label;
  }));
  if (window.Ladegeraet) window.Ladegeraet.print();
  else window.print();
}

/** Zerlegt einen Text in höchstens drei Zeilen, die in die Breite passen. Lange Wörter werden getrennt. */
function wrapText(pen, text, width) {
  const lines = [''];
  for (const char of text) {
    const line = lines.at(-1) + char;
    if (pen.measureText(line).width <= width) { lines[lines.length - 1] = line; continue; }
    const space = line.lastIndexOf(' ');
    if (space > 0) lines.splice(-1, 1, line.slice(0, space), line.slice(space + 1));
    else lines.push(char);
  }
  if (lines.length > 3) lines.splice(2, lines.length, lines[2].slice(0, -1) + '…');
  return lines;
}

/** Zeichnet die Aufkleber auf ein Bild mit weißem Grund, so breit wie ein A4-Blatt ohne Rand. Gibt das Bild und Pixel je Millimeter zurück. */
function drawLabels(chosen) {
  const { labelMm, labelText } = options;
  const font = fontMm();
  const wide = labelMm + 4;
  const high = labelMm + 4 + (labelText ? 6 * 1.2 * font : 0);
  const columns = Math.min(Math.floor(190 / wide), chosen.length);
  const rows = Math.ceil(chosen.length / columns);
  // 600 Punkte je Zoll, bei sehr vielen Codes weniger, damit das Handy das Bild noch schafft.
  const scale = Math.min(600 / 25.4, Math.sqrt(24e6 / (columns * wide * rows * high)), 16000 / (rows * high));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(columns * wide * scale);
  canvas.height = Math.round(rows * high * scale);
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = '#000';
  pen.textAlign = 'center';
  chosen.forEach((battery, i) => {
    const left = i % columns * wide + 2;
    const top = Math.floor(i / columns) * high + 2;
    const code = qrOf(battery);
    const count = code.getModuleCount();
    const dot = labelMm / (count + 2 * QUIET);
    const x = column => Math.round((left + (column + QUIET) * dot) * scale);
    const y = row => Math.round((top + (row + QUIET) * dot) * scale);
    for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) pen.fillRect(x(column), y(row), x(column + 1) - x(column), y(row + 1) - y(row));
    }
    if (!labelText) return;
    let line = top + labelMm + font * 0.8;
    for (const [text, weight] of [[battery.name, 700], [labelFacts(battery), 400]]) {
      pen.font = `${weight} ${font * scale}px sans-serif`;
      for (const part of wrapText(pen, text, (labelMm + 2) * scale)) { pen.fillText(part, (left + labelMm / 2) * scale, line * scale); line += 1.2 * font; }
    }
  });
  return { canvas, scale };
}

/** Schreibt die echte Größe in ein PNG (Abschnitt pHYs), damit es beim Drucken mit 100 Prozent stimmt. */
function withSize(png, perMm) {
  const chunk = new Uint8Array(21);
  const data = new DataView(chunk.buffer);
  data.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  data.setUint32(8, Math.round(perMm * 1000));
  data.setUint32(12, Math.round(perMm * 1000));
  chunk[16] = 1;
  let crc = -1;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? crc >>> 1 ^ 0xedb88320 : crc >>> 1;
  }
  data.setUint32(17, ~crc >>> 0);
  const start = 33; // nach Kennung und IHDR
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, start));
  out.set(chunk, start);
  out.set(png.subarray(start), start + chunk.length);
  return out;
}

function saveLabels(chosen) {
  const single = chosen.length === 1 && chosen[0].name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
  const name = `Ladewurm ${single || 'QR'}.png`;
  const { canvas, scale } = drawLabels(chosen);
  const png = withSize(Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0)), scale);
  let binary = '';
  for (let i = 0; i < png.length; i += 32768) binary += String.fromCharCode(...png.subarray(i, i + 32768));
  const url = 'data:image/png;base64,' + btoa(binary);
  if (window.Ladegeraet) { window.Ladegeraet.saveImage(name, url.split(',')[1]); return; }
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}

const picks = new Set(); // Kennungen der Akkus, die für Druck oder Bild ausgewählt sind
const pickedBatteries = () => batteries.filter(battery => picks.has(battery.id));

function openPick() {
  picks.clear();
  $('pickList').replaceChildren(...batteries.map(battery => {
    const row = element('label', '');
    const name = element('span', battery.name);
    name.append(element('small', facts(battery)));
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = battery.id;
    box.onchange = () => { if (box.checked) picks.add(battery.id); else picks.delete(battery.id); renderPick(); };
    row.append(name, box);
    return row;
  }));
  $('pickSize').append($('labelSize'));
  show('labelPick');
  renderPick();
}
function renderPick() {
  $('pickAll').textContent = picks.size === batteries.length ? t('Auswahl aufheben') : t('Alle auswählen');
  $('pickPrint').disabled = $('pickSave').disabled = !picks.size;
  $('pickPrint').textContent = picks.size ? t('Drucken ({0})', picks.size) : t('Drucken');
  renderLabelSize();
}
$('pickAll').onclick = () => {
  const all = picks.size < batteries.length;
  for (const box of $('pickList').querySelectorAll('input')) {
    box.checked = all;
    if (all) picks.add(box.value); else picks.delete(box.value);
  }
  renderPick();
};
$('pickPrint').onclick = () => printLabels(pickedBatteries());
$('pickSave').onclick = () => saveLabels(pickedBatteries());
$('qrPrint').onclick = () => printLabels([current]);
$('qrSave').onclick = () => saveLabels([current]);

let stream = null;
function openCamera() {
  startCamera();
  return true;
}

async function startCamera() {
  show('camera');
  $('cameraHint').textContent = t('Halte den Code vor die Kamera.');
  try {
    const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (view !== 'camera') { opened.getTracks().forEach(track => track.stop()); return; }
    stream = opened;
    $('video').srcObject = stream;
    await $('video').play();
    lookForCode();
  } catch (error) {
    log(t('Kamera: {0}', error.message));
    $('cameraHint').textContent = t('Die Kamera ist nicht verfügbar. Bitte die Kamera-Erlaubnis prüfen.');
  }
}

function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  $('video').srcObject = null;
}

const canvas = document.createElement('canvas');
function lookForCode() {
  if (!stream) return;
  const video = $('video');
  if (video.videoWidth) {
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const found = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
    if (found && onCode(found.data)) return;
  }
  setTimeout(lookForCode, 150);
}

function onCode(text) {
  const number = stickerNumber(text);
  if (number) {
    const owner = batteries.find(b => stickersOf(b).includes(number));
    if (owner) openBattery(owner); else openSticker(number);
    return true;
  }
  const scanned = fromQrText(text);
  if (!scanned) { $('cameraHint').textContent = t('Das ist kein Code aus Ladewurm und kein SkyRC-Aufkleber.'); return false; }
  const known = batteries.find(b => b.id === scanned.id);
  if (!known) storeBattery(scanned);
  openBattery(known || scanned);
  return true;
}

// ---------- Akkus als Datei ----------

const FILE_NAME = 'ladewurm-akkus.txt';

function exportBatteries() {
  const text = toFileText(batteries);
  if (window.Ladegeraet) { window.Ladegeraet.saveFile(FILE_NAME, text); return; }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.download = FILE_NAME;
  link.click();
  URL.revokeObjectURL(link.href);
}

function chooseFile() {
  if (window.Ladegeraet) { window.Ladegeraet.openFile(); return; }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.txt,text/plain';
  input.onchange = async () => onFile('opened', await input.files[0].text());
  input.click();
}

/** Rückmeldung der Android-App: saved, opened mit dem Inhalt oder error mit einem Text. */
function onFile(type, value) {
  if (type === 'opened') importBatteries(value);
  else ask(type === 'saved' && value === 'image' ? t('Das Bild ist gespeichert.') : type === 'saved' ? t('Die Datei ist gespeichert. Sie enthält deine Akkus, aber nicht den Gerätecode.') : t(value), '');
}

/** Zeigt zuerst, was in der Datei steht. Vorhandene Akkus werden nur nach einer eigenen Frage ersetzt. */
async function importBatteries(text) {
  const found = compareFile(text, batteries, newId);
  if (!found) { await ask(t('In dieser Datei stehen keine Akkus.'), ''); return; }
  const describe = b => {
    const values = [facts(b), t('Entladen {0} A', decimal(b.dischargeA, 1))];
    if (b.storageA !== undefined) values.push(t('Lagern {0} A', decimal(b.storageA, 1)));
    if (b.stickers) values.push(t('SkyRC-Aufkleber {0}', b.stickers));
    const warnings = new Set([currentWarning(b, 'charge'), currentWarning(b, 'storage')]);
    return [`${b.name}: ${values.join(', ')}`, ...warnings].filter(Boolean).join('\n');
  };
  const notes = [];
  if (!found.added.length && !found.changed.length && sortLike(found.order)) notes.push(t('Reihenfolge aus der Datei übernommen.'));
  if (found.same) notes.push(t('Unverändert: {0}', found.same));
  if (found.errors.length) notes.push([t('Fehler, diese Akkus werden ausgelassen:'), ...found.errors].join('\n'));
  if (found.added.length) {
    const question = [t('Diese Akkus hinzufügen?'), ...found.added.map(describe), ...notes, t('Prüfe die Werte, bevor du damit lädst.')].join('\n\n');
    if (!await ask(question, t('Hinzufügen'))) return;
    found.added.forEach(storeBattery);
  } else if (notes.length) {
    await ask([found.changed.length ? '' : t('Kein neuer Akku in dieser Datei.'), ...notes].filter(Boolean).join('\n\n'), '');
  }
  for (const battery of found.changed) {
    const known = batteries.find(b => b.id === battery.id);
    const question = [t('Dieser Akku ist schon da, aber mit anderen Werten. Ersetzen?'), t('Jetzt: {0}', describe(known)), t('Datei: {0}', describe(battery))].join('\n\n');
    if (await ask(question, t('Ersetzen'), t('Behalten'))) storeBattery(battery);
  }
  sortLike(found.order);
}

/** Bringt die Akkus aus einer Datei in deren Reihenfolge. Alle anderen behalten ihren Platz. true, wenn sich etwas ändert. */
function sortLike(ids) {
  const wanted = ids.map(id => batteries.find(b => b.id === id)).filter(Boolean);
  const next = batteries.map(b => ids.includes(b.id) ? wanted.shift() : b);
  if (next.every((b, i) => b === batteries[i])) return false;
  batteries = next;
  save('akkus.v1', batteries);
  renderBatteries();
  return true;
}

// ---------- Updates ----------

let update = null; // { name, notes } einer neueren Version
let updateMessage = null; // Letzte Meldung als Text und Wert, damit sie die Sprache wechseln kann.

/** Meldungen des Updaters aus der Android-App. info ist bei available die ganze version.json, bei error der Wert für {0}. */
function onUpdate(type, value, info) {
  const messages = {
    none: ['Version {0} ist aktuell.', value],
    available: ['Version {0} ist da.', value],
    progress: ['Version {0} wird geladen …', value],
    confirm: ['Bitte in der Android-Abfrage bestätigen.'],
    error: [value, info],
  };
  updateMessage = messages[type];
  if (type === 'available') update = { name: value, info: JSON.parse(info) };
  if (type === 'none') update = null;
  $('update').disabled = type === 'progress';
  renderUpdate();
  // Beim Suchen im Hintergrund stört eine fehlende Verbindung nicht. Nach dem Antippen muss die Meldung zu sehen sein.
  if (type === 'error' && update) ask(updateText(), '');
}

function updateText() {
  const [text, value = ''] = updateMessage || [''];
  return t(text, t(value));
}

function renderUpdate() {
  $('updateText').textContent = updateText();
  $('update').hidden = !update;
  if (update) $('update').textContent = $('update').disabled ? t('Version {0} wird geladen …', update.name) : t('Update auf {0} installieren', update.name);
}

async function installUpdate() {
  if (Object.values(status).some(s => s?.state === STATE.WORKING)) {
    await ask(t('Am Ladegerät läuft gerade etwas. Installiere das Update danach, denn die App wird dabei beendet.'), '');
    return;
  }
  const notes = (language() === 'de' && update.info.notesDe) || update.info.notes;
  const parts = [t('Version {0} laden und installieren?', update.name)];
  if (notes) parts.push(t('Neu: {0}', notes));
  parts.push(t('Deine Akkus bleiben gespeichert.'));
  if (await ask(parts.join('\n\n'), t('Installieren'))) window.Ladegeraet.installUpdate();
}

// ---------- Bedienung ----------

$('connect').onclick = () => {
  if (connected) { link.close(); disconnected(); setLinkText('Nicht verbunden'); } else connect();
};
$('update').onclick = installUpdate;
$('checkUpdate').onclick = () => { updateMessage = ['Suche …']; renderUpdate(); window.Ladegeraet.checkUpdate(); };
for (const button of $('nav').children) button.onclick = () => ({ camera: openCamera, options: openOptions })[button.dataset.view]?.() ?? show(button.dataset.view);
$('pick').onclick = () => show('list');
$('add').onclick = () => { current = null; openForm(null); };
$('print').onclick = openPick;
$('openGuide').onclick = () => { $('guideText').innerHTML = GUIDE[language()]; show('guide'); };
$('exportFile').onclick = exportBatteries;
$('importFile').onclick = chooseFile;
$('measure').onclick = measure;
$('showQr').onclick = openQr;
$('edit').onclick = () => openForm(current);
$('code').onclick = async () => {
  if (!connected) { await ask(t('Bitte zuerst mit dem Ladegerät verbinden.'), ''); return; }
  const code = await askCode(t('Vierstelliger Code, den dein Ladegerät als Passwort anzeigt:'));
  if (code === null) return;
  if (!validCode(code)) { await ask(t('Der Code hat genau vier Ziffern.'), ''); return; }
  save('code.v1', code);
  checkCode().catch(error => log(t('Gerätecode: {0}', error.message)));
};
/** Kopfzeile, die auch dann dabei ist, wenn der Anfang des Protokolls schon weggefallen ist. */
const logHead = () => `Ladewurm ${window.Ladegeraet?.version?.() || t('am PC')}, ${t('Firmware des Ladegeräts: {0}', firmware || t('nicht gemeldet'))}\n`;
/** Messwerte des letzten Vorgangs je Seite. Sie sind gespeichert und stehen deshalb auch nach einem Neustart im Protokoll. */
function logValues() {
  return ['A', 'B'].filter(side => traces[side].length).map(side => [
    t('Messwerte Seite {0}, letzter Vorgang', side),
    ...keyPoints(traces[side]).map(([seconds, v, a, mah]) => `${duration(seconds)}  ${decimal(v, 2)} V  ${decimal(a, 2)} A  ${mah} mAh`),
  ].join('\n')).join('\n\n');
}
$('licenses').ontoggle = () => { $('licenseText').textContent = LICENSES; };
$('protocol').ontoggle = () => { $('logValues').textContent = logValues(); };
$('copyLog').onclick = () => navigator.clipboard.writeText(`${logHead()}${$('log').textContent}\n${logValues()}`).catch(error => log(error.message));
for (const button of document.querySelectorAll('.back')) button.onclick = appBack;

// ---------- Sprache ----------

const fixedTexts = findFixedTexts(document.body); // Texte aus index.html in der Ausgangssprache.

function applyLanguage() {
  setLanguage(options.language);
  document.documentElement.lang = language();
  for (const { text, write } of fixedTexts) write(t(text));
  $('linkText').textContent = t(...linkMessage);
  buildChoices();
  renderBatteries();
  renderUpdate();
  sendNoteTexts();
  render();
}

const TEST_VERSION = 'Das ist eine Testversion. Was schon am echten Ladegerät geprüft ist, steht in den Optionen.';
const WARNING = 'Benutzung auf eigene Gefahr. Lass Akkus beim Laden nie unbeaufsichtigt und prüfe vor jedem Start Akkutyp, Zellenzahl und Strom am Display des Ladegeräts. Ladewurm ist keine App von SkyRC.';

async function begin() {
  applyLanguage();
  show('home');
  if (!load('hinweis.v1', false)) {
    await ask(`${t(TEST_VERSION)}\n\n${t(WARNING)}`, '');
    save('hinweis.v1', true);
  }
  if (window.Ladegeraet?.checkUpdate) {
    $('updates').hidden = false;
    if (options.autoUpdate) window.Ladegeraet.checkUpdate();
  }
  if (window.Ladegeraet && load('charger.v1', '')) connect();
}
begin();
