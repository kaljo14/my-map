# Pedestrian traffic by street · Пешеходен поток по улици

Open **Business → Layers → Retail and destinations → Pedestrian traffic by street** or use the shortcut in commercial listings. Try [Vitosha Boulevard](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&lat=42.692313&lng=23.320037&zoom=15.7) or [a combined score and destination filter](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&footfall=75&minPlaces=25&lat=42.693&lng=23.321&zoom=13.7) locally.

The **Sofia rating** compares sections on a 1–100 scale. The strongest modelled section sets the scale at 100. **Local activity** describes the immediate surroundings using the original citywide percentile bands. Neither calculation uses neighbourhood boundaries.

* **Local activity** keeps neighbourhood hotspots in red and highlights Sofia ratings of 90+ in purple. Try the [95+ filter in Lyulin](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&footfall=95&lat=42.714750&lng=23.259257&zoom=16.5).
* [**Sofia rating**](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&streetBy=city&lat=42.692&lng=23.323&zoom=12.2) colours the entire map by the citywide rating. Try the [90+ filter on Vitosha Boulevard](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&streetBy=city&footfall=90&lat=42.692313&lng=23.320037&zoom=15.4). Saborna Street (section 59967) and Jawaharlal Nehru Boulevard (51392) both rank 96 locally. Their Sofia ratings are 69 and 56 respectively.
* [**Places in 200 m**](http://127.0.0.1:8888/business?market=rent&panel=layers&layers=StreetFootfall&streetBy=places&lat=42.656897&lng=23.315229&zoom=16.5) shows unweighted destination counts.

**Local main streets** have a thicker line with a dark outline in both activity views. The highlight follows a sustained stretch of estimated pedestrian traffic. The colour still shows the selected measure. Zoom to 13 or closer to see the name, or tap the outline. Try [Mladost](http://127.0.0.1:8888/business?market=rent&panel=closed&layers=StreetFootfall&streetBy=city&lat=42.653&lng=23.373&zoom=14.5) or [Bankya](http://127.0.0.1:8888/business?market=rent&panel=closed&layers=StreetFootfall&lat=42.708&lng=23.144&zoom=14.5). Large neighbourhoods can have multiple highlights. Areas with little evidence may have none.

The minimum score applies to the Sofia rating in the city view and local activity in both other views. The minimum place count applies everywhere. Tap a section to see its Sofia rating and local activity band. **Compare this section** pins it as A until you clear it or turn off the layer. The comparison advice uses the Sofia rating in every view.

A high score can reflect a busy surrounding area with few destinations near the selected frontage. Compare the 50 m count with the 200 m total, check entrances and crossings and count passers-by on the actual side of the street during comparable trading hours. The listings action uses the district at the tap when identifiable. It cannot confirm a property’s frontage.

**В режим „Бизнес“** изберете „Слоеве“ → „Търговия и обекти“ → „Пешеходен поток по улици“. В двата изгледа за поток по-дебелите линии с тъмен контур показват главните улици в района според модела. „Местен поток“ показва оживените улици в кварталите в червено, а участъците с оценка за София поне 90 в лилаво. „Оценка за София“ отчита и потока по същата улица, както и гъстотата на обектите до 1 км. Изберете този изглед с филтър 90+, за да видите само най-оживените участъци според модела. Сравнете обектите до 50 и до 200 м от средата на участъка. Проверете входовете и пресичанията и пребройте минувачите пред конкретната витрина по едно и също време в различни дни. Оценката служи за подбор на улици и не показва хора на час или очаквани продажби.

[English and Bulgarian guide, data credits and downloads / Указания, източници и данни](../public/intelligence/footfall/method.txt)

## Checks against observed traffic · Проверка с броячи

The two largest weekday pedestrian counts on the map in [Gehl’s 2017 study of central Sofia](https://whata.org/files/Sofia_Jan%20Gehl_report_2017.pdf#page=40) were on Vitosha Boulevard. We used that pattern as a historical check during design. In this snapshot the pedestrian part of Vitosha contains all 19 sections rated 90 or higher, including the only 100. Graf Ignatiev Street peaks at 88. The model uses the same formula for every street. The study cannot establish current traffic levels.

The [June 2024 check](../public/intelligence/footfall/validation.json) used 27 of 36 local counters near 24 sections in Lozenets. It found **no advantage over a simple count of nearby destinations**. The counters cover a small area, appear in multiple pairs and predate the mapped places by over two years. No readings enter the score.

| Comparison | Sofia rating | Unweighted 200 m destination count |
| --- | ---: | ---: |
| All 348 comparable pairs, half credit for predicted ties | 63.6% | 65.9% |
| Same 83 pairs with a Sofia rating gap of at least 20 | 71 correct | 71 correct |

Local activity agreed in 63.2% of all 348 comparisons. The unweighted count within 50 m agreed in 51.1% of comparisons. It describes the immediate surroundings and performed poorly as a standalone indicator. Repeating the check while dropping each eligible counter in turn left the 200 m count ahead of the model in all 27 runs. The resulting 61.5–66.3% agreement for the Sofia rating and 63.8–69.4% count agreement describe sensitivity to individual devices. They cannot establish accuracy outside this neighbourhood.

For gaps of 1–19 points the Sofia rating ordered 144 of 252 pairs correctly. Treat small differences as inconclusive. The 20-point split describes this sample and cannot guarantee a better location.

The app highlights a higher-ranked section only for a gap of at least 20, no caution flags or major roads, disjoint scenario ranges and a higher destination count within 200 m. It withheld a preference in 332 of 348 cases. Of the 16 remaining comparisons, 11 agreed with counters and five did not. One device appeared in seven of these comparisons. This is a retrospective check of the rule on the same small sample used while designing it.

**Проверка за юни 2024 г.** При 348 сравнения на данни от 27 брояча в „Лозенец“ оценката за София съвпада с измереното подреждане в 63,6% от случаите, а местният поток в 63,2%. Простото сравнение на броя обекти до 200 м дава 65,9%. При равни прогнози се начислява половин точка. Едни и същи броячи участват многократно. Резултатите не могат да се обобщят за цяла София.

## How the snapshot works

The 31 December 2026 edition covers 63,550 street sections with 4,602 distinct names. Some sections are unnamed. Of these sections, 61,230 have an estimate and 2,320 have insufficient data, shown as grey dashes.

1. **Network.** The 26 December BBBike Sofia extract yields 160,826 links in UTM zone 34N. Join shared OSM nodes only and divide long sections at up to 110 m. Exclude motorways, trunk roads and explicit walking restrictions. Paths and steps can contribute to the graph even when hidden on the map. A street type describes the mapped road class. It cannot verify safe access.
2. **Places.** [Category rules](../scripts/footfall_places.py) select one role per object and prefer a matched point to a duplicate footprint. Use representative points for remaining areas. Exclude 969 non-transit destinations contained inside mapped malls while retaining the malls themselves. A mall tagged `building=no` does not trigger exclusion. This leaves 26,622 destinations and 3,159 transit points. An entrance facing the street may still belong to an excluded tenant.
3. **Routes.** Link [100 m population cells](access-grids.md) to a vertex within 110 m and destinations and transit within 80 m. Calculate one least-cost path per pair from homes to destinations or transit and from transit to destinations. Costs penalize major roads and steps. Stop at 950 cost metres. Weight targets by category and exp(−cost / 350). Apportion residents or 60 times transit weight to targets with 10 added to the denominator for unassigned demand. Add the strongest assigned parallel path within 18 m to approximate separately mapped pavements. The approach draws on [Sevtsuk’s network flow method](https://doi.org/10.1080/01944363.2020.1864758) with local assumptions.
4. **Local activity (`local`).** The 50 m destination count is a subset of the 200 m total. Both measure straight-line distance from the midpoint, independently of routing. Transit and residents appear separately. The score uses category weights and linear distance decay to 200 m. Rank positive values separately within each factor, averaging ties. Combine walking routes (40%), destinations (35%), residents (15%) and transit (10%). Round the percentile of each positive composite up to 1–100. This preserves the 30 December map for all 63,550 sections, including 3,674 at 95 or above.
5. **Wider area (`density`).** Each non-transit destination within 1 km of the midpoint contributes a weight that falls linearly from 1 to 0 at the edge. Scale the sum against the highest sum in Sofia, from 0 to 100.
6. **Flow along the street (`corridor`).** Group by street name and separate pedestrian sections from mixed traffic. Unnamed streets receive no corridor term. For each midpoint, take modelled route flow on sections in the same group within 400 m. Weight each by section length and a linear distance factor that reaches zero at 400 m. Divide the weighted sum by the greater of 400 m and the sum of those weights. This limits the influence of isolated short sections. Multiply by density and apply half weight for mixed traffic. Scale the result against the strongest corridor, from 0 to 100.
7. **Sofia rating (`score`).** Use the unrounded local composite and unrounded area and street measures. Calculate `activity × (1 + 0.25 × density / 100) + 0.5 × corridor`. Sections without local evidence remain unscored. Divide by the highest combined value in Sofia and round to the nearest point on a 1–100 scale. This preserves differences at the top even when many sections share the same local percentile. The weights and radii are modelling choices. Filtering and zooming leave the scores unchanged.
8. **Sensitivity.** The range covers five Sofia rating scenarios with the same area density and corridor values. Each scenario uses its own citywide maximum. Alongside the default, vary route and destination weights to 60/15 or 20/55, or change the local radius to 100 or 300 m with default weights. A narrow range only shows stability under these choices. The first matching caution covers extract edges, mall concentration (at least ten excluded tenants and at least as many as retained destinations), no modelled route flow, no nearby destinations, sections under 10 m or a range spanning at least 20 points. Other errors, such as missing crossings, can affect unflagged sections.

### Identifying local main streets

This is a display rule. It leaves both scores, the comparison advice and the filters unchanged.

1. Smooth the Sofia rating over 400 m along sections with the same name and pedestrian status. Use the same length and distance weights as for the corridor. For ranking, retain the 400 m minimum denominator to reduce the influence of short streets.
2. Consider sections with a local rank of 50 or more, at least three destinations within 200 m and no caution flag. Select the highest sustained rating within 500 m among eligible sections. Break exact ties by section ID. Use straight-line distances between midpoints throughout.
3. Within that radius follow the same named street and pedestrian status. Include scored sections with a weighted mean at least 85% of the mean at the selected point. These means use the available street length, so a busy street can stay highlighted to its end. Require at least 200 m of qualifying sections in total.
4. The tiles encode ordinary sections as `main=0`, highlighted sections as `main=1` and name locations as `main=2`. This edition has 125 name locations and 2,095 highlighted sections including the name locations. Map filters hide any sections and labels that fail the active thresholds. The labels describe estimated pedestrian activity and have no administrative meaning.

## Rebuild and verify · Възпроизвеждане и проверка

Use the dated PBF and checked-in population grid. The generator verifies source hashes. The Python 3.14 environment below also runs the synthetic counter tests.

```sh
python3 -m venv /tmp/sofia-footfall-env
. /tmp/sofia-footfall-env/bin/activate
python -m pip install osmium==4.4.0 shapely==2.2.0 pyproj==3.8.0 numpy==2.6.0 scipy==1.18.1 mapbox-vector-tile==2.3.0
python scripts/street_footfall.py /path/to/Sofia.osm.pbf
python scripts/expansion_streets.py /path/to/Sofia.osm.pbf --check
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
