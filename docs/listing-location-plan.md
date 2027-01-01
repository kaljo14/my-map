# Sofia listing location plan

## Sofia commercial review on 31 December 2026

This update uses a separate commercial subset of the 30 December snapshot. The backend worktree contains the full methods and tables in `quality/REPORT.md` and reproduction commands in `quality/README.md`. The detail fields require API migration 72. Older responses without the fields still work.

| Commercial market | Active | Saved approximate points | Points passing map validation | Without an outline or valid pin before → after |
|---|---:|---:|---:|---:|
| Rent | 4,709 | 46 | 42 | 313 → 302 |
| Sale | 2,574 | 0 | 0 | 231 → 227 |

ПЗ Илиянци, ПЗ Хладилника and ж.гр.Зоопарк now resolve to the corresponding existing outlines. These 15 offers have area-level coverage. No coordinates were added. Broader district matches and ambiguous industrial areas remain unresolved.

The paired backend now applies the commercial portal-point check before loading a page, grouping map cells or counting results. Four rentals whose saved points conflict with the advertised neighborhood remain accessible under No pin. The rental split is 42 mapped and 4,667 without a usable point. For the 204-shop pilot it is five and 199. A passing point remains approximate. These counts do not represent verified entrances or include later manual building choices.

The app also checks coordinates on receipt. An API veto clears provisional building matches. Independent confirmations survive. A delayed map style now renders the latest loaded snapshot as soon as the style can accept layers, even while unrelated tiles are pending. Group counts use a separate GeoJSON source containing just geometry, count and the aggregate flag. Waiting for the label font no longer blocks the underlying marker. The displayed count can still arrive later. The companion API uses the same district groups and polygons. Export them from this worktree using `node local/export-market-pins.mjs` and compare against `internal/handler/commercial_pins.json` in the backend before deployment. See its `quality/README.md` for historical and synthetic parity checks.

Use the screened listing point for commercial search membership, including a replacement that has passed the separate location approval workflow. An explicit building selection on the review screen can open on request and does not change the listing's filter. A drawn search includes boundary points at the server's coordinate precision. District coverage uses the original SofiaPlan buffers and a separate boundary convention. Filtering a small area cannot establish the position of an unplaced offer.

Commercial detail can show an attributed street hint, a dated level or VAT note and explicit building fields. The viewer distinguishes source labels from provisional text and contradictions. It keeps non-charge separate from included and excluded VAT, leaves the saved price intact, and rejects stale evidence and contradictory street spellings. Neither a street nor a possible duplicate affects the selected point. A duplicate suggestion is for a separate review of the other listing. Never borrow its pin, area, price, floor or VAT.

Use `npm test` for component and data guards. With Google Chrome and a local Playwright package, `node tests/commercial-smoke.mjs /path/to/playwright-project` runs the bilingual synthetic presentation checks at mobile and desktop widths. The path is the directory containing the Playwright project's package.json. An optional second directory receives two-language screenshots. Run `node tests/commercial-map-smoke.mjs /path/to/playwright-project` to test the guest map with delayed tiles, delayed listings and delayed group fonts. Both tests only load local fixtures.

## Implementation results on 23 December 2026

The local build includes area groups, coverage by portal, the offline map check and a separate review process for proposed points. The API repository documents the review process in `scraper/location_review.md`. Its sample of 100 readable rentals and 100 readable sales produced no eligible property points. The existing cross-portal pair for Толстой had a donor point in Център. It failed district validation. No derived pins were released.

Analytics uses saved coordinates. The offline report runs the browser pin checks and retries rejected coordinates at neighborhood level. These figures come from the same local city inventory. The offline counts exclude any later manual building selection and do not depend on map zoom.

| Market | Active | Saved pins | Neighborhood only with saved pins excluded | Combined | Pins passing map validation |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sales | 44,117 | 6,252 | 34,241 | 91.8% | 6,090 |
| Rentals | 17,123 | 43 | 15,472 | 90.6% | 40 |

The reviewed boundary groups make 1,722 additional listings browsable. Selecting с. Лозен highlights both Горни Лозен and Долни Лозен while each specific village remains independently selectable. Овча купел has only the numbered subdivision boundaries in this layer. Оборище lacks a corresponding outline. Both broad names remain unmatched.

### Reproduce the map check

Use the frontend repository with dependencies installed. The first command works before migration 61 and records only listing keys and visibility flags in a new private file. The second runs against migration 61 and measures gains and losses on the intersection of the two active inventories. Omit the comparison argument for current totals. Keep the snapshot outside the repository.

```sh
psql -XAt -v ON_ERROR_STOP=1 -v baseline=1 "$DATABASE_URL" -f local/location-report.sql |
  node local/location-report.mjs --save /tmp/sofia-pin-baseline.json
psql -XAt -v ON_ERROR_STOP=1 "$DATABASE_URL" -f local/location-report.sql |
  node local/location-report.mjs --compare /tmp/sofia-pin-baseline.json
```

## Baseline on 23 December 2026

The local city snapshot has 61,240 active listings after grouping duplicates. Use the same market, filters and active inventory for all three measures. Count each listing once at its best supported precision. A saved portal pin may be approximate. The map can suppress implausible coordinates.

| Market | Active | Saved pin | Neighborhood only | Unmatched | Pin or neighborhood |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sales | 44,117 | 6,252 | 32,790 | 5,075 | 88.5% |
| Rentals | 17,123 | 43 | 15,201 | 1,879 | 89.0% |

Imot.bg supplies 37,096 sales and 17,029 rentals in this snapshot. All have a neighborhood and none have saved coordinates. Six detail pages sampled across three districts contained the same structured street address and no Sofia coordinate pair. Exclude site and agency addresses. The sample does not establish how often usable property locations appear across the portal.

## 1. Make neighborhood-only listings accessible

Analytics now separates listings with saved coordinates from those with a unique, allowed SofiaPlan neighborhood match. Select a neighborhood to open the split map and filtered list. Keep the area boundary visible without placing a marker at its center. Count listings outside those categories as unmatched.

Review unmatched names by volume, starting with Овча купел and Оборище. Check the original boundary labels and geometry before adding aliases. Where a broad label spans several subdivisions, use a reviewed group of boundaries or leave it unmatched. Preserve ambiguous names for review.

## 2. Measure the potential for additional pins

Sample 100 active Imot.bg sales and 100 rentals across neighborhoods and property types during normal permitted gallery fetches. Include listings with and without street hints in their URLs. Record only the listing ID, evidence category and validation outcome in the audit. Count usable property-specific pins, full numbered addresses, street-only hints, generic addresses and missing evidence separately. Report yield for each market before setting a pin target.

Detect repeated coordinates shared across unrelated neighborhoods and reject contact details, agency locations and default map centers. Verify that every point belongs to the property listing. Street names without numbers can support a street-level view only. Never assign a street midpoint as a property pin.

## 3. Validate and publish supported locations

Use the [cadastre matching plan](cadastre-property-plan.md) to check explicit building identifiers and complete property addresses against the local Sofia cadastre. Test district consistency, uniqueness and conflicting evidence. Send ambiguous cases to review. Reuse coordinates from a second portal only after confirming that both listings describe the same property. Keep the source, precision, rule version and evidence fingerprint separate from the original scraped observation.

Run a review-only trial before updating map results. Manually check the first 100 proposed additions per rule or all proposals when fewer are available. Hold a rule for investigation if a proposed pin identifies a different property. Recheck matches when a listing changes and provide a way to remove derived pins independently of source data.

Track newly verified pins, rejected pins, area-only listings and unmatched listings by portal and market. Measure the percentage of active listings that pass map validation separately from saved coordinate coverage. Compare before and after on the same listing IDs to isolate improvements from changes in inventory.
