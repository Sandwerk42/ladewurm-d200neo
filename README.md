# Ladewurm

**Unofficial battery app for the SkyRC D200neo** · [Guide](guide/GUIDE.md) ([PDF](guide/Ladewurm-Guide.pdf)) · [What is new](CHANGELOG.md) · [Deutsch](#deutsch)

An Android app that controls the SkyRC D200neo charger over Bluetooth. You add each battery once and get one QR code for it. You pick the side and the function when you start.

> **Safety:** Use at your own risk. Never leave batteries unattended while charging, and check battery type, cell count and current on the charger's display before every start. Ladewurm is not a SkyRC product.

## Test version

This app is still being tested. Tested with: **SkyRC D200neo, model 100196, hardware 1.00, firmware 3.26**. Other devices and versions have not been checked. You find your version on the charger under "System Info".

| Function | Checked on a real charger |
|---|---|
| Connecting, live data | yes |
| Balance charge on side A, start and stop | yes |
| Balance charge on side B, start and stop | yes |
| Balance charge on both sides at the same time (LiPo 3S) | yes |
| Own stop limit (100 mAh), on side A and B | yes |
| Charge without balancing | not yet |
| Storage on side B, start | yes |
| Discharge on side A (NiMH 6 cells, 1 A, down to 1.00 V per cell), ended by itself | yes |
| Charge on side A (NiMH 6 cells, 1.5 A), ended by itself | yes |
| Discharging other battery types, charging NiCd and Pb | not yet |
| Balance charge with a lowered target voltage (LiIon 2S and LiPo 3S at 5 A, 4.00 V per cell), ended by itself | yes |
| Time left | two charges, 4 minutes and 1 minute off near the start |
| Phone notification during a run and after a stop | yes, also with the screen off |
| Reminder after 5 minutes, with both sides running | yes |
| Other phone notifications, charge level | not yet |
| Printing QR codes from 10 mm (inkjet, plain paper) and scanning them | yes |
| Switching side A from NiMH to a lithium battery (LiIon 2S, LiPo 3S) | yes |
| Voltage stop for NiMH and NiCd, warnings about cells drifting apart and a weak cell | not yet on a real charger |
| Warning before the start if the Safety Timer is too short | yes |
| Showing the charger's own limits | yes |
| Message if the balance plug is offset or has poor contact, side A, before a start | yes |
| Using the buttons on the charger while connected, also to stop and restart side A during a run | yes |
| Sorting and deleting batteries, saving QR codes as an image, using SkyRC stickers | not yet on a real phone |
| Resistance measurement on side A | yes |
| Complete charge, then storage, on side A and B | yes |

## Install

Download [ladewurm.apk](https://github.com/Sandwerk42/ladewurm-d200neo/raw/main/download/ladewurm.apk) to your Android phone and open it. After that the app finds new versions itself.

Your batteries, device code and history stay on the phone. The app only goes online to look for updates on this page. You can turn that off in the options. You can export your batteries to a text file, edit it and import it again. The app is in English, German can be selected in the options.

## Build

`build.sh` lists the tools it needs. Signing needs your own key in `signatur/`, which is not part of this repository. The guide in `guide/` ends up in the app through `build-guide.js`, and as PDF through `build-guide-pdf.js`. Tests: `node --test tests/*.test.js` and `tests/run-watch.sh`

## Sources and thanks

Ladewurm would not exist without these open projects:

| Project | What Ladewurm uses from it | License |
|---|---|---|
| [ha-skyrc](https://github.com/lightheaded/ha-skyrc) | The description of the Bluetooth commands and replies (`PROTOCOL.md`), made for the Q200neo | MIT |
| [SkyCharger](https://github.com/sidhantgoel/SkyCharger) | Meaning of the error codes, device data and the voltage table for the estimated charge level | MIT |
| [pyskyrc](https://pypi.org/project/pyskyrc/) | Start commands for NiMH, NiCd and Pb, and examples for the tests | MIT |
| [ha-skyrc-q200neo](https://github.com/stefanconea/ha-skyrc-q200neo) | Only the command that releases the buttons, found on the Q200neo | none stated |
| [ChargerDash](https://github.com/RobWiersma/ChargerDash) | Only the idea to warn about cells drifting apart and weak cells | MIT |
| [SITREP91](https://github.com/littlecitylabs/sitrep91) | Only the idea to compare the Safety Timer with current and capacity | MIT |
| [jsQR](https://github.com/cozmo/jsQR) | Reads the QR codes, included unchanged | Apache 2.0 |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | Creates the QR codes, included unchanged | MIT |

The program code of the first six projects is not included. Battery limits come from the sources named at the end of the [guide](guide/GUIDE.md). None of these projects is responsible for Ladewurm.

## License

[MIT](LICENSE). The license texts of the projects whose work is used are in [`lib/`](lib) and in the app under "About Ladewurm".

---

## Deutsch

**Inoffizielle Akku-App für das SkyRC D200neo** · [Anleitung](guide/ANLEITUNG.md) ([PDF](guide/Ladewurm-Anleitung.pdf)) · [Was ist neu](CHANGELOG.md#deutsch)

Android-App, die das Ladegerät SkyRC D200neo per Bluetooth steuert. Jeder Akku wird einmal angelegt und bekommt einen QR-Code. Seite und Funktion wählt man beim Start.

> **Sicherheit:** Benutzung auf eigene Gefahr. Lass Akkus beim Laden nie unbeaufsichtigt und prüfe vor jedem Start Akkutyp, Zellenzahl und Strom am Display des Ladegeräts. Ladewurm ist kein Produkt von SkyRC.

### Testversion

Die App wird noch getestet, und zwar mit: **SkyRC D200neo, Modell 100196, Hardware 1.00, Firmware 3.26**. Andere Geräte und Versionen sind nicht geprüft. Deine Version steht am Ladegerät unter „System Info“.

| Funktion | Am echten Ladegerät geprüft |
|---|---|
| Verbinden, Live-Daten | ja |
| Balance-Laden auf Seite A, Start und Stopp | ja |
| Balance-Laden auf Seite B, Start und Stopp | ja |
| Balance-Laden auf beiden Seiten gleichzeitig (LiPo 3S) | ja |
| Eigene Stoppgrenze (100 mAh), auf Seite A und B | ja |
| Laden ohne Balance | noch nicht |
| Lagern auf Seite B, Start | ja |
| Entladen auf Seite A (NiMH 6 Zellen, 1 A, bis 1,00 V je Zelle), von selbst beendet | ja |
| Laden auf Seite A (NiMH 6 Zellen, 1,5 A), von selbst beendet | ja |
| Andere Akkutypen entladen, NiCd und Pb laden | noch nicht |
| Balance-Laden mit gesenkter Zielspannung (LiIon 2S und LiPo 3S mit 5 A, 4,00 V je Zelle), von selbst beendet | ja |
| Restzeit | zwei Ladevorgänge, am Anfang etwa 4 Minuten und 1 Minute daneben |
| Meldung aufs Handy während des Vorgangs und nach einem Stopp | ja, auch bei dunklem Bildschirm |
| Erinnerung nach 5 Minuten, beide Seiten laufen | ja |
| Andere Meldungen aufs Handy, Ladestand | noch nicht |
| QR-Codes ab 10 mm drucken (Tintenstrahl, normales Papier) und scannen | ja |
| Seite A von NiMH auf einen Lithium-Akku umstellen (LiIon 2S, LiPo 3S) | ja |
| Spannungsstopp bei NiMH und NiCd, Warnung bei auseinanderlaufenden Zellen und schwacher Zelle | noch nicht am echten Ladegerät |
| Warnung vor dem Start bei zu kurzem Safety Timer | ja |
| Anzeige der eigenen Grenzen des Ladegeräts | ja |
| Hinweis bei versetztem Balancer-Stecker oder schlechtem Kontakt, Seite A, vor dem Start | ja |
| Tasten am Ladegerät trotz Verbindung benutzen, auch um Seite A zu stoppen und neu zu starten | ja |
| Akkus sortieren und löschen, QR-Codes als Bild speichern, SkyRC-Aufkleber mitbenutzen | noch nicht auf einem echten Handy |
| Widerstand messen auf Seite A | ja |
| Vollständig laden, danach lagern, auf Seite A und B | ja |

**Installieren:** [ladewurm.apk](https://github.com/Sandwerk42/ladewurm-d200neo/raw/main/download/ladewurm.apk) auf das Android-Handy laden und öffnen. Danach findet die App neue Versionen selbst. Die App startet auf Englisch, Deutsch lässt sich in den Optionen einstellen.

Akkus, Gerätecode und Verlauf bleiben auf dem Handy. Ins Internet geht die App nur, um auf dieser Seite nach Updates zu suchen. Das lässt sich in den Optionen abschalten. Die Akkus kannst du als Textdatei exportieren, bearbeiten und wieder importieren.

### Quellen und Dank

Ohne diese offenen Projekte gäbe es Ladewurm nicht:

| Projekt | Was Ladewurm davon nutzt | Lizenz |
|---|---|---|
| [ha-skyrc](https://github.com/lightheaded/ha-skyrc) | Die Beschreibung der Bluetooth-Befehle und Antworten (`PROTOCOL.md`), erstellt für den Q200neo | MIT |
| [SkyCharger](https://github.com/sidhantgoel/SkyCharger) | Bedeutung der Fehlercodes, Gerätedaten und die Spannungstabelle für den geschätzten Ladestand | MIT |
| [pyskyrc](https://pypi.org/project/pyskyrc/) | Startbefehle für NiMH, NiCd und Pb und Beispiele für die Tests | MIT |
| [ha-skyrc-q200neo](https://github.com/stefanconea/ha-skyrc-q200neo) | Nur den Befehl zum Freigeben der Tasten, gefunden am Q200neo | keine angegeben |
| [ChargerDash](https://github.com/RobWiersma/ChargerDash) | Nur die Idee, vor auseinanderlaufenden und schwachen Zellen zu warnen | MIT |
| [SITREP91](https://github.com/littlecitylabs/sitrep91) | Nur die Idee, den Safety Timer mit Strom und Kapazität zu vergleichen | MIT |
| [jsQR](https://github.com/cozmo/jsQR) | Liest die QR-Codes, unverändert eingebaut | Apache 2.0 |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | Erzeugt die QR-Codes, unverändert eingebaut | MIT |

Der Programmcode der ersten sechs Projekte ist nicht enthalten. Die Grenzwerte der Akkus stammen aus den Quellen am Ende der [Anleitung](guide/ANLEITUNG.md). Keines dieser Projekte ist für Ladewurm verantwortlich.

### Lizenz

[MIT](LICENSE). Die Lizenztexte der Projekte, deren Arbeit genutzt wird, liegen in [`lib/`](lib) und stehen in der App unter „Über Ladewurm“.
