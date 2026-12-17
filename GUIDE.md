# Wanderplaner – User guide

Plan hikes on your computer and send them to your watch with Garmin Connect. Free, with no account and no subscription. For Windows, Mac and Linux.

*Deutsch: [ANLEITUNG.md](ANLEITUNG.md)*

## Install

The files for all systems are on the GitHub page under **Releases**. Detailed steps, including the warning messages you may see, are in [README.md](README.md#install).

**Windows:** double-click `Wanderplaner-Setup-0.5.2-windows.exe`. If you see "Windows protected your PC", click **More info → Run anyway**.

**Mac:** open `Wanderplaner-0.5.2-mac.dmg` and drag Wanderplaner into *Applications*. The first time, allow it once under
**System Settings → Privacy & Security → Open Anyway**.

**Ubuntu, Debian, Pop!_OS, Mint:** download `wanderplaner_0.5.2_amd64.deb` and run in a terminal:

```bash
sudo apt install ~/Downloads/wanderplaner_0.5.2_amd64.deb
```

Install a new version the same way. Your tours are kept.

The app follows your system language (English or German). To switch it, open
**⚙️ Pace, breaks & path choice → Sprache / Language**.

## First steps

1. **Click on the map** to set the start. Each further click sets the next point, and the route follows the hiking trails.
2. **Move points** by dragging them. **Click on a point** to name it (the name appears on the watch), switch to "Straight line" for sections without a trail, or delete it.
3. **Click on the line** to insert a waypoint, for example to force a different variant.
4. Enter the **date and start time** on the right. You then see arrival times, sunset, the latest start and the turnaround time.
5. **Weather** tab: the weather at the start, the summit and the destination, each at the planned time. Below it, the best day in the next 16 days.
6. **Gear** tab: a packing list with suggestions and the reason for each, water needs, food and pack weight. Click on a name to edit an item.
7. **Garmin** tab: save the tour as a file and send it to your watch with Garmin Connect (see the next section).

## Getting the tour onto your watch (Garmin Connect)

This works the same way on Windows, Mac and Linux, with no cable:

1. In the **Garmin** tab, click **⌚ Save Garmin course (.fit)** and choose a folder.
   For multi-day tours, **"Save all stages as FIT"** saves each day as its own course ("Name T1", "Name T2" …).
2. Click **🌐 Open Garmin Connect** (or go to connect.garmin.com in your browser), then *Training & Planning → Courses → Import*, and choose the file.
3. Save the course and choose **"Send to Device"**.
4. Sync your watch (Garmin Connect app on your phone, or Garmin Express on your computer). The tour then appears under *Navigation → Courses*.

The FIT file contains summits, huts, water sources and the start of glacier and via ferrata sections as course points,
and ClimbPro shows the climbs. If Garmin Connect does not accept a file, use the GPX file.

Tips:

- **⤓ Open track** loads GPX, FIT or ZIP files, for example tours from hiking portals or from Garmin Connect, and calculates time, weather and packing list for them.
- Under **⚙️ Pace, breaks & path choice** you set your walking pace and how difficult the paths may be (T1–T6, via ferratas).
- **Ctrl+Z** undoes the last step.
- Hold the right mouse button and drag to tilt or rotate the map (looks best with "3D").

## Features

### Route

- **Drag the route:** hold the mouse button on the line, drag it onto another path and let go.
- **Other paths:** click on the line → "🔀 Other paths for this section". Up to three variants appear in colour, with km, ascent and walking time. Click "Take" to use one.
- **Same path out and back:** when you click or drag, the app asks which section you want to change.
- **Glaciers and via ferratas** are highlighted on the route (glaciers in ice blue, via ferratas in green). "Special sections" lists length, difficulty and tips.
- **Bail-out points:** the **Tour** tab lists bus stops, railway stations, cable cars, huts and roads along the route, and the longest stretch without a way out. They are also on the trip plan.

### Multi-day tours

Click a hut on the map → "🛏️ Stay here", or click a waypoint → "Overnight stay here?" (hut, winter room or bivouac).
Each day gets its own start time, schedule and weather, and its own course on the watch.

### Weather and avalanches

- **Avalanche bulletin:** the **Weather** tab shows the current bulletin for your route (Bavaria, Austria, South Tyrol, Switzerland …) with danger level, avalanche problems and text.
- **Slope angle:** tick "Slope angle" on the map to colour terrain steeper than 30° (yellow, orange, red, purple). Below the elevation profile you can switch to "Slope angle".
- **Exact elevation in Bavaria:** the elevation profile and slope angle use the official 1 m terrain model there. It downloads about 3 MB per km² along the route once. You can switch it off under "⚙️ Pace, breaks & path choice".

### Gear and food

- **Edit directly in the packing list:** click on the name of an item. In the top part you change name, weight, category, "Always take"
  and when it is suggested automatically (for example "rain risk" or "below 5 °C"); this applies to all tours.
  In the bottom part you set quantity and a note for this tour only. Use ↑ ↓ to change the order.
- **New items:** click **＋** in any category. Choose "To the inventory (for all tours)" or "Only for this tour"
  (for example a present for the hut). Items for one tour only are marked "tour". You can keep them later with "➜ Move to inventory".
- **Your own categories:** "＋ New category" at the bottom. Use **✎** next to a category to rename, move or delete it
  (its items then move to "Other"). "Worn" and "Tasks" are fixed because they are counted differently.
- **Packing list templates:** in the "📋 Packing list templates" card, save the current list under a name (for example "Ski tour") and later
  apply it to a tour with "Add" or "Replace".
- **"✓ Tick all suggestions"** brings back suggestions you unticked.
- The table view is still available under "☰ Edit all items as a table".
- **Food:** calories burned, snack times, a summit meal or a hut stop, and food for self-catering, with the weight it adds to your pack.

### Your own pace

Under "⚙️ Pace, breaks & path choice" → "📈 Learn my pace from Garmin recordings", choose your recorded activities.
To get them, open an activity in Garmin Connect in your browser → gear icon (⚙) → "Export Original", which gives you a ZIP file.
You can read several files at once. The app calculates how fast you walk compared to the standard and how long your breaks are.

### Offline, backup, trip plan

- **Offline:** "📦 Save tour area for offline use" (**Tour** tab) downloads the map and elevation data around the route in advance.
- **Backup:** "📂 My tours" → "💾 Create backup" or "📥 Restore backup". This puts all tours, gear, settings and recordings in one file.
  It also moves your data to another computer, even between Windows, Mac and Linux.
- **Trip plan (PDF):** "🖨️ Trip plan as PDF" in the **Garmin** tab, to leave with family or friends: route, schedule, huts, bail-out points, and when to raise the alarm.

### Advanced: your own routing server

Routes come from the public BRouter server (brouter.de), which volunteers run. If you plan a lot, you can run
[BRouter](https://github.com/abrensch/brouter) yourself and enter its address under "⚙️ Pace, breaks & path choice" → "Advanced: own routing server".

## Where the data comes from (all free)

| What | Source |
|---|---|
| Maps | OpenTopoMap, basemap.at (Austria), BKG TopPlusOpen (Germany), Sentinel-2 (satellite) |
| Hiking trails and difficulty | OpenStreetMap via BRouter (brouter.de) and Waymarked Trails |
| Elevation | Bavaria: official terrain model DGM1 (1 m, © Bayerische Vermessungsverwaltung, CC BY 4.0). Elsewhere: Mapzen Terrain Tiles (Austria 10 m, Germany ~30 m) |
| Huts, peaks, water | OpenStreetMap (Overpass) |
| Weather and climate | Open-Meteo (DWD, ECMWF and others) |
| Avalanche bulletin | EAWS avalanche warning services (Bavaria, Austria, Euregio, SLF …) |
| Slope angle | calculated by the app from the elevation data |
| Walking time | DIN 33466 / Alpine clubs: 4 km/h on the flat, 300 m/h up, 500 m/h down |

Map areas you have already viewed are stored and also work without internet. Routing, weather and the hut search need a connection.
Please use these free services fairly; see [README.md](README.md#data-sources-and-fair-use).

## Where your data is stored

| System | Tours, gear, settings | Map cache (safe to delete) |
|---|---|---|
| Windows | `%APPDATA%\Wanderplaner\daten\` | `%LOCALAPPDATA%\Wanderplaner\Cache\` |
| Mac | `~/Library/Application Support/Wanderplaner/daten/` | `~/Library/Caches/Wanderplaner/` |
| Linux | `~/.config/Wanderplaner/daten/` | `~/.cache/wanderplaner/` |

The data is stored as plain JSON files. It is easier to use "📂 My tours" → "💾 Create backup".

To see how much space the cache uses, open "⚙️ Pace, breaks & path choice" → "💾 Cache". You can also clear it there (click twice to confirm).
Only maps, elevation data and stored hut and climate data are deleted; the app downloads again whatever it needs. Areas saved for offline use are gone afterwards.

## Uninstall

- **Windows:** *Settings → Apps → Installed apps → Wanderplaner → Uninstall*
- **Mac:** drag Wanderplaner from *Applications* to the Trash
- **Linux:** `sudo apt remove wanderplaner`

Your tours are kept (see the folders above).

## Limits

- Times, weather, avalanche conditions and suggestions are planning aids, not guarantees. In the mountains the weather often changes faster than any report.
  Read the current official avalanche bulletin and weather forecast before your tour, watch the conditions on the way, and turn back if in doubt.
- Hut opening times from OpenStreetMap are not always up to date. Check with the hut before you go.
- Outside Bavaria the slope angle comes from 10–30 m elevation data, so small steep steps and gullies are underestimated. In Bavaria it is more precise (1 m), but it is still only a planning aid. Judge for yourself on site.
- Offline, only the map works. Routing, weather and the avalanche bulletin need internet.
- Avalanche bulletins are only published in the winter season, and only for today and tomorrow.
