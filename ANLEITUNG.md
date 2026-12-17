# Wanderplaner – Anleitung

Wanderungen am PC planen und über Garmin Connect auf die Uhr übertragen. Kostenlos, ohne Konto und ohne Abo. Für Windows, Mac und Linux.

*English: [GUIDE.md](GUIDE.md)*

## Installieren

Die Dateien für alle Systeme gibt es auf der GitHub-Seite unter **Releases**. Ausführlich mit Bildschirmmeldungen: [LIESMICH.md](LIESMICH.md#installieren).

**Pop!_OS, Ubuntu, Debian, Mint:** `wanderplaner_0.5.2_amd64.deb` herunterladen (landet meist im Ordner *Downloads*), ein Terminal öffnen
(Super-Taste, „Terminal“ tippen) und diesen Befehl einfügen:

```bash
sudo apt install ~/Downloads/wanderplaner_0.5.2_amd64.deb
```

**Windows:** `Wanderplaner-Setup-0.5.2-windows.exe` doppelklicken. Bei „Der Computer wurde durch Windows geschützt“ auf
**Weitere Informationen → Trotzdem ausführen** klicken.

**Mac:** `Wanderplaner-0.5.2-mac.dmg` öffnen und Wanderplaner in *Programme* ziehen. Beim ersten Start einmal unter
**Systemeinstellungen → Datenschutz & Sicherheit → Dennoch öffnen** freigeben.

Eine neue Version wird genauso installiert, deine Touren bleiben erhalten.

## Die ersten Schritte

1. **In die Karte klicken** setzt den Start. Jeder weitere Klick setzt das nächste Ziel; die Route folgt den Wanderwegen.
2. **Punkte verschieben:** Punkt mit der Maus ziehen. **Klick auf einen Punkt:** Namen vergeben (erscheint auf der Garmin), „Luftlinie“ für weglose Stücke, Punkt löschen.
3. **Klick auf die Linie** fügt einen Zwischenpunkt ein, z. B. um eine andere Variante zu erzwingen.
4. Rechts **Datum und Startzeit** eintragen. Dann siehst du Ankunftszeiten, Sonnenuntergang, spätesten Start und Umkehrzeit.
5. Reiter **Wetter**: Wetter am Start, am Gipfel und am Ziel jeweils zur geplanten Uhrzeit. Darunter der „Bester Tag“-Vergleich für die nächsten 16 Tage.
6. Reiter **Ausrüstung**: Packliste mit Vorschlägen samt Begründung, Wasserbedarf, Proviant und Rucksackgewicht. Auf einen Namen klicken = Teil bearbeiten.
7. Reiter **Garmin**: Tour als Datei speichern und mit Garmin Connect auf die Uhr schicken (siehe nächster Abschnitt).

## Tour auf die Uhr bringen (Garmin Connect)

Das geht unter Windows, Mac und Linux gleich, ohne Kabel:

1. Im Reiter **Garmin** auf **⌚ Garmin-Kurs speichern (.fit)** klicken und einen Ordner wählen.
   Bei Mehrtagestouren speichert **„Alle Etappen als FIT speichern“** jeden Tag als eigenen Kurs („Name T1“, „Name T2“ …).
2. **🌐 Garmin Connect öffnen** (oder im Browser connect.garmin.com): *Training & Planung → Kurse → Importieren* und die Datei auswählen.
3. Kurs speichern und **„An Gerät senden“** wählen.
4. Uhr synchronisieren (Garmin-Connect-App am Handy oder Garmin Express am PC). Die Tour steht dann unter *Navigation → Kurse*.

Die FIT-Datei enthält Gipfel, Hütten, Wasserstellen sowie Beginn von Gletscher- und Klettersteigabschnitten als Kurspunkte;
ClimbPro zeigt die Anstiege. Nimmt Garmin Connect eine Datei nicht an, die GPX-Datei verwenden.

Tipps:

- **⤓ Track öffnen** lädt GPX-, FIT- oder ZIP-Dateien, z. B. Touren von Tourenportalen (Alpenvereinaktiv, Bergfex usw.) oder aus Garmin Connect, und rechnet Zeit, Wetter und Packliste dafür aus.
- Unter **⚙️ Tempo, Pausen & Wegwahl** stellst du dein Gehtempo ein und wie schwierig die Wege sein dürfen (T1–T6, Klettersteige).
- **Strg+Z** macht den letzten Schritt rückgängig.
- Rechte Maustaste gedrückt halten und ziehen kippt bzw. dreht die Karte (besonders schön mit „3D“).

## Neu in Version 0.5

- **Garmin Connect statt Kabel:** Die Tour wird als Datei gespeichert und über Garmin Connect an die Uhr geschickt – auf allen Systemen gleich (siehe oben).
- **Tempo lernen** jetzt aus Dateien: In Garmin Connect eine Aktivität öffnen → Zahnrad (⚙) → „Original exportieren“. Die ZIP-Datei unter
  „⚙️ Tempo, Pausen & Wegwahl“ → „📈 Tempo aus meinen Garmin-Aufzeichnungen lernen“ → „📂 Aufzeichnungen wählen“ einlesen (mehrere auf einmal möglich).
- **Warnhinweis:** Wetter- und Lawinenberichte sind eine Planungshilfe – in den Bergen ändert sich vieles schnell. Der Hinweis erscheint beim ersten Start,
  im Reiter „Wetter“, beim Lawinenbericht und auf dem Tourenzettel.
- **Englisch:** Die App gibt es jetzt auch auf Englisch. Umschalten unter „⚙️ Tempo, Pausen & Wegwahl“ → „Sprache / Language“.
- **Windows und Mac:** Die App läuft jetzt auch dort. Daten zwischen den Systemen mitnehmen: „📂 Meine Touren“ → „💾 Datensicherung erstellen“ und auf dem anderen Computer einspielen.
- **Eigener Routing-Server** (für Vielplaner): „⚙️ Tempo, Pausen & Wegwahl“ → „Erweitert“.
- **Behoben:** Bei Mehrtagestouren stand die Übernachtungshütte im Zeitplan doppelt und die Tage waren durcheinander.
- **Zwischenspeicher anzeigen und leeren** (0.5.1): „⚙️ Tempo, Pausen & Wegwahl“ → „💾 Zwischenspeicher“ zeigt, wie viel Platz Karten und Höhendaten belegen.
  „🗑 Zwischenspeicher leeren“ löscht sie (zweimal klicken zum Bestätigen); Touren, Ausrüstung und Einstellungen bleiben erhalten.
- **Ortssuche** liefert die Namen jetzt in der Sprache der App (0.5.1).
- **Behoben** (0.5.2): Das gelernte Tempo gilt jetzt für alle Touren, auch für ältere und nach einem Neustart. Die Zeiten älterer Touren werden beim Öffnen neu berechnet.

## Neu in Version 0.4: Ausrüstung selbst gestalten

- **Direkt in der Packliste bearbeiten:** Auf den Namen eines Teils klicken. Oben änderst du Name, Gewicht, Kategorie, „Immer dabei“
  und wann es automatisch vorgeschlagen wird (z. B. „bei Regenrisiko“, „unter 5 °C“) – das gilt für alle Touren.
  Unten stellst du Anzahl und Notiz nur für diese Tour ein. Mit ↑ ↓ änderst du die Reihenfolge.
- **Neue Teile:** In jeder Kategorie auf **＋** klicken. Wähle „Ins Inventar“ (für alle Touren) oder „Nur für diese Tour“
  (z. B. ein Geschenk für die Hütte). Tour-Teile sind mit „Tour“ markiert und lassen sich später mit „➜ Ins Inventar übernehmen“ dauerhaft speichern.
- **Eigene Kategorien:** Unten „＋ Neue Kategorie“. Mit **✎** neben einer Kategorie umbenennen, verschieben oder löschen
  (die Teile wandern dann nach „Sonstiges“). „Am Körper“ und „Aufgaben“ sind fest, weil sie anders gezählt werden.
- **Packlisten-Vorlagen:** Karte „📋 Packlisten-Vorlagen“: aktuelle Liste unter einem Namen speichern (z. B. „Skitour“) und später mit
  „Hinzufügen“ oder „Ersetzen“ auf eine Tour anwenden.
- **„✓ Alle Vorschläge anhaken“** holt abgewählte Vorschläge mit einem Klick zurück.
- Die alte Tabellenansicht gibt es weiter unter „☰ Alle Teile als Tabelle bearbeiten“.

## Neu in Version 0.3

- **Route ziehen:** Die Linie mit gedrückter Maustaste auf einen anderen Weg ziehen und loslassen – fertig.
- **Andere Wege:** Klick auf die Linie → „🔀 Andere Wege für diesen Abschnitt“. Bis zu drei Varianten erscheinen farbig mit km, Höhenmetern und Gehzeit; „Nehmen“ übernimmt sie.
- **Hin- und Rückweg auf demselben Weg:** Beim Klick oder Ziehen fragt die App, welchen Abschnitt du ändern willst.
- **Notausstiege:** Im Reiter „Tour“ stehen Bushaltestellen, Bahnhöfe, Bergbahnen, Hütten und Straßen entlang der Route – und das längste Stück ohne Ausstieg. Auch auf dem Tourenzettel.
- **Genaue Höhen in Bayern:** Höhenprofil und Hangneigung aus dem amtlichen 1-m-Geländemodell (lädt einmalig ca. 3 MB pro km² entlang der Route). Abschaltbar unter „⚙️ Tempo, Pausen & Wegwahl“.
- **Offline:** „📦 Tourgebiet offline speichern“ (Reiter „Tour“) lädt Karte und Höhendaten um die Route vorab.
- **Datensicherung:** „📂 Meine Touren“ → „💾 Datensicherung erstellen“ bzw. „📥 Sicherung einspielen“ – alle Touren, Ausrüstung, Einstellungen und Aufzeichnungen in einer Datei.

## Neu in Version 0.2

- **Mehrtagestouren:** Klick auf eine Hütte in der Karte → „🛏️ Hier übernachten“, oder Klick auf einen Zwischenpunkt → „Übernachtung hier?“
  (Hütte, Winterraum oder Biwak). Jeder Tag bekommt eigene Startzeit, Zeitplan, Wetter und auf der Uhr einen eigenen Kurs („Name T1“, „T2“ …).
- **Hangneigung:** Häkchen „Hangneigung“ in der Karte färbt Gelände über 30° ein (gelb, orange, rot, lila). Unter dem Höhenprofil kannst du auf „Hangneigung“ umschalten.
- **Lawinenlage:** Im Reiter „Wetter“ steht der aktuelle Lagebericht für deine Route (Bayern, Österreich, Südtirol, Schweiz …) mit Gefahrenstufe, Lawinenproblemen und Text.
- **Gletscher & Klettersteige:** werden auf der Route farbig hervorgehoben (Gletscher eisblau, Klettersteig grün). Unter „Besondere Abschnitte“ stehen Länge, Schwierigkeit und Tipps.
- **Mein Tempo:** „⚙️ Tempo, Pausen & Wegwahl“ → „📈 Tempo aus meinen Garmin-Aufzeichnungen lernen“. Die App liest deine Aufzeichnungen
  (.zip/.fit/.gpx aus Garmin Connect) und berechnet, wie schnell du im Vergleich zur Norm gehst und wie viel Pause du machst.
- **Ausrüstung:** deine Teile sind im Inventar (Gaskocher, Steigeisen, Pickel, Schneeschuhe, LVS, Sonde, Schaufel, Isomatte, Schlafsack, Gletscherbrille …).
  Der Kocher kommt mit Gas-Empfehlung je nach Temperatur, der Schlafsack nach Nachttemperatur.
- **Proviant:** Kalorienverbrauch, Snack-Zeiten, Gipfel-Brotzeit oder Einkehr, Verpflegung bei Selbstversorgung – mit Gewicht im Rucksack.

## Woher die Daten kommen (alles kostenlos)

| Was | Quelle |
|---|---|
| Karten | OpenTopoMap, basemap.at (Österreich), BKG TopPlusOpen (Deutschland), Sentinel-2 (Satellit) |
| Wanderwege & Schwierigkeit | OpenStreetMap über BRouter (brouter.de) und Waymarked Trails |
| Höhen | Bayern: amtliches Geländemodell DGM1 (1 m, © Bayerische Vermessungsverwaltung, CC BY 4.0); sonst Mapzen Terrain Tiles: Österreich 10 m, Deutschland ~30 m |
| Hütten, Gipfel, Wasser | OpenStreetMap (Overpass) |
| Wetter & Klima | Open-Meteo (DWD, ECMWF u. a.) |
| Lawinenlagebericht | Lawinenwarndienste der EAWS (LWD Bayern, Österreich, Euregio, SLF …) |
| Hangneigung | selbst berechnet aus den Höhendaten |
| Gehzeit | DIN 33466 / Alpenverein: 4 km/h, 300 Hm/h bergauf, 500 Hm/h bergab |

Bereits angesehene Kartengebiete werden gespeichert und funktionieren auch ohne Internet. Routing, Wetter und Hüttensuche brauchen eine Verbindung.

## Wo meine Daten liegen

| System | Touren, Ausrüstung, Einstellungen | Karten-Zwischenspeicher (darf gelöscht werden) |
|---|---|---|
| Linux | `~/.config/Wanderplaner/daten/` | `~/.cache/wanderplaner/` |
| Windows | `%APPDATA%\Wanderplaner\daten\` | `%LOCALAPPDATA%\Wanderplaner\Cache\` |
| Mac | `~/Library/Application Support/Wanderplaner/daten/` | `~/Library/Caches/Wanderplaner/` |

Die Daten sind normale JSON-Dateien. Einfacher geht es mit „📂 Meine Touren“ → „💾 Datensicherung erstellen“.

Wie viel Platz der Zwischenspeicher belegt, steht unter „⚙️ Tempo, Pausen & Wegwahl“ → „💾 Zwischenspeicher“. Dort lässt er sich auch leeren.
Gelöscht werden nur Karten, Höhendaten sowie gespeicherte Hütten- und Klimadaten; was gebraucht wird, lädt die App neu. Offline gespeicherte Gebiete sind danach weg.

## Deinstallieren

- **Linux:** `sudo apt remove wanderplaner`
- **Windows:** *Einstellungen → Apps → Installierte Apps → Wanderplaner → Deinstallieren*
- **Mac:** Wanderplaner aus *Programme* in den Papierkorb ziehen

Deine Touren bleiben dabei erhalten (Ordner siehe oben).

## Grenzen (ehrlich gesagt)

- Zeiten, Wetter, Lawinenlage und Vorschläge sind Planungshilfen, keine Garantie. In den Bergen ändert sich das Wetter oft schneller als jeder Bericht – vor der Tour den aktuellen offiziellen Lawinen- und Wetterbericht lesen, unterwegs selbst beobachten und im Zweifel umkehren.
- Hütten-Öffnungszeiten aus OpenStreetMap sind nicht immer aktuell: vorher bei der Hütte nachfragen.
- Hangneigung außerhalb Bayerns aus 10–30-m-Höhendaten: kleine Steilstufen und Rinnen werden unterschätzt. In Bayern genauer (1 m), aber trotzdem nur eine Planungshilfe – vor Ort selbst beurteilen.
- Offline geht nur die Karte; Routing, Wetter und Lawinenbericht brauchen Internet.
- Den Lawinenlagebericht gibt es nur im Winterhalbjahr und jeweils für heute/morgen.
