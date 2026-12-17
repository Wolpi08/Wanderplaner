# Third-party notices

Wanderplaner's own source code is released under the MIT License (see `LICENSE`).
The installers also contain the following libraries, each under its own license.
The full license texts are shipped inside the app package.

## Libraries

| Library | Version | License | Used for |
|---|---|---|---|
| [Electron](https://www.electronjs.org/) (incl. Chromium, Node.js) | 45 | MIT (Chromium: BSD-3-Clause and others, see `LICENSES.chromium.html` in the app folder) | Desktop app runtime |
| [MapLibre GL JS](https://maplibre.org/) | 5 | BSD-3-Clause | Map display |
| [Garmin FIT JavaScript SDK](https://developer.garmin.com/fit/) (`@garmin/fitsdk`) | 21 | Garmin FIT Protocol License Agreement (see `node_modules/@garmin/fitsdk/LICENSE.txt`). **Not MIT.** | Writing course files and reading activities in the FIT format |
| [geotiff.js](https://github.com/geotiffjs/geotiff.js) | 3 | MIT | Reading the Bavarian 1 m elevation model |
| ↳ pako | 2 | MIT and Zlib | Decompression |
| ↳ lerc, web-worker | | Apache-2.0 | Decompression, workers |
| ↳ zstddec | | MIT and BSD-3-Clause | Decompression |
| ↳ @petamoriken/float16, parse-headers, quick-lru | | MIT | Helpers |
| ↳ xml-utils | | CC0-1.0 | Helpers |
| [SunCalc](https://github.com/mourner/suncalc) | 1.9 | BSD-2-Clause | Sunrise and sunset times |

The Garmin FIT SDK is not part of this repository. npm downloads it when the app is built.
"Garmin", "Garmin Connect" and "FIT" are trademarks of Garmin Ltd. or its subsidiaries.
Wanderplaner is not affiliated with or endorsed by Garmin.

## Data and online services

Wanderplaner bundles **no** map or terrain data. While you plan, the app fetches data directly
from the services below and shows the attribution they require in the app.
Each service has its own terms. Please use them fairly: the app is meant for **personal, non-commercial planning**.

| Data | Service | License / terms |
|---|---|---|
| Map | [OpenTopoMap](https://opentopomap.org) | CC-BY-SA; map data © OpenStreetMap contributors (ODbL). No bulk downloading. |
| Map (Germany) | [BKG TopPlusOpen](https://gdz.bkg.bund.de) | Data licence Germany – attribution – Version 2.0 (dl-de/by-2-0) |
| Map, aerial imagery (Austria) | [basemap.at](https://basemap.at) | CC BY 4.0 |
| Satellite imagery | [Sentinel-2 cloudless by EOX](https://s2maps.eu) | CC BY-NC-SA 4.0 (**non-commercial**) |
| Hiking trails overlay | [Waymarked Trails](https://hiking.waymarkedtrails.org) | CC-BY-SA; data © OpenStreetMap contributors |
| Routing | [BRouter](https://brouter.de) (public server) | Data © OpenStreetMap contributors (ODbL). The public server is run by volunteers. If you plan a lot, you can set up your own BRouter server and enter it in the settings. |
| Huts, peaks, water, stops | [Overpass API](https://overpass-api.de) | Data © OpenStreetMap contributors (ODbL); fair use |
| Place search | [Nominatim](https://nominatim.openstreetmap.org) | Data © OpenStreetMap contributors (ODbL); usage policy: at most 1 request per second, no bulk use |
| Elevation (worldwide) | [Mapzen/Tilezen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) on AWS Open Data | Various open sources (SRTM, EU-DEM © Copernicus, data.gv.at …), attribution required |
| Elevation (Bavaria, 1 m) | [Bayerische Vermessungsverwaltung – DGM1](https://geodaten.bayern.de/opengeodata/) | CC BY 4.0 |
| Weather and climate | [Open-Meteo](https://open-meteo.com) | Data CC BY 4.0. The free API is for **non-commercial** use only (fewer than 10,000 calls per day). |
| Avalanche bulletins | [avalanche.report](https://avalanche.report) / member services of the [EAWS](https://www.avalanches.org) | Published by the avalanche warning services. The source is shown with every bulletin. |

If you use Wanderplaner commercially, you need your own agreements with these providers
(for example a commercial Open-Meteo plan). The MIT license of the code does not cover the data.

The app identifies itself to these services with a user agent such as
`Wanderplaner/0.5.0 (+project page)`. It sends only what each request needs
(for example route coordinates for routing and weather). It has no account, analytics or tracking.
