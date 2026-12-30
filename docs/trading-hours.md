# Competition during my hours

Open the comparison for one to five saved sites. Use the date and Sofia time when the business expects customers. Try a morning and a lunch hour on the same day. Switch between 150 m for nearby alternatives and 500 m for the wider area. The numbers describe the selected minute.

1. Open **Edit categories and roles**. The business type suggests starting roles. For a coffee shop, a bakery may compete for breakfast, a metro entrance may bring visitors and a nearby supermarket can do both. The numbers beside categories count distinct points across the included sites.
2. Compare the three schedule columns. The bar shows the share of all included points listed open, listed closed or unclear. **Check hours** means the entire row lacks usable schedules. A dash means there are no included points for that role. A dual-role point appears in both rows and counts once toward the total.
3. Filter **Places to check** to one site, shared places, a category, role or unclear schedule. Numbers beside distances identify the original site columns. The list shows each mapped point once, nearest first. Open a name to inspect its OpenStreetMap record. Set a specific point’s role to override the category at every site. Choose **Excluded** to bring a point back, or clear all individual roles.
4. Repeat with the actual door marked. Possible locations are scenarios. An unplaced lead or a circle that extends beyond the extract gets no proximity estimate. If the selected points overlap, a shared place is one within reach of at least two eligible pins by straight-line distance. The same coordinates on separate units produce identical memberships.

Only the list filters affect which entries are visible. Time and role changes affect the comparison and the approach preview. The selected roles are temporary. The panel loads a public snapshot and computes distances in the browser. The download and the public record links contain no private site coordinates or notes.

## Worked check

At the Serdika reference point (42.69779587 N, 23.32135773 E), the 500 m circle has 36 mapped cafés. On Wednesday 13 January 2027 at 07:45 the December schedules put seven cafés inside their listed hours, 23 outside and six in the unknown group. At 13:00 those counts are 29, one and six. At the Lyulin reference (42.71860504 N, 23.25678253 E), all four hair salon points lack hours. Check those locations before treating a low count as evidence for expansion.

## Data and method

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [derived database](../public/intelligence/trading-hours-20261226.json) is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [BBBike Sofia extract](https://download.bbbike.org/osm/bbbike/Sofia/) dates to 26 December 2026. Bounds are 23.14–23.525° E and 42.557–42.825° N. Only mapped nodes are included. Building footprints and the independent Overture and GeoPulse sources stay separate. One business can have several point IDs. Some establishments have none.

The [generator](../scripts/trading_hours.py) filters private and prohibited access tags and obvious inactive records. Each of 8,141 distinct nodes takes the first matching category in the table below. Names fall back to a Bulgarian name, brand, or node ID. Of 5,377 nonblank schedules, some may be unreadable. A metro entrance represents a point to check, with no inference about passenger numbers or train service.

| OSM tag | Points | Nonblank hours |
| --- | ---: | ---: |
| amenity=cafe | 614 | 373 |
| shop=bakery | 307 | 219 |
| shop=convenience | 1,095 | 750 |
| shop=supermarket | 329 | 254 |
| shop=hairdresser | 767 | 560 |
| leisure=fitness_centre | 225 | 149 |
| amenity=restaurant | 1,178 | 762 |
| amenity=fast_food | 1,092 | 663 |
| amenity=pharmacy | 556 | 431 |
| shop=clothes | 1,638 | 1,213 |
| amenity=school | 56 | 2 |
| railway=subway_entrance | 284 | 1 |

Distances use a sphere of radius 6,371,008.8 m. The selected radius is inclusive before rounding. Circles cannot establish walking routes, visibility or street crossings. [opening_hours.js](https://github.com/opening-hours/opening_hours.js) 3.17.0 evaluates the selected civil time with Bulgaria as the country for holiday rules. Missing, uncertain, unsupported and unreadable values stay unknown. If the selected wall time cannot be represented, pick another minute. Solar events are unsupported. Verify holiday exceptions, actual trading, duplicates and gaps on site. The source date is the extract date. The last observation of an individual business can be much older.

## Reproduce

Run from the frontend repository with Python 3 and osmium 4.4.0, Node 24 and the project dependencies. The source rotates, so use the archived 26 December file. The generator verifies the input SHA-256. For a new edition, update the date, filename, bounds, counts, checks and credits together.

```sh
python3 scripts/trading_hours.py /path/to/Sofia.osm.pbf --check
node --test tests/trading*.test.mjs
```

Omit `--check` to regenerate the snapshot. Automated checks cover missing and partial pins, identical coordinates, overlapping radii, dual roles, schedule exceptions, API failures, language changes and the worked examples above.
