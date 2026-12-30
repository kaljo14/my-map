# Sofia map layers

Updated on 30 December 2026. Start with **Layers** on the map. The original property search, [metro](metro.md), [parking](sofia-parking.md) and opt-in retail workspace remain available.

## Reading the map

Open **Business** in the map header for commercial listings and location intelligence. See [Sofia location intelligence](location-intelligence.md) for the 30 December 2026 additions, sample links, source coverage and refresh instructions. **Retail and destinations**, **Street access and services** and **Land and environment** offer 15 overlays, including [pedestrian traffic by street](street-footfall.md). The 2021 census includes age counts and shares, and scheduled surface transport includes an hour selector.

* **Property market** offers sale and monthly rent separately. Choose a property type and VAT group. Compare median asking prices per square metre or the number of eligible ads. Open a neighborhood for quartiles, observation dates, portal status, counts without pins and links to the contributing ads. These are advertised prices. A rate needs ten eligible ads. Ads can contribute without a pin if they have a specific neighborhood. Unmatched areas stay available in the list. A building or parcel price cannot be inferred from an area median.
* **Surface transport** shows scheduled buses, trams and trolleybuses on the stated Sofia service day. Select a mode or line for directions, platform names, patterns and connections. A missed feed keeps the dated snapshot visible with a warning. Use the operator for real-time information.
* **City and access** includes residents, railway stations, mapped and planned cycleways, health facilities and OSM points. Solid green lines show mapped cycleways. Dashed orange lines show proposals from 2020. A proposed route may have changed or opened since then. In the layers menu, expand **Planning and official maps** for the master plan, flood scenarios and cycling projects. The program does not infer a permit, flood safety, opening date or routing time.
* **Businesses and manual retail** keep the collection date, record age and verification gaps visible. Check individual businesses and manual offers directly. A fresh observation of a portal listing says nothing about a shop's current opening hours. Site comparisons use a 500 m straight-line radius. Parking at the pin means zone membership on the stated edition. Check the parking card for charging hours and exceptions.

One shaded statistic is active at a time. Points and routes can be combined with a shaded layer. If two features overlap, use **Also here**. Escape closes the card. Drawing, district selection, building selection and pin placement take priority.

## Share links and data

The contract lives in [layerCatalog.ts](../src/composables/layerCatalog.ts) and [useMapLink.ts](../src/composables/useMapLink.ts). The pre-refresh contract is frozen in [layer-catalog.test.mjs](../tests/layer-catalog.test.mjs). Of 60 previous keys, 11 still work and 49 have a retirement notice. Replacements use distinct keys. Old links preserve the camera and other supported layers. The standalone `Neighborhoods` layer has been retired. Neighborhood filters, district selection and asking prices still use the same boundaries. The original `CyclingPlanned` key opens the 2020 plan. Showing current asking prices or the census from the notice requires an explicit click.

| Key | Edition and scope | Review |
| --- | --- | --- |
| StreetFootfall | [Relative pedestrian activity](street-footfall.md) on Sofia streets, with 26 December 2026 OSM and 2021 population estimates. Business mode only. | Monthly |
| AskingPrices | The latest successful complete collector scan per portal, with a one-hour publication allowance. Rental weekends use the previous weekday. | Every scan |
| TransitStops, SurfaceLines | [Sofia Traffic GTFS](https://gtfs.sofiatraffic.bg/api/v1/static), dated by active trips in Europe/Sofia. | Daily and after a service change |
| Population2026 | [WorldPop Global2 R2025A v1](https://hub.worldpop.org/doi/10.5258/SOTON/WP00839), Bulgaria 2026 modeled residential population. The Sofia crop includes 1,615 cells. The source raster was aggregated onto the same equal-area 1 km² grid as the census. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). | Quarterly and on new releases |
| Census2021 | [Eurostat GISCO 2021 grid, V3](https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids), 2,002 cells in the Sofia crop, 1 km² each. © European Union 2026. Reprojected from EPSG 3035 with selected age groups. Statistical protection can affect sums. | Quarterly and on new releases |
| RailwayStations | [SofiaPlan 602](https://api.sofiaplan.bg/datasets/602), locations from 2021. 25 of 28 match calls in [BDZ](https://razpisanie.bdz.bg/bg) timetables for 24 December 2026. Sample trains 50111, 10267, 20111, 13203, 10200 and 30111. Recheck the travel date. | Monthly or on a timetable change |
| CyclingPlanned | [SofiaPlan 146](https://api.sofiaplan.bg/datasets/146), 17 February 2020. The 51 proposals include 63 line parts. Each length sums the geodesic lengths of the parts in that feature. The notes describe the original proposals. | Quarterly or on a new plan |
| Cycleways | 678 separately mapped cycleway segments. Length is for the selected segment. Includes neither a complete bike routing graph nor a municipal works schedule. | Monthly |
| HealthFacilities | 1,450 named, mapped pharmacies, clinics, dentists, doctors and hospitals. Near-coincident points and buildings with the same name and type are collapsed. Operating status is unverified. | Monthly |
| OsmPois | 45,728 tagged points, including unnamed facilities, available at zoom 12. This general inventory may overlap specialist layers. | Monthly |

Larger railway circles show more annual passengers. The radius grows by 1.5 pixels for every tenfold increase in traffic, within a 4–10 pixel range. White circles with an orange outline mark missing counts. At zoom 12 and above, labels include the count and reference year where available. Select a station for the split between arrivals and departures. The sum measures passenger movements. It cannot establish station capacity or the number of unique people.

* For 15 stations, [SofiaPlan 602](https://api.sofiaplan.bg/datasets/602) includes both `2019_prist` (arrivals) and `2019_zamin` (departures) from [BDZ](https://sofiaplan.bg/wp-content/uploads/2021/10/I.6_Транспорт_Приложение_Карти.pdf#page=28).
* Владая, Кумарица, Курило and Илиянци use 2016 figures from the [National Railway Infrastructure Company table in Vision for Sofia, p. 155](https://vizia.sofia.bg/wp-content/uploads/2018/01/Доклад_Транспорт.pdf#page=156).
* Световрачене, Яна, Ботунец, Кремиковци, Негован and Локорско lack counts in both sources. These stations retain their timetable links and show an explicit message about missing data.

Cycleways, HealthFacilities and OsmPois are partial extracts of the 19 December 2026 [BBBike Sofia snapshot](https://download.bbbike.org/osm/bbbike/Sofia/). © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Derived OSM data remains available under ODbL 1.0 in the context files and the GeoPulse POI migration. Review open businesses weekly and manual offers monthly. The UI displays overdue reviews for dated reference layers. No automatic date advancement is permitted for a new snapshot.

## Reproduce and test

Use Python with osmium, pyproj and shapely. Supply the original Sofia PBF and dataset 602 GeoJSON. For a railway-only update, omit the PBF argument. The planned routes use dataset 146 and pyproj. The scripts check the reviewed file digests. Before changing an edition, review the rail crosswalk, operating evidence, tags, attribution and dates in the catalogue. Save a new release with updated tests and changelog.

```sh
python3 scripts/context.py /path/to/sofia.osm.pbf /path/to/602.geojson
python3 scripts/cycling_planned.py /path/to/146.geojson
npm ci
npm test
npm run build
```

To regenerate the 2026 estimate, use Python with rasterio 1.5.2 and pyproj 3.8.0. Pass the original [WorldPop Bulgaria 2026 raster](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2026/BGR/v1/100m/constrained/bgr_pop_2026_CN_100m_R2025A_v1.tif) to `python3 scripts/population2026.py`. The script verifies the input digest, uses the census layer's Sofia bounds, and omits cells with no modeled coverage.

Set SOFIA_SURFACE_JSON to the decoded 24 December 2026 API fixture for the optional full-feed test. After upgrading GeoPulse and Martin, use the local stack check to verify both the new and withdrawn endpoints. Keep local/martin.yaml aligned with the Martin ConfigMap.

Before release, test the following links with the app's normal authentication in both languages and both styles.

* /map?layers=PropertyPrices,MetroStops,ParkingZones&lat=42.696&lng=23.321&zoom=14.75
* /map?layers=AskingPrices&pricing=rent&kind=1-bedroom%20apartment&terms=unknown&metric=median
* /map?layers=TransitStops,SurfaceLines&market=off
* /map?layers=Cycleways,CyclingPlanned&market=off&lat=42.691237&lng=23.322033&zoom=15
* /map?layers=RailwayStations&market=off&lat=42.712044&lng=23.320955&zoom=14
* /map?layers=Neighborhoods,Census2021&residents=1000&lat=42.696&lng=23.321&zoom=14
* /map?layers=Population2026&residents=5000&lat=42.696&lng=23.321&zoom=14
* /map?layers=HealthFacilities,OsmPois&facility=pharmacy&poi=health&zoom=15

Confirm a single popup, working alternatives and visible close controls on a phone. Try zero matches, a failed request and Retry. Search and clear the layers, reload a shared link, switch styles and verify that no retired control returns.
