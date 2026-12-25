# Ladewurm: Anleitung

[English](GUIDE.md) · [Zur Projektseite](../README.md#deutsch)

## Sicherheit

- Lass Akkus beim Laden und Entladen nie allein, auch nicht mit Meldung aufs Handy.
- Lade auf einer feuerfesten Unterlage. Benutze keine aufgeblähten, beschädigten oder heißen Akkus.
- Vergleiche nach jedem Start Akkutyp, Zellenzahl und Strom mit dem Display des Ladegeräts.
- Was auf dem Akku oder in seinem Datenblatt steht, geht immer vor.
- Ladewurm ist eine inoffizielle Testversion. Welche Funktionen am echten Gerät geprüft sind, steht in den Optionen unter „Über Ladewurm“.

## Installieren und verbinden

![Startseite vor dem Verbinden](images/de-connect.webp)

1. Lade die Datei ladewurm.apk von der Projektseite auf dein Android-Handy und öffne sie. Android fragt beim ersten Mal, ob du Apps aus dieser Quelle erlauben willst.
2. Die App startet auf Englisch. Deutsch stellst du unter „Options“ ein.
3. Schalte das Ladegerät ein. Schließe die SkyRC-App und zieh das USB-Kabel zum PC ab, sonst bekommt Ladewurm keine Daten.
4. Tippe auf „Verbinden“, erlaube Bluetooth und wähle dein Ladegerät.
5. Gib den vierstelligen Gerätecode ein. Kennst du ihn nicht, gib irgendeine Zahl ein: Dann zeigt das Ladegerät den richtigen Code auf dem Display.

## Akku anlegen

![Formular für einen neuen Akku](images/de-form.webp)

1. Tippe unter „Akkus“ auf „Akku anlegen“.
2. Trage Name, Akkutyp, Zellenzahl und Kapazität ein. Alles steht auf dem Akku.
3. Die App schlägt einen Ladestrom vor. Steht auf dem Akku ein kleinerer Wert, nimm den.
4. Der Ladestrom beim Lagern darf leer bleiben. Dann gilt der normale Ladestrom.

## Akkus sortieren und löschen

![Löschtaste neben einem Akku](images/de-list.webp)

- **Sortieren:** Halte einen Akku gedrückt und zieh ihn nach oben oder unten.
- **Löschen:** Wisch einen Akku zur Seite und tippe auf „Löschen“. Mit „Rückgängig“ holst du ihn ein paar Sekunden lang zurück.
- Ein Akku, mit dem gerade ein Vorgang läuft, lässt sich nicht löschen.

## QR-Code benutzen

![QR-Code eines Akkus](images/de-qr.webp)

- Jeder Akku hat einen QR-Code. Öffne ihn beim Akku über „QR-Code“. Dort kannst du ihn einzeln drucken oder als Bild speichern.
- Mehrere auf einmal: Tippe unter „Akkus“ auf „QR-Codes drucken“ und wähle die Akkus aus.
- Für kleine Akkus stellst du die Größe zwischen 10 und 60 mm ein und schaltest den Text darunter ab. Drucke mit 100 Prozent, also ohne „An Seite anpassen“, und mach zuerst einen Probedruck.
- Kleb den Code auf den Akku. Tippe später auf „Scannen“ und halte die Kamera darauf. Der Akku öffnet sich dann von allein.
- Im Code stehen nur die Werte des Akkus. Deshalb klappt das auch auf einem anderen Handy mit Ladewurm.

**Akku geändert, neuer Code nötig?** Auf deinem Handy nicht. Ladewurm erkennt den Akku am alten Aufkleber und nimmt deine aktuellen Werte.

Im gedruckten Code stehen aber weiter die Werte vom Tag des Ausdrucks. Kennt ein Handy den Akku noch nicht oder hast du ihn dort gelöscht, legt Ladewurm ihn mit diesen alten Werten neu an. Drucke deshalb einen neuen Aufkleber, wenn du Akkutyp, Zellenzahl, Kapazität oder Ströme geändert hast und den Code auch auf anderen Handys benutzt. Wirf den alten dann weg.

**Hast du schon Aufkleber aus der SkyRC-App?** Die kannst du weiter benutzen. Scanne den Aufkleber mit Ladewurm und wähle einmal den passenden Akku aus. Danach öffnet der Aufkleber diesen Akku.

- Im SkyRC-Aufkleber steht nur eine Seriennummer, keine Akkudaten. Welcher Akku dazugehört, merkt sich Ladewurm auf deinem Handy. Auf einem neuen Handy importierst du zuerst deine Akkus, dann klappt es dort auch.
- Ein Akku kann mehrere SkyRC-Aufkleber haben. Jeder Aufkleber öffnet aber nur einen Akku.
- Falsch zugeordnet? Öffne den Akku, tippe auf „QR-Code“ und dann neben der Seriennummer auf „Lösen“.

## Laden, lagern und entladen

![Akku mit gewählter Seite und Funktion](images/de-use.webp)

1. Schließ den Akku an: Hauptstecker und bei Lithium-Akkus auch den Balancer-Stecker.
2. Wähle den Akku, dann Seite A oder B und die Funktion.
3. Unter „Werte für diesen Start“ kannst du Strom und Spannung mit Minus und Plus ändern. Das gilt nur für diesen einen Vorgang.
4. Tippe auf den Startknopf, lies die Zusammenfassung und bestätige.

**Falscher Akkutyp gewählt?** Passt die Zellspannung nicht zum Akkutyp, startet die App nicht. Könnte es auch ein LiFe oder ein voller LiPo sein, fragt sie nach. Jede Verwechslung erkennt sie nicht: LiPo und Li-Ion haben fast dieselbe Spannung. Am sichersten ist der QR-Code auf dem Akku, denn er öffnet immer das richtige Profil.

**Bei einer bestimmten Menge aufhören?** Schalte unter „Optionen“, „Laden“ die eigene Stoppgrenze ein. Dann gibt es bei „Werte für diesen Start“ das Feld „Stopp bei“. Trage dort zum Beispiel 3300 mAh ein. Die Grenze gilt nur für diesen einen Vorgang. Bleibt das Feld leer, gibt es keine eigene Grenze. Der Stopp klappt nur, solange die App mit dem Ladegerät verbunden ist.

**Welche Funktion?** „Balance-Laden“ ist bei Lithium-Akkus die richtige Wahl. „Lagern“ bringt den Akku auf Lagerspannung, wenn du ihn einige Tage nicht brauchst. „Entladen“ macht ihn leer, lade ihn danach bald wieder.

**NiMH, NiCd und Blei** haben keinen Balancer-Stecker. Die App kann Typ und Zellenzahl deshalb nicht selbst erkennen und fragt vor dem Start nach. Prüfe beides genau.

Beim Laden von NiMH und NiCd stoppt die App den Vorgang, wenn mehr als 1,85 V je Zelle anliegen (bei 6 Zellen 11,1 V), die Spannung plötzlich stark springt oder 130 Prozent der Kapazität geladen sind. Das klappt nur, solange sie mit dem Ladegerät verbunden ist. Bleib deshalb in der Nähe. Nach so einem Stopp trenne den Akku und prüfe Stecker, Kabel und Akku.

## Während des Vorgangs

![Live-Daten beim Laden](images/de-live.webp)

- Du siehst Spannung, Strom, geladene Menge, jede Zelle und den Verlauf. Restzeit und Ladestand sind geschätzt.
- Der rote Knopf „Stopp“ beendet den Vorgang.
- Trennst du die Verbindung, lädt das Ladegerät allein weiter.
- Das Ladegerät hat eigene Grenzen für Zeit und Menge, „Safety Timer“ und „Max Kapazität“ (Englisch „Max. Capacity“). Sie wirken auch ohne Handy. Die App zeigt sie unter „Optionen“, „Ladegerät“, ändern kannst du sie nur am Gerät unter „Funktionseinstellung“ (Englisch „Task Parameters“). Reicht der Safety Timer voraussichtlich nicht, warnt dich die App vor dem Start.

**Zellen laufen auseinander?** Wächst beim Laden oder Lagern der Unterschied zwischen den Zellen um 50 mV (bei LiFe 100 mV), meldet sich die App einmal. Sie stoppt nicht. Sieh dann nach dem Akku und dem Balancer-Stecker. Das klappt nur, solange die App verbunden ist, und ist noch nicht am echten Ladegerät geprüft.

**Innenwiderstand:** Tippe auf „Widerstand messen“, solange nichts läuft. Das dauert etwa 6 Sekunden. Je kleiner der Wert, desto besser. Wichtig ist der Vergleich mit früheren Messungen und zwischen den Zellen. Ist eine Zelle deutlich schlechter als die übrigen, nennt die App sie.

## Meldung aufs Handy

- Ladewurm meldet, wenn ein Vorgang fertig ist, ein Fehler auftritt oder die Verbindung länger weg ist.
- Erlaube dafür Meldungen unter „Optionen“, „Meldungen“.
- **Erinnerung zum Nachsehen:** Dort kannst du auch einschalten, dass sich die App alle 5, 15 oder 30 Minuten mit Spannung, Strom und Menge meldet, solange etwas läuft.
- **Wichtig bei Samsung:** Tippe dort auf „App-Einstellungen öffnen“, dann auf „Akku“, und wähle „Nicht eingeschränkt“. Sonst kann Android die App im Hintergrund beenden.

## Akkus sichern und übertragen

- „Akkus exportieren“ speichert alle Akkus als Textdatei. Du kannst sie mit jedem Texteditor ändern.
- „Akkus importieren“ zeigt zuerst, was in der Datei steht. Vorhandene Akkus ersetzt die App erst, wenn du zustimmst.
- Exportiere ab und zu. Wenn du die App löschst, sind auch die Akkus weg.

## Updates

Die App sucht selbst nach neuen Versionen. Unter „Optionen“ kannst du auch sofort suchen oder die Suche abschalten. Deine Akkus bleiben bei einem Update erhalten.

## Häufige Probleme

| Problem | Lösung |
|---|---|
| Kein Ladegerät gefunden | Bluetooth einschalten, SkyRC-App schließen, näher herangehen. |
| Verbunden, aber keine Daten | USB-Kabel zwischen Ladegerät und PC abziehen. |
| Das Ladegerät reagiert nicht auf seine eigenen Tasten | Solange die App verbunden ist, ist es gesperrt. Tippe in der App auf „Trennen“ oder schalte unter „Optionen“, „Ladegerät“ die Freigabe der Tasten ein. Das Bluetooth-Symbol am Ladegerät wechselt dann ständig zwischen Rot und Blau, das ist normal. |
| Der Gerätecode passt nicht | Der richtige Code steht jetzt auf dem Display des Ladegeräts. |
| Balancer-Stecker versetzt oder ohne Kontakt | Stecker abziehen und gerade wieder einstecken, das schwarze Kabel an die Minus-Seite. |
| Kein LiPo-Start, weil die Seite noch auf NiMH, NiCd oder Pb steht | Das Ladegerät misst dann keine Zellen. Tippe beim Akku auf „Seite A auf LiPo umstellen“, danach startest du wie gewohnt. |
| Akkutyp oder Zellenzahl passen nicht | Akkuprofil mit dem Aufdruck vergleichen. Nicht einfach ändern, bis es startet. |
| Keine Meldung aufs Handy | Meldungen erlauben und bei „Akku“ „Nicht eingeschränkt“ wählen. |
| Etwas anderes | In den Optionen unter „Ladegerät“ das Verbindungsprotokoll öffnen und kopieren. Bluetooth-Adresse und Gerätecode stehen nicht darin. |

## Datenblatt: Akkutypen

Alle Spannungen gelten je Zelle. **Der Aufdruck oder das Datenblatt deines Akkus geht immer vor.** 1 C ist der Strom, der so groß ist wie die Kapazität: bei 2200 mAh also 2,2 A. Auf dem Handy kannst du die Tabelle zur Seite schieben.

| Akkutyp | Nennspannung | Voll geladen | Lagern | Entladen bis | Vorschlag der App | Ladestrom höchstens | Zellen |
|---|---|---|---|---|---|---|---|
| LiPo | 3,7 V | 4,20 V | 3,80 V | 3,30 V | 1 C | 1 C | 1 bis 6 |
| LiHV | 3,8 V | 4,35 V | 3,85 V | 3,40 V | 1 C | 1 C | 1 bis 6 |
| LiIon | 3,6 V | 4,10 V | 3,70 V | 3,20 V | 1 C | 1 C | 1 bis 6 |
| LiFe | 3,3 V | 3,65 V | 3,30 V | 2,90 V | 1 C | 4 C | 1 bis 6 |
| NiMH | 1,2 V | Delta-Peak | keine | 0,90 V | 1 C | 2 C | 4 bis 15 |
| NiCd | 1,2 V | Delta-Peak | keine | 0,90 V | 1 C | 2 C | 4 bis 15 |
| Pb | 2,0 V | 2,40 V | keine | 1,90 V | 0,2 C | 0,4 C | 3, 6 oder 12 |

- **Entladen bis** ist der Wert, den die App benutzt. SkyRC nennt diese Bereiche: LiPo 3,0 bis 3,4 V, LiHV 3,1 bis 3,5 V, LiIon 2,9 bis 3,3 V, LiFe 2,6 bis 3,0 V, NiMH und NiCd 0,6 bis 1,0 V, Pb 1,8 bis 2,0 V.
- **Delta-Peak:** NiMH und NiCd sind voll, wenn die Spannung wieder etwas sinkt, hier um 6 mV je Zelle. Beim Laden steigt sie laut SkyRC auf höchstens 1,5 V je Zelle.
- **NiMH:** Panasonic empfiehlt zum Schnellladen 0,5 bis 1 C.
- **Pb:** Power-Sonic nennt höchstens 0,3 C, SkyRC 0,4 C. Nimm im Zweifel den kleineren Wert.

## Datenblatt: SkyRC D200neo

| Angabe | Wert laut Hersteller |
|---|---|
| Ladestrom je Seite | 0,1 bis 20 A |
| Entladestrom je Seite | 0,1 bis 2 A |
| Ladeleistung am Stromnetz | zusammen höchstens 200 W |
| Ladeleistung an Gleichstrom | höchstens 400 W je Seite, zusammen 800 W |
| Entladeleistung am Hauptstecker | 10 W, dadurch ist der Strom oft kleiner als eingestellt |
| Entladeleistung am Balancer | höchstens 37 W |
| Balancer-Strom | höchstens 1,5 A |
| Netzspannung | 100 bis 240 V |
| Gleichspannung am Eingang | 10 bis 30 V, höchstens 35 A |
| USB-C-Ausgang | USB-PD bis 20 W, QC 3.0 bis 18 W, arbeitet ohne App |
| Zellen | Lithium 1 bis 6, NiMH und NiCd 4 bis 15, Pb 3, 6 oder 12 |
| Betrieb | 0 bis 40 °C |
| Größe und Gewicht | 116 × 110 × 79 mm, 602 g |

**Nur am Gerät, nicht in der App:** Parallel-Laden bis 35 A, externe Entladung, Netzteilbetrieb, Re-Peak, Zyklus, AGM- und Kaltladen.

**Quellen:** SkyRC-Anleitung zum Modell 100196 (V63, Seiten 5 bis 7, 11 und 20), Panasonic Ni-MH Handbook, Power-Sonic Technical Manual, Analog Devices zum LTC4010 (Spannungsgrenze bei NiMH und NiCd). Die Vorschläge der App für den Ladestrom sind eigene, vorsichtige Werte innerhalb dieser Grenzen.
