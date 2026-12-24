# Sofia metro project geography

Reviewed 24 December 2026. [Locations](../src/data/metro/locations.ts) contains approximate station areas and illustrative paths in WGS84 longitude, latitude order. The [project records](../src/data/metro/projects.ts) carry names, dates, stages and sources. Nineteen proposed line stops share eighteen locations. Both branches at Simeonovo use the same point.

Use these points for orientation. A straight-line estimate to an area can differ substantially from the eventual walk to an entrance. Paths stop at the last project marker and omit turnbacks and other works. Use published lengths for project descriptions. Keep the entire overlay outside routing, service, footfall and catchment calculations.

## Evidence for each location

| Project | Placement and limitations |
|---|---|
| Obelya | At the railway crossing above the metro, near the two mapped construction entrances on Pancho Vladigerov Blvd. Bus stops farther north also carry the station name. This [infill station](https://www.sofia.bg/bg/web/guest/w/8007379) gets a marker only. |
| Slatina | The [engineering description](https://enex.bg/novini/ideen-proekt-metrodiametar-slatina/) places the junction near Shipka between Orlov Most and Teatralna. Six construction sites match the [council’s locations](https://www.sofia.bg/documents/d/guest/resenia-232_27-03-2025) around Sitnyakovo, Kopernik, Slatinska, Asen Yordanov, Arena Sofia and St Anna Hospital. The [updated name](https://council.sofia.bg/documents/d/guest/r-351-2025) is SK CSKA. Each point is within 10 m of its corresponding OpenStreetMap construction marker. That comparison measures agreement between maps. Survey accuracy remains unknown. |
| Lyulin | Both points follow Tsaritsa Yoanna Blvd west from Lyulin. The [environmental notice](https://www.moew.government.bg/static/media/ups/articles/attachments/%D0%9E%D0%92%D0%9E%D0%A1-12%20%D0%9E%D1%82%D0%B3%D0%BE%D0%B2%D0%BE%D1%80%20%D0%BD%D0%B0%20%D1%83%D0%B2%D0%B5%D0%B4%D0%BE%D0%BC%D0%BB%D0%B5%D0%BD%D0%B8%D0%B583fb8525aa78d33915569fc931f42cd6.pdf#page=1) numbers stations from the western end. Travelling out from the city, the block 302 site comes first, then the area between Dobrinova Skala Blvd and the Ring Road. |
| Studentski Grad | Use [Metropolitan’s published street references][south] for Cherni Vrah at Manchev, the proposed Stefan Savov connection and Simeonovsko Shose at Stranski. Stefan Savov and Vasil Arnaudov do not meet on the current street map. Use the proposed metro site on the Stefan Savov side. The two markers along Stefan Mladenov are between Ishirkov and Uvaliev, and between 8 Dekemvri and Yordan Yosifov, following the [December city planning note, pp. 3–4](https://nag.sofia.bg/FileBrowser/File?path=esoft.portal%2FZAIAVLENIA+ZA+VIZI+-+RAZDEL+PUP%2F2026%2FTsqlosten+plan1%2Fobqsnitelna+zapiska_Redacted.pdf#page=3). |
| Malinova Dolina | Branch at the third Studentski Grad site. Place the [first additional stop][south] on Genov between Freni and Stanchev. Fardel and Bozev end about 95 m apart in the street data. The marker between the ends indicates the proposed junction area. Recheck when the detailed plan is issued. |
| Business Park and Simeonovo | Use the [Ring Road landmarks][south] by Decathlon and by IKEA near Sofia Ring Mall. The hub at the latter is also the third Malinova Dolina stop. These are area estimates pending detailed siting. |

[south]: https://www.economic.bg/bg/a/view/kyde-tochno-shte-bydat-novite-metrostancii-kym-simeonovskija-lift-i-okolovrystnoto

## Source checks for updates

- Street, construction and landmark data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The review used the [BBBike Sofia extract](https://download.bbbike.org/osm/bbbike/Sofia/) from 20 December 2026. Keep the attribution on the map. The original source extract and the application’s approximate locations have separate update cycles.
- The [SofiaPlan lines](https://urbandata.sofia.bg/dataset/subway-lines) and [footprints](https://urbandata.sofia.bg/dataset/subway-stations) date to March 2021. The catalog leaves licensing unspecified. These served as historical cross-checks only. The overlay contains no copied polygons or route files. The [December overview](https://bntnews.bg/f/news/b/1428/c5f6639c4e16042e18988431039f9bc9.jpg) establishes broad connections only. Keep the northern concept off the map until location evidence is available.
- To recheck the joins, use [Sofia Traffic GTFS](https://sofiatraffic.bg/en/info-center/gtfs-danni) for the service date. Select the shape IDs from operating trips. Compare the first vertex of each corridor below to the nearest point of each directed shape in metres. All eight comparisons were below 1 m on 24 December. Preserve the active line’s connection to the planned extension when shapes change. In particular, Business Park and Vitosha tracks extend beyond their passenger stops.

| Corridor | Shape IDs checked | Start of the drawn path |
|---|---|---|
| Slatina | M3_0, M3_1 | Shipka junction, no stop |
| Lyulin | M1_0, M1_1 | Lyulin |
| Studentski Grad | M2_0, M2_1 | Southern limit of Vitosha tracks |
| Business Park | M1_0, M1_1 | Southern limit of Business Park tracks |

When plans change, keep stable IDs. Review the coordinates, station order, shared hub, branch point and language labels together. Hide any marker that loses supporting evidence. Only a verified start of passenger service and matching active trips should move an area into the current network.

## Historical SofiaPlan zones

The Transport 800 m and 1,200 m toggles and the combined historical view all use `sofiaplan_metro_catchments_tiles`. The 24 December local audit found 48 modeled locations, with cumulative polygons starting at zero and ending at 400, 800, 1,200 or 2,000 metres. The three views share the dataset used for location context. The combined popup reports the smallest visible threshold at a point. These modelled areas cannot establish today's walking distance or future access.

The old `_access_800m_tiles` source included three distances. The old `_access_1200m_tiles` source contained only two merged polygons ending at 400 and 800 m. The existing map link keys still resolve. Recheck the score distribution after any SofiaPlan refresh.

```sql
SELECT frombreak, score, count(*) AS polygons, count(DISTINCT facilityid) AS locations
FROM sofiaplan_metro_catchments_tiles
GROUP BY frombreak, score
ORDER BY score;
```

Local Martin tiles encoded these numeric fields as decimal strings such as `1200.0`. Run `node --experimental-test-module-mocks --test tests/metro-zones.test.mjs` to validate MapLibre filters, the combined view and popup selection.
