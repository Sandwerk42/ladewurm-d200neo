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
| Balance charge on side B, start | yes |
| Charge without balancing | not yet |
| Storage on side B, start | yes |
| Discharge | not yet |
| NiMH, NiCd and Pb | not yet |
| Phone notifications, time left and charge level | not yet |
| Printing QR codes from 10 mm (inkjet, plain paper) and scanning them | yes |
| Sorting and deleting batteries, saving QR codes as an image, using SkyRC stickers | not yet on a real phone |
| Resistance measurement on side A | yes |
| Complete charge, then storage, on side A and B | yes |

## Install

Download [ladewurm.apk](https://github.com/Sandwerk42/ladewurm-d200neo/raw/main/download/ladewurm.apk) to your Android phone and open it. After that the app finds new versions itself.

Your batteries, device code and history stay on the phone. The app only goes online to look for updates on this page. You can turn that off in the options. You can export your batteries to a text file, edit it and import it again. The app is in English, German can be selected in the options.

## Build

`build.sh` lists the tools it needs. Signing needs your own key in `signatur/`, which is not part of this repository. The guide in `guide/` ends up in the app through `build-guide.js`, and as PDF through `build-guide-pdf.js`. Tests: `node --test tests/*.test.js` and `tests/run-watch.sh`

## License

[MIT](LICENSE). Included libraries: jsQR (Apache 2.0, see `lib/jsqr-LICENSE`) and qrcode-generator (MIT, notice in `assets/qrcode.js`).

The Bluetooth protocol is based on the documentation of [ha-skyrc](https://github.com/lightheaded/ha-skyrc), [pyskyrc](https://pypi.org/project/pyskyrc/) and [SkyCharger](https://github.com/sidhantgoel/SkyCharger), all under the MIT license. Thank you!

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
| Balance-Laden auf Seite B, Start | ja |
| Laden ohne Balance | noch nicht |
| Lagern auf Seite B, Start | ja |
| Entladen | noch nicht |
| NiMH, NiCd und Pb | noch nicht |
| Meldung aufs Handy, Restzeit und Ladestand | noch nicht |
| QR-Codes ab 10 mm drucken (Tintenstrahl, normales Papier) und scannen | ja |
| Akkus sortieren und löschen, QR-Codes als Bild speichern, SkyRC-Aufkleber mitbenutzen | noch nicht auf einem echten Handy |
| Widerstand messen auf Seite A | ja |
| Vollständig laden, danach lagern, auf Seite A und B | ja |

**Installieren:** [ladewurm.apk](https://github.com/Sandwerk42/ladewurm-d200neo/raw/main/download/ladewurm.apk) auf das Android-Handy laden und öffnen. Danach findet die App neue Versionen selbst. Die App startet auf Englisch, Deutsch lässt sich in den Optionen einstellen.

Akkus, Gerätecode und Verlauf bleiben auf dem Handy. Ins Internet geht die App nur, um auf dieser Seite nach Updates zu suchen. Das lässt sich in den Optionen abschalten. Die Akkus kannst du als Textdatei exportieren, bearbeiten und wieder importieren.
