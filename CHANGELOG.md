# What is new in Ladewurm

[Deutsch](#deutsch) · [Back to the project page](README.md)

The app shows a short note for each update. This page lists all public versions, newest first.

## 0.33.1 (2026-12-25)

- New: the app warns you if the cells drift apart during a charge or storage run, also with the screen off. It does not stop the run. Not checked on a real charger yet.
- New: after measuring the resistance, the app names a cell that is clearly worse than the rest.
- New: the app warns you before the start if the charger's Safety Timer will probably end the run too early.
- Warnings in the window before the start now stand out in color.

## 0.32.2 (2026-12-24)

- New under "Options", "Charger": the charger's own limits "Safety Timer" and "Max. Capacity" are shown. The app only reads them.
- New, off by default: the buttons on the charger can be released while the app is connected. Its Bluetooth symbol then keeps changing between red and blue.
- If a new run is started on the charger itself, the app no longer shows the battery and the limits of the previous run.

## 0.31.3 (2026-12-24)

- Fixed: if a side is set to NiMH, NiCd or Pb on the charger, it sends the cells of the other side. The app showed them and used them for its checks. It now ignores them, reads the set battery type right before every start and does not start if both sides report exactly the same cells.
- New, off by default: set your own stop limit in mAh before each start. The app stops there. It only works while the app is connected.
- New, off by default: a reminder every 5, 15 or 30 minutes to check on the battery, with voltage, current and mAh.
- Before charging, the app now asks if the cell voltage could also belong to a LiFe or, with LiHV, to a full LiPo. It cannot detect every mix-up.
- New under "About Ladewurm": the open projects Ladewurm builds on, what it uses from them, and their license texts.
- The options are now sorted into groups that you can open and close.
- The chart of a new run no longer begins with a reading from a very short run just before it.
- If a side is still set to NiMH, NiCd or Pb on the charger, a LiPo could not be started because the charger sends no cell voltages. The app now detects this and offers to switch the side. Checked with a LiIon battery on side A.
- Charts: the axes now use round steps such as 0.05 V, and the current always starts at 0 A.
- Charts keep recording while the app is in the background. Missing readings now show as a gap, not as a straight line.
- For NiMH and NiCd, the app now stops charging and notifies you if the voltage is impossibly high (above 1.85 V per cell) or suddenly jumps, for example because of a loose plug or a defective cell. This stop has not been tested on a real charger yet.
- For these stops and the stop at 130 percent, the app keeps running in the background even if notifications are turned off.
- The connection log now also contains voltage, current and mAh of the last run on each side, including sudden jumps.
- Charging NiMH was checked on a real charger: 6 cells at 1.5 A on side A, ended by itself.

## 0.27 (2026-12-22)

- Keep using stickers from the SkyRC app: scan one, choose the battery once, and from then on the sticker opens it. The link is part of export and import. Checked with one sticker so far.
- Printed QR codes from 10 mm are now listed as checked.

## 0.26 (2026-12-22)

- The guide and the QR code page now explain when a changed battery needs a new QR code.

## 0.25 (2026-12-22)

- The options page now says who made the app.
- Print single or selected QR codes, or save them as an image. The size can be set from 10 to 60 mm, and the text below can be turned off.
- Battery list: press and hold a battery and drag it to change the order. Export and import keep the order.
- New illustrated guide with a data sheet for battery types and charger. In the app under Options, also without internet, and as PDF on the project page.
- Swipe a battery sideways to show the delete button. You can undo it for a few seconds. A battery that is in use cannot be deleted.
- New battery types: NiMH, NiCd and Pb (lead), charge and discharge. They have no balance plug, so the app asks you to confirm type and cell count and checks the total voltage. For NiMH and NiCd the app also stops at 130 percent of the capacity, as long as it is connected. **These types have not been tested on a real charger yet.**
- Notification on the phone when a run finishes, an error occurs or the connection is lost for more than a minute, also with the screen off. After a lost connection the app keeps trying for an hour. Can be turned off in the options.
- Estimated time left for runs started from the app.
- A battery can have its own charge current for storage. If you leave it empty, the normal charge current is used.
- Current and target voltage for the next start are now directly above the start button, with minus and plus. They apply to that run only.
- The app shows an approximate charge level in percent. It is estimated from the cell voltage, because the charger does not send one. There is no estimate for LiHV.

There were no public versions 0.20 to 0.24 and 0.28 to 0.31.2, and 0.32 to 0.32.1.

## 0.19 (2026-12-22)

- Resistance: the new button "Measure resistance" on the Charge page shows the total and each cell. The charger needs about 6 seconds for it. The values stay visible until you unplug the battery.
- Fixed: versions 0.15 to 0.18 did not wait long enough for the charger, so no resistance appeared.
- Connection log: Bluetooth address, device name, device code, battery name and battery ID are left out. The battery values you set are recorded, which helps with troubleshooting.

## 0.18 (2026-12-22)

- Current and target voltage can be changed for a single run. The saved battery stays as it is.
- The app shows the running function even if you started it on the charger.
- A wrongly inserted or loose balance plug is detected. The app then blocks the start, and stops a run that was started from the app.
- The notes in the exported text file are in English and German.

There was no public version 0.17.

## 0.16 (2026-12-22)

- Resistance is read before the start and is meant to stay visible during a run. This only works since 0.19.

## 0.15 (2026-12-22)

- First display of the internal resistance on the Charge page. This only works since 0.19.

## 0.14 (2026-12-22)

- New look.
- Batteries can be exported to a text file, edited and imported again.

## 0.13 (2026-12-22)

- The app is available in English and German. English is the default.
- Notices about the test version, the tested charger and safety.
- MIT license.

## 0.12 (2026-12-22)

- First public version, now called Ladewurm.

---

## Deutsch

Die App zeigt bei jedem Update einen kurzen Hinweis. Hier stehen alle öffentlichen Versionen, die neueste zuerst.

### 0.33.1 (25.12.2026)

- Neu: Die App warnt dich, wenn die Zellen beim Laden oder Lagern auseinanderlaufen, auch bei dunklem Bildschirm. Sie stoppt nicht. Noch nicht am echten Ladegerät geprüft.
- Neu: Nach der Widerstandsmessung nennt die App eine Zelle, die deutlich schlechter ist als die übrigen.
- Neu: Vor dem Start warnt dich die App, wenn der Safety Timer im Ladegerät den Vorgang voraussichtlich zu früh beendet.
- Warnungen im Fenster vor dem Start sind jetzt farbig hervorgehoben.

### 0.32.2 (24.12.2026)

- Neu unter „Optionen“, „Ladegerät“: Die eigenen Grenzen des Ladegeräts „Safety Timer“ und „Max Kapazität“ werden angezeigt. Die App liest sie nur.
- Neu, zuerst ausgeschaltet: Die Tasten am Ladegerät lassen sich freigeben, während die App verbunden ist. Das Bluetooth-Symbol wechselt dann ständig zwischen Rot und Blau.
- Startet man am Ladegerät selbst einen neuen Vorgang, zeigt die App nicht mehr Akku und Grenzen des letzten Vorgangs.

### 0.31.3 (24.12.2026)

- Behoben: Steht eine Seite am Ladegerät auf NiMH, NiCd oder Pb, schickt es die Zellen der anderen Seite mit. Die App hat sie angezeigt und für ihre Prüfungen benutzt. Jetzt beachtet sie diese Werte nicht mehr, liest vor jedem Start den eingestellten Akkutyp und startet nicht, wenn beide Seiten genau dieselben Zellen melden.
- Neu, zuerst ausgeschaltet: Vor jedem Start kannst du eine eigene Stoppgrenze in mAh eintragen. Die App stoppt dort. Das klappt nur, solange sie verbunden ist.
- Neu, zuerst ausgeschaltet: Alle 5, 15 oder 30 Minuten erinnert dich die App ans Nachsehen, mit Spannung, Strom und mAh.
- Vor dem Laden fragt die App jetzt nach, wenn die Zellspannung auch zu einem LiFe oder, bei LiHV, zu einem vollen LiPo passt. Jede Verwechslung erkennt sie nicht.
- Neu unter „Über Ladewurm“: die offenen Projekte, auf denen Ladewurm aufbaut, was davon genutzt wird, und ihre Lizenztexte.
- Die Optionen sind jetzt in Gruppen sortiert, die du auf- und zuklappen kannst.
- Der Verlauf eines neuen Vorgangs beginnt nicht mehr mit einem Messwert aus einem sehr kurzen Vorgang direkt davor.
- Stand eine Seite am Ladegerät noch auf NiMH, NiCd oder Pb, ließ sich kein LiPo starten, weil das Ladegerät keine Zellspannungen schickt. Die App erkennt das jetzt und bietet an, die Seite umzustellen. Mit einem LiIon-Akku auf Seite A geprüft.
- Verlauf: Die Achsen haben jetzt runde Schritte wie 0,05 V, und der Strom beginnt immer bei 0 A.
- Der Verlauf zeichnet auch auf, während die App im Hintergrund ist. Fehlende Messwerte erscheinen als Lücke und nicht mehr als gerade Linie.
- Bei NiMH und NiCd stoppt die App jetzt das Laden und meldet sich, wenn die Spannung unmöglich hoch ist (über 1,85 V je Zelle) oder plötzlich springt, zum Beispiel durch einen losen Stecker oder eine defekte Zelle. Dieser Stopp ist noch nicht am echten Ladegerät geprüft.
- Für diese Stopps und den Stopp bei 130 Prozent läuft die App auch dann im Hintergrund weiter, wenn die Meldungen ausgeschaltet sind.
- Im Verbindungsprotokoll stehen jetzt auch Spannung, Strom und mAh des letzten Vorgangs je Seite, auch plötzliche Sprünge.
- NiMH laden ist am echten Ladegerät geprüft: 6 Zellen mit 1,5 A auf Seite A, von selbst beendet.

### 0.27 (22.12.2026)

- Aufkleber aus der SkyRC-App weiter benutzen: einmal scannen, den Akku auswählen, danach öffnet ihn der Aufkleber. Die Zuordnung bleibt beim Export und Import erhalten. Bisher mit einem Aufkleber geprüft.
- Gedruckte QR-Codes ab 10 mm stehen jetzt als geprüft in der App.

### 0.26 (22.12.2026)

- Die Anleitung und die QR-Code-Seite erklären jetzt, wann ein geänderter Akku einen neuen QR-Code braucht.

### 0.25 (22.12.2026)

- In den Optionen steht jetzt, wer die App gemacht hat.
- QR-Codes einzeln oder ausgewählt drucken oder als Bild speichern. Die Größe lässt sich von 10 bis 60 mm einstellen, der Text darunter abschalten.
- Akkuliste: Akku festhalten und ziehen ändert die Reihenfolge. Export und Import behalten sie bei.
- Neue bebilderte Anleitung mit Datenblatt zu Akkutypen und Ladegerät. In der App unter Optionen, auch ohne Internet, und als PDF auf der Projektseite.
- Akku zur Seite wischen zeigt die Löschtaste. Das Löschen lässt sich ein paar Sekunden lang rückgängig machen. Ein Akku mit laufendem Vorgang lässt sich nicht löschen.
- Neue Akkutypen: NiMH, NiCd und Pb (Blei), Laden und Entladen. Sie haben keinen Balancer-Stecker, deshalb lässt sich die App Typ und Zellenzahl bestätigen und prüft die Gesamtspannung. Bei NiMH und NiCd stoppt die App außerdem bei 130 Prozent der Kapazität, solange sie verbunden ist. **Diese Typen sind noch nicht am echten Ladegerät getestet.**
- Meldung aufs Handy, wenn ein Vorgang fertig ist, ein Fehler auftritt oder die Verbindung länger als eine Minute fehlt, auch bei dunklem Bildschirm. Nach einem Abbruch versucht die App eine Stunde lang, sich wieder zu verbinden. In den Optionen abschaltbar.
- Geschätzte Restzeit für Vorgänge, die aus der App gestartet wurden.
- Ein Akku kann einen eigenen Ladestrom fürs Lagern haben. Bleibt das Feld leer, gilt der normale Ladestrom.
- Strom und Zielspannung für den nächsten Start stehen jetzt direkt über dem Startknopf, mit Minus und Plus. Sie gelten nur für diesen Vorgang.
- Die App zeigt den ungefähren Ladestand in Prozent. Er ist aus der Zellspannung geschätzt, denn das Ladegerät schickt keinen. Für LiHV gibt es keine Schätzung.

Öffentliche Versionen 0.20 bis 0.24 und 0.28 bis 0.31.2 und 0.32 bis 0.32.1 gab es nicht.

### 0.19 (22.12.2026)

- Widerstand: Der neue Knopf „Widerstand messen“ auf der Seite „Laden“ zeigt den Wert gesamt und je Zelle. Das Ladegerät braucht dafür etwa 6 Sekunden. Die Werte bleiben stehen, bis du den Akku absteckst.
- Behoben: Die Versionen 0.15 bis 0.18 haben zu kurz auf das Ladegerät gewartet, deshalb erschien kein Widerstand.
- Verbindungsprotokoll: Bluetooth-Adresse, Gerätename, Gerätecode, Akkuname und Akku-Kennung stehen nicht darin. Die eingestellten Akkuwerte werden aufgezeichnet, das hilft bei der Fehlersuche.

### 0.18 (22.12.2026)

- Strom und Zielspannung lassen sich nur für einen Vorgang ändern. Der gespeicherte Akku bleibt, wie er ist.
- Die App zeigt die laufende Funktion auch dann, wenn du sie am Ladegerät gestartet hast.
- Ein falsch sitzender oder lockerer Balancer-Stecker wird erkannt. Die App sperrt dann den Start und stoppt einen Vorgang, der aus der App gestartet wurde.
- Die Hinweise in der exportierten Textdatei stehen auf Englisch und Deutsch darin.

Eine öffentliche Version 0.17 gab es nicht.

### 0.16 (22.12.2026)

- Der Widerstand wird vor dem Start gelesen und soll während des Vorgangs sichtbar bleiben. Das funktioniert erst seit 0.19.

### 0.15 (22.12.2026)

- Erste Anzeige des Innenwiderstands auf der Seite „Laden“. Das funktioniert erst seit 0.19.

### 0.14 (22.12.2026)

- Neues Aussehen.
- Akkus lassen sich als Textdatei exportieren, bearbeiten und wieder importieren.

### 0.13 (22.12.2026)

- Die App gibt es auf Englisch und Deutsch. Englisch ist voreingestellt.
- Hinweise zu Testversion, getestetem Ladegerät und Sicherheit.
- MIT-Lizenz.

### 0.12 (22.12.2026)

- Erste öffentliche Version, ab jetzt mit dem Namen Ladewurm.
