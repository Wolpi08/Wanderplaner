# Wanderplaner

**Plan hikes on your computer and send them to your Garmin watch.**
Free and open source, with no account and no subscription. Made for day hikes and hut-to-hut tours in the Alps.

🇩🇪 [Deutsche Beschreibung → LIESMICH.md](LIESMICH.md)

The app is available in **English and German** (it follows your system language; you can switch it under *⚙️ Pace, breaks & path choice → Sprache / Language*).

> ⚠️ **Important:** Wanderplaner is a planning aid. Weather and avalanche conditions in the mountains
> often change faster than any forecast can show. Always read the current official avalanche bulletin
> and weather forecast before you go, watch the conditions yourself, and turn back if in doubt.
> You use this app at your own risk.

## Download

Go to **[Releases → latest version](../../releases/latest)** and pick the file for your computer:

| Your computer | File | |
|---|---|---|
| **Windows** 10 / 11 (64-bit) | `Wanderplaner-Setup-<version>-windows.exe` | [How to install](#windows) |
| **Mac** (Apple chip M1–M4 or Intel), macOS 12 or newer | `Wanderplaner-<version>-mac.dmg` | [How to install](#mac) |
| **Linux** Ubuntu, Debian, Pop!_OS, Mint … | `wanderplaner_<version>_amd64.deb` | [How to install](#linux) |
| **Linux** other distributions | `Wanderplaner-<version>-linux-x86_64.AppImage` | [How to install](#linux) |

## What it does

- **Map and routing** along hiking trails (topographic maps, official maps for Germany and Austria, satellite images).
  You can drag the route, compare alternative paths, and use straight lines for sections without a trail.
- **Elevation profile, walking time** (DIN 33466, adjustable to your own pace), difficulty (T1–T6, via ferratas, glaciers).
- **Multi-day tours** with stages, huts and a separate schedule for each day.
- **Weather** along the route at the planned time, the best day of the next 16 days, sunrise and sunset, and the latest turnaround time.
- **Avalanche bulletin** for the route (EAWS: Bavaria, Austria, South Tyrol, Switzerland …) and a **slope angle map**.
- **Packing list** with suggestions based on season, altitude and weather. Edit your own gear, categories and templates.
- **Food and water** planning.
- **Bail-out points** (bus, train, cable car, huts, roads) along the route.
- **Your own pace:** learns it from your recorded Garmin activities.
- **Export** as a Garmin course (FIT) with course points, or as GPX. A printable **trip sheet** (PDF).
- **Offline:** save the tour area before you go.

### Getting the tour onto your watch (Garmin Connect)

Wanderplaner saves the course as a file on your computer. You then send it to your watch with Garmin Connect,
which works the same way on Windows, Mac and Linux:

1. In Wanderplaner, open the **Garmin** tab and click **Save Garmin course (.fit)**. Multi-day tours save one course per day.
2. Open [Garmin Connect](https://connect.garmin.com/modern/courses) in your browser and go to **Training & Planning → Courses → Import**. Choose the file.
3. Save the course and click **Send to Device**.
4. Sync the watch (Garmin Connect app on your phone, or Garmin Express). The tour then appears under **Navigation → Courses**.

## Install

### Windows

1. Download `Wanderplaner-Setup-…-windows.exe` and double-click it.
2. Windows may show **"Windows protected your PC"**. This happens because the app is not signed with a paid certificate.
   Click **More info → Run anyway**.
3. Wanderplaner installs for your user (no admin rights needed) and creates a desktop shortcut.

Uninstall: *Settings → Apps → Installed apps → Wanderplaner → Uninstall*.

### Mac

1. Download `Wanderplaner-…-mac.dmg`, open it and drag **Wanderplaner** into **Applications**.
2. The first time you open it, macOS says it **cannot verify the app** (it is not notarized by Apple). Click **Done**.
3. Open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to "Wanderplaner". Confirm once.
   *(On macOS 14 or older you can also right-click the app → Open → Open.)*

If macOS says the app is "damaged", open *Terminal* and run this command, then open the app again:

```bash
xattr -cr /Applications/Wanderplaner.app
```

Uninstall: drag Wanderplaner from *Applications* to the Trash.

### Linux

**Ubuntu, Debian, Pop!_OS, Mint (.deb):** download the file, then in a terminal:

```bash
sudo apt install ~/Downloads/wanderplaner_*_amd64.deb
```

Uninstall with `sudo apt remove wanderplaner`.

**Other distributions (.AppImage):** make the file executable and start it:

```bash
chmod +x Wanderplaner-*-linux-x86_64.AppImage
```

```bash
./Wanderplaner-*-linux-x86_64.AppImage
```

On Ubuntu-based systems AppImages need `libfuse2` (`sudo apt install libfuse2t64`). If you use Ubuntu, Debian or Pop!_OS, the .deb is easier.

## First steps

Click on the map to set the start; each further click adds the next point and the route follows the trails.
Enter the date and start time on the right. The tabs **Weather**, **Gear** and **Garmin** do the rest.
Step-by-step guide: **[GUIDE.md](GUIDE.md)** (German: [ANLEITUNG.md](ANLEITUNG.md)).

## Where your data is stored

Tours, gear and settings stay **on your computer**, as plain JSON files:

| System | Your data | Map cache (safe to delete) |
|---|---|---|
| Windows | `%APPDATA%\Wanderplaner\daten` | `%LOCALAPPDATA%\Wanderplaner\Cache` |
| Mac | `~/Library/Application Support/Wanderplaner/daten` | `~/Library/Caches/Wanderplaner` |
| Linux | `~/.config/Wanderplaner/daten` | `~/.cache/wanderplaner` |

*My tours → Create backup* saves everything in one file, which you can restore on another computer.
The map cache size is shown under *⚙️ Pace, breaks & path choice → 💾 Cache*, where you can also clear it.

## Data sources and fair use

Wanderplaner uses free, open data services. It needs **no API keys**: every copy of the app talks directly
to these services, and the attribution they require is shown in the app.

- **Maps:** OpenTopoMap, BKG TopPlusOpen (Germany), basemap.at (Austria), Sentinel-2 cloudless by EOX, Waymarked Trails
- **Routing:** BRouter, using OpenStreetMap data
- **Huts, peaks, water, stops:** OpenStreetMap via Overpass. **Place search:** Nominatim
- **Elevation:** Mapzen/Tilezen Terrain Tiles. Bavaria: official DGM1 1 m model (Bayerische Vermessungsverwaltung, CC BY 4.0)
- **Weather and climate:** Open-Meteo
- **Avalanche bulletins:** EAWS member services via avalanche.report

These services are free for **personal, non-commercial use** and are often run by volunteers. Please be fair:

- The app caches data, limits pre-downloads ("save offline") and identifies itself to every service.
- Do not use it for bulk downloads or automated queries.
- Commercial use is **not** covered (for example, Open-Meteo's free plan and the Sentinel-2 imagery are non-commercial only).
- If you plan a lot of routes, you can run your own [BRouter](https://github.com/abrensch/brouter) server and enter its address under *⚙️ Pace, breaks & path choice → Advanced: own routing server*.

Licenses and terms of each service: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Privacy

There is no account, no analytics and no tracking. To calculate routes, weather and so on, the app sends the coordinates it needs
directly to the services listed above. Nothing else leaves your computer.

## Build it yourself

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm ci
```

```bash
npm start
```

To build installers, use `npm run dist:linux`, `npm run dist:win` or `npm run dist:mac` (each on its own system).
GitHub Actions builds all three automatically: as a test on every push to `main`, and for downloads when a release (for example `v0.5.2`) is published (see `.github/workflows/build.yml`).

## License

The source code is released under the [MIT License](LICENSE). Bundled libraries keep their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Map, elevation, weather and avalanche data belong to their providers.
Garmin and Garmin Connect are trademarks of Garmin Ltd. Wanderplaner is not affiliated with Garmin.
