# Wanderplaner – Anleitung

Wanderungen am PC planen und auf die Garmin übertragen. Kostenlos, ohne Konto und ohne Abo.

## Installieren (Pop!_OS 24.04)

1. Die Datei `wanderplaner_0.1.0_amd64.deb` herunterladen (landet meist im Ordner *Downloads*).
2. Ein Terminal öffnen (Super-Taste, „Terminal“ tippen) und diesen Befehl einfügen:

   ```bash
   sudo apt install ~/Downloads/wanderplaner_0.1.0_amd64.deb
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

## Woher die Daten kommen (alles kostenlos)

| Was | Quelle |
|---|---|
| Karten | OpenTopoMap, basemap.at (Österreich), BKG TopPlusOpen (Deutschland), Sentinel-2 (Satellit) |
| Wanderwege & Schwierigkeit | OpenStreetMap über BRouter (brouter.de) und Waymarked Trails |
| Höhen | Mapzen Terrain Tiles: Österreich 10 m, Deutschland ~30 m |
| Hütten, Gipfel, Wasser | OpenStreetMap (Overpass) |
| Wetter & Klima | Open-Meteo (DWD, ECMWF u. a.) |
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
- Lawinenlage ist (noch) nicht eingebaut.
