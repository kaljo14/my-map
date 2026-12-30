# Storefront visits, routes and access checks

In **Business → Saved sites**, open a site and confirm the entrance in **Location and evidence**. Supply the reviewer, evidence source and date. **Storefront counts** and **Routes to the entrance** then accept new observations. District-only leads can already carry opening dates and access notices. Save the site to retain changes. The analysis uses the private site record. Field notes and approach coordinates stay out of public spatial requests and CSV exports.

## Comparing visits

1. Choose a selling period such as 07:45–08:00. Count only passersby on the storefront side of the street, in both directions. Use **+1** and **−1** or enter the observed total, including an explicit zero. Start and duration are manual, in Sofia local time. The editor displays the planned end of the count.
2. Record weather, visibility, queue space and any event that might affect the count. Use the notes for crossings, detours or directional detail. Save up to 20 counts per site.
3. At each other candidate, repeat the count on the same weekday with the same start, duration and weather. Keep the matched times consistent across weeks.
4. Compare the sites. The table shows counts for matching periods at two or more confirmed doors. Additional sites stay visible even when missing that window. Repeat on another comparable day. A duplicate for the same site, date and window contributes only once. The newest entry in the editor is used.
5. The comparison sets aside one-way counts, unknown weather, marked events and periods overlapping a saved access notice. Review all counts individually below the table. Counts measure passersby in the observed period. Purchases, conversion and all-day demand require separate evidence.

Moving a site or resetting its confirmation excludes old counts and approaches from the comparison. They remain attached to their original coordinates in the editor. Restoring those coordinates and confirmation restores the associated evidence.

## Inspecting a route

Choose one of the 12 nearest mapped metro entrances within 2 km, or enter a name and coordinates such as the start of a walk from a car park. Save up to five approaches. The preview runs in the browser against a public graph. The client makes no routing service request with private endpoints. In the diagram, **A** marks the start and **B** the door. North is up. The green line shows a path over mapped links. Dashes connect actual points to graph vertices. These gaps are unverified and excluded from the path length. Orange dots mark crossing nodes. Multiple nodes can describe one crossing. A missing marker gives no assurance that a road can be crossed.

The comparison lists up to eight relevant points within 20 m of the mapped path, ordered by the projection of each point along the path from A. It uses the chosen business roles and scheduled opening hours where available. Check which side each entrance faces and whether it is open. An adjacent shop can be separated by a wall or a road. Mark the date walked and record crossing waits, stairs, barriers, signs or a better alternative in the editor.

The preview finds a short path using A* on a dated extract. It checks starts within 2 km in a straight line and searches for up to 3 km of mapped path. Each endpoint needs a graph vertex within 35 m. The preview withholds a path when an endpoint is outside the extract, the endpoints share one vertex, either lacks a nearby vertex or no route is found within the search limit. Missing paths, changed access, disconnected sidewalks and snaps to the wrong side of a road remain possible. Street centrelines are flagged for pavement checks. Verify accessibility in person. No travel time or step-free access is inferred.

## Planning access during fit-out and opening week

Use [Sofia Municipality roadworks](https://www.sofia.bg/repairs-and-traffic-changes) and [public transport changes](https://www.sofiatraffic.bg/bg/public-transport) to check a site or approach. Record up to ten relevant notices with affected approach, mode, start and end dates, source and optional confirmation date. The app checks **only notices entered on this site**. A road closure can affect deliveries while leaving pedestrians unaffected. No background notices are fetched or sent.

The site badge counts each notice once if it overlaps fit-out or opening week. Fit-out covers the start through opening day inclusive. Without an opening date only the supplied start date is checked. Opening week includes opening day and the following six calendar days. Site comparison additionally flags visit dates, days walked, next-action dates and the date selected for inspection. Filter notices by mode. No recorded conflict leaves actual access unknown.

## Source and reproducibility

The [network](../public/intelligence/field-routes.bin) and [metro entrances](../public/intelligence/field-exits.json) are independent derivatives of the [26 December 2026 BBBike Sofia extract](https://download.bbbike.org/osm/bbbike/Sofia/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The graph has 420,062 vertices and 887,510 directed links. The catalogue has 283 subway entrances. Data cover the rectangle 23.129–23.525° E, 42.557–42.825° N. Only the application's Sofia site bounds are accepted for private endpoints.

The generator retains selected footways, steps, paths, pedestrian areas mapped as lines and streets, using shared OSM node IDs for junctions. It filters access restrictions, conditional permissions, construction, escalators and many uncertain road links. It respects explicit foot direction rules. Intermediate points subdivide long segments every 22 m or less without introducing new connections between ways. Coordinates have approximately one metre of precision. The client uses local planar estimates of 81,900 m per longitude degree and 111,200 m per latitude degree.

Run from the frontend repository with Python and osmium installed, using an archived extract matching the SHA-256 in [the generator](../scripts/field_routes.py).

```sh
python3 scripts/field_routes.py /path/to/Sofia.osm.pbf
node --test tests/field*.test.mjs
```

The gzip payload starts with ASCII LFR1. Little-endian unsigned 32-bit words follow. Read the vertex count N, then N coordinate words, then N+1 offsets into the remaining link words. Longitude is 23 plus the lower 16 bits divided by 100,000. Latitude is 42.5 plus the upper 16 bits divided by 100,000. Each link stores the target index in its low 28 bits. Bits 28–31 indicate a crossing at the destination, steps, a street centreline and a barrier at the destination, respectively.

The automated fixture from [Trapezitsa](https://www.openstreetmap.org/node/4914401867) to [Pirotska](https://www.openstreetmap.org/node/3072156536) returns approximately 203 m of mapped path including steps versus 155 m in a straight line. Both references are public OSM nodes. The test verifies computation only. Field access has not been validated.
