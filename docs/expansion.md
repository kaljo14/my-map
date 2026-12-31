# Compare branch coverage and scout similar streets in Sofia

In **Business → Saved sites**, mark operating locations as existing branches in the site editor. Select one or more proposals, open the comparison and choose **Expansion**. The panel includes branches from the visible saved sites even when they are outside the selected proposals. You can switch these branches on and off for this scenario without changing their saved records. A selected site without a pin is listed as excluded.

## Reading the estimates

Choose a 250, 500 or 750 m radius. Each circle includes the centres of [100 m population cells](access-grids.md) up to that projected distance from its pin. Cells inside multiple branch circles count once. The result splits each proposal into residents already covered by any selected branch and residents outside all those branches. Overlap is the percentage already covered within the proposal's population and is undefined for an empty circle. The combined proposal row deduplicates all proposed areas before the same subtraction.

The figures model **2021 residents** using Eurostat totals and WorldPop weights. The standard 500 m report distributes its residents uniformly within larger cells and weights intersections by area. This panel instead includes or excludes whole 100 m cells. The estimates can differ. The app preserves the fractional pin position on the same inverse projection mesh used by the map. Missing data anywhere in the needed set of cell centres withholds the affected estimate. Branches without a pin cannot be subtracted. Changing a pin, radius or street section can move a densely populated cell across the edge.

These are straight-line comparisons. A river, crossing or railway may materially change practical access. Covered residents cannot establish customers, revenue, lost sales or walking times.

An independent check using pyproj and a full scan of the EPSG:3035 grid gives the following 500 m estimates for four test coordinates in central Sofia. The test points represent hypothetical sites.

| Coordinates (longitude, latitude) | Total | Shared with either branch | Additional |
|---|---:|---:|---:|
| Branch A (23.321358, 42.697796) | 5,788 | | |
| Branch B (23.320037, 42.692313) | 10,039 | | |
| Both branches | 14,350 | | |
| Proposal C (23.327, 42.694) | 7,013 | 3,383 | 3,630 |
| Proposal D (23.328, 42.691) | 8,516 | 2,466 | 6,050 |
| Both proposals | 10,966 | 4,052 | 6,914 |

Adding the individual increases would overstate incremental reach by 2,766 residents.

## Choosing streets

Select a reference site whose environment you would like to reproduce. The app identifies the nearest sampled named street section within 200 m and shows its offset. The sample can fall on a different street from the actual entrance. Inspect the map before relying on the comparison.

* The [street sample](../public/intelligence/expansion.json) contains 7,067 sections. For each 150 m square in UTM zone 34N, the generator chooses a named section nearest its centre from those with at least one nearby mapped destination. It ignores section activity rankings. One name can cover very different blocks. Street and district searches include Bulgarian text and the app's Latin transliterations.
* Each section has six measures within 200 m of its midpoint. These are counts of mapped shops, food and drink venues, services, other destinations, transit points and modelled 2021 residents. Transit points can include separate directions or metro entrances. The additional 50 m destination count is a subset of the four non-transit place categories. The street sample excludes destinations inside mapped mall outlines. When at least ten such places are near either section the card prompts a check of direct street access. Missing or outdated mapping and uncertain entrances affect the counts.
* For each measure, divide the absolute difference by the larger of the two values, with a denominator floor of three places or 200 residents to reduce sensitivity to small counts. Average the six differences with equal weights or double the selected measure's weight. Lower differences indicate more similar surroundings. A mean over 0.5 excludes the section. These are product assumptions without empirical sales calibration.
* The search requires at least one additional resident and the selected maximum overlap. It excludes sections within 500 m of the reference midpoint. Keep at most one result for each name, at least 350 m apart. **Most extra residents** reorders the closest 30 qualifying streets by incremental reach. A street's inclusion never implies a vacant unit.
* **Map** opens a business map at the sampled midpoint. **Save target street** opens a draft with a possible pin and no linked ad. Confirm the unit and entrance separately. The district comes from a single containing OpenStreetMap district polygon when known. Ambiguous and uncovered sections leave this blank. The portal may use a different name.
* **Check listings** queries the existing inventory on demand. A 48-sided polygon approximates the selected radius for nearby mapped ads. Only unit-confirmed records receive that label. A second query uses the editable advertised district and no pin. The district list gives leads to call, without any implication of street proximity. Previews display up to four active matches from the first inventory page, skipping ads missed in the most recent scan. Open the full filtered inventory for more results. Verify availability directly.

All proximity and similarity calculations run locally in the browser. Listing previews send the public target polygon, district and commercial search filters to the existing inventory API. They omit the user's portfolio, notes and financial assumptions.

## Reproduction and credits

The 31 December 2026 street release contains 36 buffered vector tiles from zoom 12. Its [Sofia rating](street-footfall.md) leaves the street sample and all place counts unchanged. It uses the 26 December [BBBike Sofia extract](https://download.bbbike.org/osm/bbbike/Sofia/). Use the archived street tiles from this release and the matching extract. The generator verifies the PBF and tile digests and checks the collection contains 63,550 unique feature IDs. Preserve the existing tile files. The generated index is self-contained and adds 440,627 bytes before HTTP compression. The app downloads it only when a pinned site is available in this panel.

The reviewed environment used Python with osmium 4.4.0, pyproj 3.8.0, Shapely 2.2.0 and mapbox-vector-tile 2.3.0. From the frontend checkout run

```sh
python3 scripts/expansion_streets.py /path/to/Sofia.osm.pbf --tiles /path/to/intelligence/footfall --check
node --experimental-test-module-mocks --test tests/expansion.test.mjs
```

Omit `--check` to replace the index. The version 1 rows contain section ID, street and district indices into `names`, longitude and latitude in millionths of a degree, then the six values above in that order, the 50 m destination count and the count excluded inside malls within 200 m. Validate row counts, source revisions, the coverage fixture and the street references together when updating data.

Street locations, district polygons, places and transit points © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [derived street index](../public/intelligence/expansion.json) is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Population © European Union 2026, Eurostat Census 2021 V3, cropped and redistributed with WorldPop Global2 R2025A, University of Southampton, [Bondarenko et al. (2025)](https://doi.org/10.5258/SOTON/WP00839), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [grid metadata](../public/intelligence/grids.json). Eurostat is not responsible for changes or the resulting analysis.
