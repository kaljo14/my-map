# Pedestrian traffic by street · Пешеходен поток по улици

Open **Business → Layers → Retail and destinations → Pedestrian traffic by street** or use the shortcut in commercial listings. Try [Vitosha Boulevard](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&lat=42.692313&lng=23.320037&zoom=15.7) or [a combined score and destination filter](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&footfall=75&minPlaces=25&lat=42.693&lng=23.321&zoom=13.7) locally.

Use the map to shortlist streets. Switch from **Activity score** to [**Places in 200 m**](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&streetBy=places&lat=42.656897&lng=23.315229&zoom=16.5) to colour streets by unweighted mapped destination counts. Both minimum filters still apply. The model score remains available in the popup for context. Tap **Compare this section** and choose another street. The first section stays pinned as A until you clear it or turn off the layer. The pin is local to the current map.

A high score can reflect a busy surrounding area with few destinations near the selected frontage. Compare the 50 m count with the 200 m total, check entrances and crossings and count passers-by on the actual side of the street during comparable trading hours. The listings action uses the district at the tap when identifiable. It cannot confirm a property’s frontage.

**В режим „Бизнес“** изберете „Слоеве“ → „Търговия и обекти“ → „Пешеходен поток по улици“. Сравнете обектите до 50 и до 200 м от средата на участъка. Проверете входовете и пресичанията и пребройте минувачите пред конкретната витрина по едно и също време в различни дни. Оценката служи за подбор на улици и не показва хора на час или очаквани продажби.

[English and Bulgarian guide, data credits and downloads / Указания, източници и данни](../public/intelligence/footfall/method.txt)

## What the counters show · Проверка с броячи

The [June 2024 check](../public/intelligence/footfall/validation.json) used 27 of 36 local counters near 24 sections in Lozenets. It found **no advantage over a simple count of nearby destinations**. The counters cover a small area, appear in multiple pairs and predate the mapped places by over two years. No readings enter the score.

| Comparison | Street model | Unweighted 200 m destination count |
| --- | ---: | ---: |
| All 348 comparable pairs, half credit for predicted ties | 63.2% | 65.9% |
| Same 131 pairs with a model gap of at least 20 | 99 correct | 102 correct |

The unweighted count within 50 m agreed in 51.1% of comparisons. It describes the immediate surroundings and performed poorly as a standalone indicator. Repeating the check while dropping each eligible counter in turn left the 200 m count ahead of the model in all 27 runs. The resulting 61.0–65.8% model agreement and 63.8–69.4% count agreement describe sensitivity to individual devices. They cannot establish accuracy outside this neighbourhood.

For gaps of 1–19 points the model ordered 119 of 213 pairs correctly. Treat small differences as inconclusive. The 20-point split describes this sample and cannot guarantee a better location.

The app highlights a higher-ranked section only for a gap of at least 20, no caution flags or major roads, disjoint scenario ranges and a higher destination count within 200 m. It withheld a preference in 311 of 348 cases. Of the 37 remaining comparisons, 25 agreed with counters and 12 did not. One device appeared in 12 of these comparisons. This is a retrospective check of the rule on the same small sample used while designing it.

**Проверка за юни 2024 г.** При 348 сравнения на данни от 27 брояча в „Лозенец“ моделът съвпада с измереното подреждане в 63,2% от случаите. Простото сравнение на броя обекти до 200 м дава 65,9%. При равни прогнози се начислява половин точка. Едни и същи броячи участват многократно. Резултатите не могат да се обобщят за цяла София.

## How the snapshot works

The 30 December 2026 edition covers 63,550 street sections with 4,602 distinct names. Some sections are unnamed. Of these sections, 61,230 have an estimate and 2,320 have insufficient data, shown as grey dashes.

1. **Network.** The 26 December BBBike Sofia extract yields 160,826 links in UTM zone 34N. Join shared OSM nodes only and divide long sections at up to 110 m. Exclude motorways, trunk roads and explicit walking restrictions. Paths and steps can contribute to the graph even when hidden on the map. A street type describes the mapped road class. It cannot verify safe access.
2. **Places.** [Category rules](../scripts/footfall_places.py) select one role per object and prefer a matched point to a duplicate footprint. Use representative points for remaining areas. Exclude 969 non-transit destinations contained inside mapped malls while retaining the malls themselves. A mall tagged `building=no` does not trigger exclusion. This leaves 26,622 destinations and 3,159 transit points. An entrance facing the street may still belong to an excluded tenant.
3. **Routes.** Link [100 m population cells](access-grids.md) to a vertex within 110 m and destinations and transit within 80 m. Calculate one least-cost path per pair from homes to destinations or transit and from transit to destinations. Costs penalize major roads and steps. Stop at 950 cost metres. Weight targets by category and exp(−cost / 350). Apportion residents or 60 times transit weight to targets with 10 added to the denominator for unassigned demand. Add the strongest assigned parallel path within 18 m to approximate separately mapped pavements. The approach draws on [Sevtsuk’s network flow method](https://doi.org/10.1080/01944363.2020.1864758) with local assumptions.
4. **Street context.** The 50 m destination count is a subset of the 200 m total. Both measure straight-line distance from the midpoint, independently of routing. Transit and residents appear separately. The score uses category weights and linear distance decay to 200 m. Rank positive values separately within each factor, averaging ties. Combine walking routes (40%), destinations (35%), residents (15%) and transit (10%). Round the percentile of each positive composite up to 1–100. Filters leave the ranking unchanged.
5. **Sensitivity.** The range covers five scenarios. Alongside the default, vary route and destination weights to 60/15 or 20/55, or change the local radius to 100 or 300 m with default weights. A narrow range only shows stability under these choices. The first matching caution covers extract edges, mall concentration (at least ten excluded tenants and at least as many as retained destinations), no modelled route flow, no nearby destinations, sections under 10 m or a range spanning at least 20 points. Other errors, such as missing crossings, can affect unflagged sections.

## Rebuild and verify · Възпроизвеждане и проверка

Use the dated PBF and checked-in population grid. The generator verifies source hashes. The Python 3.14 environment below also runs the synthetic counter tests.

```sh
python3 -m venv /tmp/sofia-footfall-env
. /tmp/sofia-footfall-env/bin/activate
python -m pip install osmium==4.4.0 shapely==2.2.0 pyproj==3.8.0 numpy==2.6.0 scipy==1.18.1 mapbox-vector-tile==2.3.0
python scripts/street_footfall.py /path/to/Sofia.osm.pbf
python -m unittest discover -s scripts
node --experimental-test-module-mocks --test tests/intelligence.test.mjs tests/map-sidebar-scope.test.mjs
```

With the archived counters available in the local database, run the [read-only audit](../scripts/validate_footfall.py). Use `--tiles DIR` on the last command to check a candidate tile set. Compare the aggregate output before updating the published report.

```sh
python scripts/validate_footfall.py --sql | \
  docker exec -i lonctus-local-database-1 psql -Xq -v ON_ERROR_STOP=1 -U postgres -d geopulse | \
  python scripts/validate_footfall.py
```

The audit matches a device to its nearest displayed section, requiring a positive score, a distance of at most 20 m and at least 60% of the 2,160 daytime bins. It preserves genuine zeros and drops six duplicate device bins. Each pair uses only shared ten-minute clock bins from 08:00 to 20:00 Sofia time. It excludes same-section pairs and equal observed totals. Timestamp drift and street assignment remain uncertain. For 16 of 27 devices another line was within 2 m of the nearest distance.

The tiles use extent 16,384, XYZ zoom 12 and a 120 Web Mercator metre buffer. Adjacent tiles share feature IDs. Review the bounds, snapshot totals, audit, credits, dates and cache key together for each refresh. Verify that property mode requests no street tiles.
