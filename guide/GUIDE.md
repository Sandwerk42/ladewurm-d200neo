# Ladewurm: Guide

[Deutsch](ANLEITUNG.md) · [Back to the project page](../README.md)

## Safety

- Never leave batteries alone while charging or discharging, even with phone notifications turned on.
- Charge on a fireproof surface. Do not use swollen, damaged or hot batteries.
- After every start, compare battery type, cell count and current with the charger's display.
- What is printed on the battery or in its data sheet always comes first.
- Ladewurm is an unofficial test version. "About Ladewurm" in the options lists what has been checked on a real charger.

## Install and connect

![Start page before connecting](images/en-connect.webp)

1. Download ladewurm.apk from the project page to your Android phone and open it. The first time, Android asks whether you want to allow apps from this source.
2. The app starts in English. You can switch to German in the options.
3. Turn on the charger. Close the SkyRC app and unplug the USB cable to the PC, otherwise Ladewurm gets no data.
4. Tap "Connect", allow Bluetooth and choose your charger.
5. Enter the four-digit device code. If you do not know it, enter any number: the charger then shows the correct code on its display.

## Add a battery

![Form for a new battery](images/en-form.webp)

1. Open "Batteries" and tap "Add battery".
2. Enter name, battery type, cell count and capacity. You find them on the battery.
3. The app suggests a charge current. If the battery shows a lower value, use that one.
4. You can leave the storage charge current empty. The normal charge current is used then.

## Sort and delete batteries

![Delete button next to a battery](images/en-list.webp)

- **Sort:** Press and hold a battery, then drag it up or down.
- **Delete:** Swipe a battery sideways and tap "Delete". "Undo" brings it back for a few seconds.
- A battery that is in use cannot be deleted.

## Use the QR code

![QR code of a battery](images/en-qr.webp)

- Every battery has a QR code. Open it with "QR code" on the battery page. There you can print it or save it as an image.
- Several at once: Tap "Print QR codes" under "Batteries" and choose the batteries.
- For small batteries, set the size between 10 and 60 mm and turn off the text below. Print at 100 percent, without "Fit to page", and make a test print first.
- Stick the code on the battery. Later, tap "Scan" and point the camera at it. The battery opens by itself.
- The code only holds the battery's values. That is why it also works on another phone with Ladewurm.

**Changed a battery, new code needed?** Not on your phone. Ladewurm recognises the battery by the old label and uses your current values.

The printed code still holds the values from the day you printed it. If a phone does not know the battery yet, or you deleted it there, Ladewurm adds it again with these old values. So print a new label if you changed battery type, cell count, capacity or currents and also use the code on other phones. Then throw the old one away.

**Already have stickers from the SkyRC app?** You can keep using them. Scan the sticker with Ladewurm and choose the matching battery once. After that, the sticker opens this battery.

- The SkyRC sticker only holds a serial number, no battery data. Ladewurm remembers on your phone which battery it belongs to. On a new phone, import your batteries first, then it works there too.
- A battery can have several SkyRC stickers. But each sticker opens only one battery.
- Linked to the wrong one? Open the battery, tap "QR code" and then "Unlink" next to the serial number.

## Charge, store and discharge

![Battery with side and function selected](images/en-use.webp)

1. Connect the battery: the main plug and, for lithium batteries, the balance plug too.
2. Choose the battery, then side A or B and the function.
3. Under "Values for this start" you can change current and voltage with minus and plus. This applies to that one run only.
4. Tap the start button, read the summary and confirm.

**Wrong battery type selected?** If the cell voltage cannot belong to the battery type, the app does not start. If it could also be a LiFe or a full LiPo, it asks you first. It cannot detect every mix-up: LiPo and Li-Ion have almost the same voltage. The QR code on the battery is the safest way, because it always opens the right profile.

**Stop at a certain amount?** Turn on your own stop limit under "Options", "Charge". "Values for this start" then shows the field "Stop at". Enter 3300 mAh there, for example. The limit applies to that one run only. If you leave the field empty, there is no limit of your own. The stop only works while the app is connected to the charger.

**Which function?** "Balance charge" is the right choice for lithium batteries. "Storage" brings the battery to storage voltage when you will not use it for a few days. "Discharge" empties it, so charge it again soon.

**NiMH, NiCd and lead batteries** have no balance plug. The app cannot detect type and cell count by itself and asks you before the start. Check both carefully.

When charging NiMH and NiCd, the app stops the run if there is more than 1.85 V per cell (11.1 V for 6 cells), if the voltage suddenly jumps, or once 130 percent of the capacity has been charged. This only works while it is connected to the charger, so stay nearby. After such a stop, disconnect the battery and check plugs, cables and battery.

## During a run

![Live data while charging](images/en-live.webp)

- You see voltage, current, charged amount, each cell and the history. Time left and charge level are estimates.
- The red "Stop" button ends the run.
- If you disconnect, the charger carries on by itself.
- The charger has its own limits for time and amount, "Safety Timer" and "Max. Capacity". They also work without the phone. The app shows them under "Options", "Charger". You can only change them on the charger under "Task Parameters". If the Safety Timer will probably be too short, the app warns you before the start.

**Cells drifting apart?** If the difference between the cells grows by 50 mV (100 mV for LiFe) during a charge or storage run, the app notifies you once. It does not stop the run. Check the battery and the balance plug. This only works while the app is connected and has not been checked on a real charger yet.

**Internal resistance:** Tap "Measure resistance" while nothing is running. It takes about 6 seconds. Lower is better. What matters is the comparison with earlier measurements and between the cells. If one cell is clearly worse than the rest, the app names it.

## Phone notifications

- Ladewurm tells you when a run has finished, an error occurs or the connection is lost for a while.
- Allow notifications under "Options", "Notifications" for this.
- **Reminder to check:** There you can also have the app notify you every 5, 15 or 30 minutes with voltage, current and amount while something is running.
- **Important on Samsung phones:** Tap "Open app settings" there, then "Battery", and choose "Unrestricted". Otherwise Android may close the app in the background.

## Back up and transfer batteries

- "Export batteries" saves all batteries as a text file. You can change it with any text editor.
- "Import batteries" first shows what is in the file. The app replaces existing batteries only if you agree.
- Export from time to time. If you uninstall the app, the batteries are gone too.

## Updates

The app looks for new versions by itself. In the options you can also search right away or turn this off. Your batteries are kept during an update.

## Common problems

| Problem | Solution |
|---|---|
| No charger found | Turn on Bluetooth, close the SkyRC app, move closer. |
| Connected, but no data | Unplug the USB cable between charger and PC. |
| The charger does not react to its own buttons | It is locked while the app is connected. Tap "Disconnect" in the app, or turn on releasing the buttons under "Options", "Charger". The Bluetooth symbol on the charger then keeps changing between red and blue. That is normal. |
| The device code does not match | The correct code is now on the charger's display. |
| Balance plug shifted or without contact | Unplug it and plug it back in straight, with the black wire on the minus side. |
| A LiPo does not start because the side is still set to NiMH, NiCd or Pb | The charger does not measure cells then. Tap "Switch side A to LiPo" on the battery page, then start as usual. |
| Battery type or cell count does not match | Compare the battery profile with the label. Do not just change it until it starts. |
| No phone notification | Allow notifications and choose "Unrestricted" under "Battery". |
| Something else | Open the connection log under "Charger" in the options and copy it. It does not contain the Bluetooth address or the device code. |

## Data sheet: battery types

All voltages are per cell. **The label or data sheet of your battery always comes first.** 1 C is the current that equals the capacity: 2.2 A for 2200 mAh. On a phone you can slide the table sideways.

| Battery type | Nominal | Fully charged | Storage | Discharge to | App suggestion | Charge current at most | Cells |
|---|---|---|---|---|---|---|---|
| LiPo | 3.7 V | 4.20 V | 3.80 V | 3.30 V | 1 C | 1 C | 1 to 6 |
| LiHV | 3.8 V | 4.35 V | 3.85 V | 3.40 V | 1 C | 1 C | 1 to 6 |
| LiIon | 3.6 V | 4.10 V | 3.70 V | 3.20 V | 1 C | 1 C | 1 to 6 |
| LiFe | 3.3 V | 3.65 V | 3.30 V | 2.90 V | 1 C | 4 C | 1 to 6 |
| NiMH | 1.2 V | Delta peak | none | 0.90 V | 1 C | 2 C | 4 to 15 |
| NiCd | 1.2 V | Delta peak | none | 0.90 V | 1 C | 2 C | 4 to 15 |
| Pb | 2.0 V | 2.40 V | none | 1.90 V | 0.2 C | 0.4 C | 3, 6 or 12 |

- **Discharge to** is the value the app uses. SkyRC gives these ranges: LiPo 3.0 to 3.4 V, LiHV 3.1 to 3.5 V, LiIon 2.9 to 3.3 V, LiFe 2.6 to 3.0 V, NiMH and NiCd 0.6 to 1.0 V, Pb 1.8 to 2.0 V.
- **Delta peak:** NiMH and NiCd are full when the voltage starts to drop again, here by 6 mV per cell. According to SkyRC it rises to 1.5 V per cell at most while charging.
- **NiMH:** Panasonic recommends 0.5 to 1 C for rapid charging.
- **Pb:** Power-Sonic gives 0.3 C at most, SkyRC 0.4 C. When in doubt, use the lower value.

## Data sheet: SkyRC D200neo

| Item | Manufacturer's value |
|---|---|
| Charge current per side | 0.1 to 20 A |
| Discharge current per side | 0.1 to 2 A |
| Charge power on mains | 200 W at most in total |
| Charge power on DC | 400 W at most per side, 800 W in total |
| Discharge power at the main plug | 10 W, so the current is often lower than set |
| Discharge power at the balance port | 37 W at most |
| Balance current | 1.5 A at most |
| Mains voltage | 100 to 240 V |
| DC input voltage | 10 to 30 V, 35 A at most |
| USB-C output | USB PD up to 20 W, QC 3.0 up to 18 W, works without the app |
| Cells | Lithium 1 to 6, NiMH and NiCd 4 to 15, Pb 3, 6 or 12 |
| Operating temperature | 0 to 40 °C |
| Size and weight | 116 × 110 × 79 mm, 602 g |

**Only on the charger, not in the app:** parallel charging up to 35 A, external discharge, power supply mode, re-peak, cycle, AGM and cold charge.

**Sources:** SkyRC manual for model 100196 (V63, pages 5 to 7, 11 and 20), Panasonic Ni-MH Handbook, Power-Sonic Technical Manual, Analog Devices on the LTC4010 (voltage limit for NiMH and NiCd). The app's charge current suggestions are our own cautious values within these limits.
