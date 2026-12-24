# Sofia parking layer

Reviewed 24 December 2026. Map coordinates are approximate and local signs govern parking. Use the layer for neighbourhood comparisons. Check individual spaces on the street.

## Current coverage

The [Urban Mobility Centre](https://sofiatraffic.bg/bg/info-center/pochasovo-plateno-parkirane) publishes the current hours, prices, SMS numbers and [hourly parking map](https://d2ftgf10aqtt1f.cloudfront.net/6-1738857144-Prilojenie_9.png). The [resident subzone diagram](https://d2ftgf10aqtt1f.cloudfront.net/6-1738857045-Prilojenie_10.png) supplies the numbers. The [Blue](https://sofiatraffic.bg/bg/info-center/karti-na-podzoni-za-lokalno) and [Green](https://sofiatraffic.bg/bg/info-center/karti-na-podzoni-za-lokalno-1) galleries supply individual maps. The holiday notice applies only to [24–28 December 2026 and 1–3 January 2027](https://sofiatraffic.bg/bg/info-center/zoni-praznici-2026-koledni-novogodishni), in Sofia local time.

The snapshot in `src/data/parking/areas.ts` starts with the 34 component polygons in the geoapi repository's `migrations/seed_parking_zones.sql` from 29 March 2026. It matches each polygon to a subzone against the diagram, fills the omitted portions of subzones 20 and 30 and includes the unnumbered Military Academy parcel on the hourly map. Descriptive area names help people locate a subzone. Their boundaries can differ from neighbourhood boundaries.

Both historic SofiaPlan datasets 291 and 470 mix colours and predate the current map. The frontend no longer assigns colours by table name or relies on the optional parking seed being loaded in production.

## Suspended changes

[Council Decision 883](https://council.sofia.bg/documents/d/guest/r-883-2025#page=24), transitional §2, sets original deadlines. The [court order](https://sac.justice.bg/novini/2026/vas-ostavi-v-sila-opredelenieto-na-administrativen-sad-sofiya-grad-i-okonchateln/) upheld the suspension. The [operator's legal notice](https://sofiatraffic.bg/bg/info-center/normativni-dokumenti) records the stay pending a ruling. No phase has a confirmed new start. Passage of a deadline never changes the active layer.

The planned layer shows changes in hourly coverage and colour. It excludes renumbering that leaves the same colour in place. Eight current green subzones would change to blue, with 31 merging into 9. There are 25 mapped Green additions including the extension of 32. The 14 indicative yellow lines follow the council's Bankya sketch. They represent selected street stretches and nearby car parks, without inferring parking availability along the entire street.

The [adopted subzone diagram](https://council.sofia.bg/documents/d/guest/r-883_pr-2) and [hourly maps](https://council.sofia.bg/documents/d/guest/r-883_pr-1#page=2) are raster plans. The overlays were traced and aligned to the road network. The original deadlines apply by district. Minor boundary discrepancies near district edges are possible. The Serdika deadline only applies within that district.

Roads, district checks and current outlines use [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). The road reference for alignment was the [Sofia extract](https://download.bbbike.org/osm/bbbike/Sofia/) checked 24 December 2026. The map includes attribution.

## Updating

Verify the current operator diagram, implementation notice and court status before promoting an area. Change the records and rules in `src/data/parking`, update the review date and citations, and revise the related tests. Run `npm test` and `npm run build`. Check bilingual cards on the map with `?layers=ParkingZones,ParkingPlans&market=off`. Confirm that a current Green area such as Ivan Vazov displays its current charge separately from the suspended Blue proposal. Verify the Bankya streets with the Bankya plan filter.
