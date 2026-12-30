# Sofia location intelligence

30 December 2026 · [Layer index](layers.md) · [Access and population](access-grids.md) · [Trees, land use and heat](environment-layers.md)

Choose **Business** in the property monitor or map header to open [Business mode](http://127.0.0.1:8888/business?market=rent&panel=listings). The map starts with Sofia commercial rentals across 28 eligible categories. Switch to sales or narrow the list by property type, district, budget and floor area. **Listings**, **Activity**, **Saved sites** and **Find a shop** stay within the commercial workspace. Use **Exit business mode** to return to property mode. The URL determines the workspace, so a regular map link always ignores business layers, census age options and the service hour.

Open **Location intelligence** from Listings or select **Layers**. Tap a feature and choose **Find properties in** the named district. Results use the district advertised by the portal and include properties without pins. If the district is uncertain, **Open commercial listings** lets you choose it yourself. Save individual properties as sites to compare the surroundings within 500 m of confirmed pins.

Search by layer name, or use the three groups below. Switches, filters and the view travel with the map link. A tap opens the observation, source and limitations. Use **Also here** to inspect overlapping features. One statistical fill can be active. A new one replaces the previous fill, including asking prices or census shading.

| Group | Map layers | What to check |
| --- | --- | --- |
| Retail and destinations | [Pedestrian traffic by street](street-footfall.md), destination footprints, businesses to verify, modelled residents | Keep an anchor building separate from its tenants. A 100 m population estimate is a model of residents in 2021. |
| Street access and services | Crossings, building entrances, school distance, healthcare drive time, EV charging distance, road collisions | Check the actual side of the street, public access and route conditions. The service grids offer nearest or mean distance or time to several facilities. |
| Land and environment | Park entrances, tree cover, summer surface heat, urban land use, historical heritage zones | Compare the site with nearby streets. Confirm current access, protected status and planning decisions directly. |
| City and access | Population 2021 · census | Choose counts or shares of residents aged 0–14, 15–64 or 65+. The threshold always filters total residents. |
| Surface transport | Hour on the service date | Read scheduled boardings at a platform. The site report deduplicates trips and routes across platforms in the circle. |

## Example views on the local map

* [Estimated pedestrian activity on Vitosha Boulevard](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&lat=42.692313&lng=23.320037&zoom=15.7)
* [School footprints and modelled primary school distance](http://127.0.0.1:8888/business?panel=layers&market=rent&layers=Destinations,PrimarySchools&geometry=areas&destination=school&lat=42.696&lng=23.321&zoom=13.7)
* [Scheduled service at 08:00 and residents aged 65+](http://127.0.0.1:8888/business?panel=layers&market=rent&layers=TransitStops,Census2021&hour=8&age=seniorPct&lat=42.696&lng=23.321&zoom=14)
* [Summer heat and historical park entrances](http://127.0.0.1:8888/business?panel=layers&market=rent&layers=SurfaceHeat,ParkGates&lat=42.696&lng=23.321&zoom=14)
* [Reported pedestrian collisions and mapped crossings](http://127.0.0.1:8888/business?panel=layers&market=rent&layers=Crossings,CollisionHistory&collision=pedestrian&lat=42.696&lng=23.321&zoom=15)

The [catalogue](../src/composables/intelligence.ts) defines layer keys, allowable filters, dates and translations. The seven 100 m grids use EPSG:3035 and load only when selected. The browser builds visible Web Mercator tiles and identifies cells with the same inverse projection. Missing values are transparent. Zero residents also appear transparent and remain identifiable on tap. A missing download gives a retry control.

## Scope of the vector snapshots

* **OpenStreetMap** · [BBBike Sofia extract](https://download.bbbike.org/osm/bbbike/Sofia/) from 26 December 2026. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The independent derivatives are downloadable as [destinations](../public/intelligence/destinations.json), [crossings](../public/intelligence/crossings.json) and [entrances](../public/intelligence/entrances.json). There are 834 valid areas and 1,651 points for ten retail, education and hospital categories. A point, a site and its buildings can refer to the same organisation. Several of the 6,775 crossing nodes may describe one road crossing. The 5,133 selected entrance nodes have entrance tags yes, main or shop. Explicitly private and forbidden points are excluded. Check access, level and site conditions.
* **Business candidates** · [Overture Places](https://docs.overturemaps.org/guides/places/) dated 16 December 2026. The seven files contain 24,996 named candidates selected from 55,428 records. Each record keeps its ID, category, providers, licences and reported operating status. Unknown status remains unknown. Review these leads separately from the verified commercial records and from OSM. [Provider credits and notices](../public/intelligence/credits.txt) accompany the data.
* **Road collisions** · 17,654 Interior Ministry reports for Столична from 2024 and 2025, via the [MVR public data mirror](https://opendata.yurukov.net/mvr/data/) and its [documentation](https://yurukov.net/blog/2025/mvr-data/). A further 1,111 reports lack usable coordinates inside the crop. Only counts in 7,328 occupied 100 m cells are included. Serious incidents use the official major flag, pedestrian and cyclist categories use crash type 1357 and 1358. Categories can overlap. Travel volumes are unavailable. Blank cells carry no inference of safety.
* **Historical park entrances** · Общинско предприятие Софияплан, [70](https://api.sofiaplan.bg/datasets/70) and [235](https://api.sofiaplan.bg/datasets/235), 14 September 2020. Coincident points combine 1,641 source IDs into 1,638 markers. Green marks 1,414 points within 25 m of a mapped park boundary, grey the other 224. This is a geometric check against 929 polygons. It cannot confirm which park a gate serves or whether it is open.
* **Historical heritage zones** · Общинско предприятие Софияплан, [582](https://api.sofiaplan.bg/datasets/582), 25 March 2009. The 131 mapped areas are a historical reference. The map links to amendments separately. No current building restrictions, kiosk permissions or permit decisions are inferred.

## Site comparisons and release

GeoPulse migration 70 adds stop-level scheduled pickups, and 71 adds the dated destination polygons. Existing reports can omit the two additions during rollout. Run the normal backend migrations before distributing the frontend. The backend checks the service date using Europe/Sofia. Only ordinary pickup stops before the last call count. An overnight hour belongs to the preceding service date when it is encoded as hour 24 or later. A stale service day withholds the report counts. With METRO_REFRESH=1 the scheduler fills missing hourly data on a refresh. With the scheduler off, use the backend's one-shot import when a fresh timetable is needed.

For the local Compose checkout with the backend in the sibling neofyis-geopulse directory, the build context override is GEOPULSE_ROOT=../../neofyis-geopulse. The 30 December check preserved the existing local METRO_REFRESH=0 setting. To load a new service day once with that scheduler off, run the following from the workspace root with the local API running.

```sh
docker compose exec -T api /metro -surface -action publish
```

The site report and CSV count each mapped area touching the 500 m circle once. Distances are to the nearest part of the footprint. A pin inside an area has zero distance to the area. A partial circle outside 23.14–23.525° E and 42.557–42.825° N withholds counts. The ten nearest records link to OSM. No automatic business match, public entrance, walking time or site score is implied.

**Before external publication** confirm the applicable timetable terms. [Sofia municipality](https://www.sofia.bg/en/transport-data) and the [city catalogue](https://urbandata.sofia.bg/de/dataset/?license_id=cc-by-sa) identify different licences. Retain the operator credit and links. Confirm the scope of onward commercial redistribution for the MVR mirror and [SofiaPlan material](https://sofiaplan.bg/права-за-ползване-на-материали/) as well. The latter requires visible credit. These are separate sources from OSM and Overture.

## Reproducing the snapshots

The reviewed Python environment used osmium 4.4.0, pyproj 3.8.0, Shapely 2.2.0, pyarrow 27.0.0 and requests 2.34.2. Use archived source bytes matching the hashes in the scripts. The BBBike and MVR downloads rotate, and Overture retains a limited set of releases. A new edition needs revised dates, counts, credits, review dates, cache tag, fixtures and a new database migration. Keep existing applied migrations intact.

From this repository, supply Sofia.osm.pbf, [TrafficAccidents.tsv](https://opendata.yurukov.net/mvr/data/TrafficAccidents.tsv) and the GeoJSON response from SofiaPlan 582. The park script supports cached 70.json and 235.json through --inputs. The candidate builder reads geographic ranges of Overture GeoParquet. The two linked grid guides cover the remaining input files and verification steps.

```sh
python3 scripts/destination_layers.py /path/Sofia.osm.pbf /path/TrafficAccidents.tsv /path/plan582.json --migration /tmp/areas.sql
cmp /tmp/areas.sql ../neofyis-geopulse/migrations/000071_destination_areas.up.sql
python3 scripts/park_gates.py --check
python3 scripts/business_candidates.py
python3 scripts/grid_transform.py
npm test
npm run lint
npm run build
```
