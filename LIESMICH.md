# Wanderplaner

**Wanderungen am PC planen und auf die Garmin-Uhr übertragen.**
Kostenlos und quelloffen, ohne Konto und ohne Abo. Gemacht für Tages- und Hüttentouren in den Alpen.

🇬🇧 [English description → README.md](README.md)

Die App gibt es auf **Deutsch und Englisch**. Sie richtet sich nach der Systemsprache und lässt sich unter *⚙️ Tempo, Pausen & Wegwahl → Sprache / Language* umschalten.

> ⚠️ **Wichtig:** Der Wanderplaner ist eine Planungshilfe. Wetter und Lawinenlage ändern sich in den Bergen
> oft schneller, als es ein Bericht abbilden kann. Lies vor der Tour den aktuellen offiziellen Lawinenlagebericht
> und Wetterbericht, beobachte die Verhältnisse selbst und kehre im Zweifel um.
> Die Nutzung erfolgt auf eigene Verantwortung.

## Herunterladen

Unter **[Releases → neueste Version](../../releases/latest)** die Datei für deinen Computer wählen:

| Dein Computer | Datei | |
|---|---|---|
| **Windows** 10 / 11 (64 Bit) | `Wanderplaner-Setup-<version>-windows.exe` | [Installieren](#windows) |
| **Mac** (Apple-Chip M1–M4 oder Intel), ab macOS 12 | `Wanderplaner-<version>-mac.dmg` | [Installieren](#mac) |
| **Linux** Ubuntu, Debian, Pop!_OS, Mint … | `wanderplaner_<version>_amd64.deb` | [Installieren](#linux) |
| **Linux** andere Distributionen | `Wanderplaner-<version>-linux-x86_64.AppImage` | [Installieren](#linux) |

## Was die App kann

- **Karte und Routing** entlang von Wanderwegen: Topokarte, amtliche Karten für Deutschland und Österreich, Satellitenbild.
  Route mit der Maus ziehen, andere Wege vergleichen, Luftlinie für weglose Stücke.
- **Höhenprofil und Gehzeit** nach DIN 33466, an dein Tempo anpassbar, mit Schwierigkeit (T1–T6, Klettersteige, Gletscher).
- **Mehrtagestouren** mit Etappen, Hütten und eigenem Zeitplan für jeden Tag.
- **Wetter** entlang der Route zur geplanten Uhrzeit, „Bester Tag“ für die nächsten 16 Tage, Sonnenauf- und -untergang, Umkehrzeit.
- **Lawinenlagebericht** für die Route (EAWS: Bayern, Österreich, Südtirol, Schweiz …) und **Hangneigungskarte**.
- **Packliste** mit Vorschlägen je nach Jahreszeit, Höhe und Wetter. Eigene Ausrüstung, Kategorien und Vorlagen.
- **Proviant und Wasser** planen.
- **Notausstiege** entlang der Route: Bus, Bahn, Bergbahn, Hütten, Straßen.
- **Eigenes Tempo** aus deinen Garmin-Aufzeichnungen lernen.
- **Export** als Garmin-Kurs (FIT) mit Kurspunkten oder als GPX, dazu ein **Tourenzettel** als PDF.
- **Offline:** das Tourgebiet vorab speichern.

### So kommt die Tour auf die Uhr (Garmin Connect)

Der Wanderplaner speichert den Kurs als Datei auf deinem Computer. Mit Garmin Connect kommt er auf die Uhr.
Das funktioniert unter Windows, Mac und Linux gleich:

1. Im Wanderplaner im Reiter **Garmin** auf **Garmin-Kurs speichern (.fit)** klicken. Bei Mehrtagestouren wird jede Etappe ein eigener Kurs.
2. [Garmin Connect](https://connect.garmin.com/modern/courses) im Browser öffnen: **Training & Planung → Kurse → Importieren**, Datei auswählen.
3. Kurs speichern und **An Gerät senden** wählen.
4. Uhr synchronisieren (Garmin-Connect-App am Handy oder Garmin Express). Die Tour steht dann unter **Navigation → Kurse**.

## Installieren

### Windows

1. `Wanderplaner-Setup-…-windows.exe` herunterladen und doppelklicken.
2. Windows meldet eventuell **„Der Computer wurde durch Windows geschützt“**. Das liegt daran, dass die App nicht mit
   einem kostenpflichtigen Zertifikat signiert ist. Auf **Weitere Informationen → Trotzdem ausführen** klicken.
3. Der Wanderplaner wird für deinen Benutzer installiert (ohne Administratorrechte) und legt eine Verknüpfung auf dem Desktop an.

Deinstallieren: *Einstellungen → Apps → Installierte Apps → Wanderplaner → Deinstallieren*.

### Mac

1. `Wanderplaner-…-mac.dmg` herunterladen, öffnen und **Wanderplaner** in den Ordner **Programme** ziehen.
2. Beim ersten Öffnen meldet macOS, dass die App **nicht überprüft werden kann** (sie ist nicht bei Apple notariell beglaubigt). Auf **Fertig** klicken.
3. **Systemeinstellungen → Datenschutz & Sicherheit** öffnen, nach unten scrollen und bei „Wanderplaner“ auf **Dennoch öffnen** klicken. Einmal bestätigen.
   *(Bis macOS 14 geht auch: Rechtsklick auf die App → Öffnen → Öffnen.)*

Meldet macOS, die App sei „beschädigt“: das *Terminal* öffnen, diesen Befehl eingeben und die App danach erneut öffnen:

```bash
xattr -cr /Applications/Wanderplaner.app
```

Deinstallieren: Wanderplaner aus *Programme* in den Papierkorb ziehen.

### Linux

**Ubuntu, Debian, Pop!_OS, Mint (.deb):** Datei herunterladen, dann im Terminal:

```bash
sudo apt install ~/Downloads/wanderplaner_*_amd64.deb
```

Deinstallieren mit `sudo apt remove wanderplaner`.

**Andere Distributionen (.AppImage):** Datei ausführbar machen und starten:

```bash
chmod +x Wanderplaner-*-linux-x86_64.AppImage
```

```bash
./Wanderplaner-*-linux-x86_64.AppImage
```

Unter Ubuntu-artigen Systemen brauchen AppImages `libfuse2` (`sudo apt install libfuse2t64`). Unter Ubuntu, Debian oder Pop!_OS ist das .deb einfacher.

## Erste Schritte

In die Karte klicken setzt den Start; jeder weitere Klick setzt den nächsten Punkt, die Route folgt den Wegen.
Rechts Datum und Startzeit eintragen. Den Rest erledigen die Reiter **Wetter**, **Ausrüstung** und **Garmin**.
Ausführliche Anleitung: **[ANLEITUNG.md](ANLEITUNG.md)** (English: [GUIDE.md](GUIDE.md)).

## Wo deine Daten liegen

Touren, Ausrüstung und Einstellungen bleiben **auf deinem Computer**, als normale JSON-Dateien:

| System | Deine Daten | Karten-Zwischenspeicher (darf gelöscht werden) |
|---|---|---|
| Windows | `%APPDATA%\Wanderplaner\daten` | `%LOCALAPPDATA%\Wanderplaner\Cache` |
| Mac | `~/Library/Application Support/Wanderplaner/daten` | `~/Library/Caches/Wanderplaner` |
| Linux | `~/.config/Wanderplaner/daten` | `~/.cache/wanderplaner` |

*Meine Touren → Datensicherung erstellen* speichert alles in eine Datei, die du auch auf einem anderen Computer einspielen kannst.
Wie viel Platz der Karten-Zwischenspeicher belegt, steht unter *⚙️ Tempo, Pausen & Wegwahl → 💾 Zwischenspeicher*. Dort lässt er sich auch leeren.

## Datenquellen und faire Nutzung

Der Wanderplaner nutzt freie, offene Datendienste. Er braucht **keine API-Schlüssel**: Jede Kopie der App fragt die Dienste
direkt an, und die Quellenangaben, die sie verlangen, stehen in der App.

- **Karten:** OpenTopoMap, BKG TopPlusOpen (Deutschland), basemap.at (Österreich), Sentinel-2 cloudless von EOX, Waymarked Trails
- **Routing:** BRouter mit OpenStreetMap-Daten
- **Hütten, Gipfel, Wasser, Haltestellen:** OpenStreetMap über Overpass. **Ortssuche:** Nominatim
- **Höhen:** Mapzen/Tilezen Terrain Tiles. Bayern: amtliches Geländemodell DGM1 mit 1 m Auflösung (Bayerische Vermessungsverwaltung, CC BY 4.0)
- **Wetter und Klima:** Open-Meteo
- **Lawinenlageberichte:** Lawinenwarndienste der EAWS über avalanche.report

Diese Dienste sind für **private, nicht kommerzielle Nutzung** kostenlos und werden oft von Freiwilligen betrieben. Bitte fair bleiben:

- Die App speichert Daten zwischen, begrenzt Vorab-Downloads („offline speichern“) und gibt sich bei jedem Dienst zu erkennen.
- Nicht für Massen-Downloads oder automatische Abfragen verwenden.
- Kommerzielle Nutzung ist **nicht** abgedeckt. Zum Beispiel sind der kostenlose Tarif von Open-Meteo und die Sentinel-2-Bilder nur für nicht kommerzielle Zwecke.
- Wer sehr viele Routen plant, kann einen eigenen [BRouter](https://github.com/abrensch/brouter)-Server betreiben und unter *⚙️ Tempo, Pausen & Wegwahl → Erweitert: eigener Routing-Server* eintragen.

Lizenzen und Bedingungen der einzelnen Dienste: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Datenschutz

Kein Konto, keine Statistik, kein Tracking. Für Route, Wetter usw. schickt die App nur die nötigen Koordinaten direkt
an die oben genannten Dienste. Sonst verlässt nichts deinen Computer.

## Selbst bauen

Du brauchst [Node.js](https://nodejs.org) ab Version 22.

```bash
npm ci
```

```bash
npm start
```

Installer bauen: `npm run dist:linux`, `npm run dist:win` oder `npm run dist:mac` (jeweils auf dem passenden System).
GitHub Actions baut alle drei automatisch: zum Testen bei jedem Hochladen auf `main` und für die Downloads, sobald ein Release (z. B. `v0.5.2`) veröffentlicht wird (siehe `.github/workflows/build.yml`).

## Lizenz

Der Quellcode steht unter der [MIT-Lizenz](LICENSE). Mitgelieferte Bibliotheken behalten ihre eigenen Lizenzen, siehe [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Karten-, Höhen-, Wetter- und Lawinendaten gehören ihren Anbietern.
Garmin und Garmin Connect sind Marken von Garmin Ltd. Der Wanderplaner steht in keiner Verbindung zu Garmin.
