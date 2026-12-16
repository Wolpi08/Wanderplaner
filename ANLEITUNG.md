# Wanderplaner – Anleitung

Wanderungen am PC planen und auf die Garmin übertragen. Kostenlos, ohne Konto und ohne Abo.

## Installieren (Pop!_OS 24.04)

1. Die Datei `wanderplaner_0.2.0_amd64.deb` herunterladen (landet meist im Ordner *Downloads*).
2. Ein Terminal öffnen (Super-Taste, „Terminal“ tippen) und diesen Befehl einfügen:

   ```bash
   sudo apt install ~/Downloads/wanderplaner_0.2.0_amd64.deb
   ```

3. Fertig: **Wanderplaner** erscheint im Anwendungsmenü.

Eine neue Version wird genauso installiert, deine Touren bleiben erhalten.

## Die ersten Schritte

1. **In die Karte klicken** setzt den Start. Jeder weitere Klick setzt das nächste Ziel; die Route folgt den Wanderwegen.
2. **Punkte verschieben:** Punkt mit der Maus ziehen. **Klick auf einen Punkt:** Namen vergeben (erscheint auf der Garmin), „Luftlinie“ für weglose Stücke, Punkt löschen.
3. **Klick auf die Linie** fügt einen Zwischenpunkt ein, z. B. um eine andere Variante zu erzwingen.
4. Rechts **Datum und Startzeit** eintragen. Dann siehst du Ankunftszeiten, Sonnenuntergang, spätesten Start und Umkehrzeit.
5. Reiter **Wetter**: Wetter am Start, am Gipfel und am Ziel jeweils zur geplanten Uhrzeit. Darunter der „Bester Tag“-Vergleich für die nächsten 16 Tage.
6. Reiter **Ausrüstung**: Packliste mit Vorschlägen samt Begründung, Wasserbedarf, Rucksackgewicht. „Inventar bearbeiten“ = deine eigene Ausrüstung mit Gewichten.
7. Reiter **Garmin**: Uhr per USB anschließen, „Uhr suchen“, „An Uhr senden“. Nach dem Abstecken ist die Tour unter *Navigation → Kurse* zu finden.

Tipps:

- **⤓ GPX öffnen** lädt Touren von Tourenportalen (Alpenvereinaktiv, Bergfex usw.) und rechnet Zeit, Wetter und Packliste dafür aus.
- Unter **⚙️ Tempo, Pausen & Wegwahl** stellst du dein Gehtempo ein und wie schwierig die Wege sein dürfen (T1–T6, Klettersteige).
- **Strg+Z** macht den letzten Schritt rückgängig.
- Rechte Maustaste gedrückt halten und ziehen kippt bzw. dreht die Karte (besonders schön mit „3D“).

## Neu in Version 0.2

- **Mehrtagestouren:** Klick auf eine Hütte in der Karte → „🛏️ Hier übernachten“, oder Klick auf einen Zwischenpunkt → „Übernachtung hier?“
  (Hütte, Winterraum oder Biwak). Jeder Tag bekommt eigene Startzeit, Zeitplan, Wetter und auf der Uhr einen eigenen Kurs („Name T1“, „T2“ …).
- **Hangneigung:** Häkchen „Hangneigung“ in der Karte färbt Gelände über 30° ein (gelb, orange, rot, lila). Unter dem Höhenprofil kannst du auf „Hangneigung“ umschalten.
- **Lawinenlage:** Im Reiter „Wetter“ steht der aktuelle Lagebericht für deine Route (Bayern, Österreich, Südtirol, Schweiz …) mit Gefahrenstufe, Lawinenproblemen und Text.
- **Gletscher & Klettersteige:** werden auf der Route farbig hervorgehoben (Gletscher eisblau, Klettersteig grün). Unter „Besondere Abschnitte“ stehen Länge, Schwierigkeit und Tipps.
- **Mein Tempo:** „⚙️ Tempo, Pausen & Wegwahl“ → „📈 Tempo aus meinen Garmin-Aufzeichnungen lernen“. Die App liest deine Aufzeichnungen von der Uhr
  (oder .fit/.gpx-Dateien) und berechnet, wie schnell du im Vergleich zur Norm gehst und wie viel Pause du machst.
- **Ausrüstung:** deine Teile sind im Inventar (Gaskocher, Steigeisen, Pickel, Schneeschuhe, LVS, Sonde, Schaufel, Isomatte, Schlafsack, Gletscherbrille …).
  Der Kocher kommt mit Gas-Empfehlung je nach Temperatur, der Schlafsack nach Nachttemperatur.
- **Proviant:** Kalorienverbrauch, Snack-Zeiten, Gipfel-Brotzeit oder Einkehr, Verpflegung bei Selbstversorgung – mit Gewicht im Rucksack.

## Woher die Daten kommen (alles kostenlos)

| Was | Quelle |
|---|---|
| Karten | OpenTopoMap, basemap.at (Österreich), BKG TopPlusOpen (Deutschland), Sentinel-2 (Satellit) |
| Wanderwege & Schwierigkeit | OpenStreetMap über BRouter (brouter.de) und Waymarked Trails |
| Höhen | Mapzen Terrain Tiles: Österreich 10 m, Deutschland ~30 m |
| Hütten, Gipfel, Wasser | OpenStreetMap (Overpass) |
| Wetter & Klima | Open-Meteo (DWD, ECMWF u. a.) |
| Lawinenlagebericht | Lawinenwarndienste der EAWS (LWD Bayern, Österreich, Euregio, SLF …) |
| Hangneigung | selbst berechnet aus den Höhendaten |
| Gehzeit | DIN 33466 / Alpenverein: 4 km/h, 300 Hm/h bergauf, 500 Hm/h bergab |

Bereits angesehene Kartengebiete werden gespeichert und funktionieren auch ohne Internet. Routing, Wetter und Hüttensuche brauchen eine Verbindung.

## Wo meine Daten liegen

- Touren, Ausrüstung, Einstellungen: `~/.config/Wanderplaner/daten/` (normale JSON-Dateien, gut zum Sichern)
- Zwischenspeicher für Karten: `~/.cache/wanderplaner/` (darf jederzeit gelöscht werden)

## Deinstallieren

```bash
sudo apt remove wanderplaner
```

## Grenzen (ehrlich gesagt)

- Zeiten, Wetter und Vorschläge sind Planungshilfen, keine Garantie. Vor Ort selbst entscheiden.
- Hütten-Öffnungszeiten aus OpenStreetMap sind nicht immer aktuell: vorher bei der Hütte nachfragen.
- Hangneigung aus 10–30-m-Höhendaten: kleine Steilstufen und Rinnen werden unterschätzt. Nur zur groben Orientierung – vor Ort selbst beurteilen.
- Den Lawinenlagebericht gibt es nur im Winterhalbjahr und jeweils für heute/morgen.
