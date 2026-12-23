# Completed work · December 2026

Archived 23 December. A local check records the scope tested at the time. Production verification is called out separately. See the [open monitor work](retail-monitoring.md) and [property matching plan](cadastre-property-plan.md).

## Production release on 23 December 2026

Frontend `817b2dc`, GeoPulse API `4c5f6ed` and infrastructure `3674fe0` are live together. The following figures reflect the offers available during verification.

| Production check | Comparable offers | Median ask | Building evidence |
|---|---:|---:|---|
| Signed-in Monitor · Address.bg 532779 | 277 | €3,353.95/m² | Shared pin, five candidates. Building details opened. |
| API · Address.bg 689055 | 252 | €2,288.54/m² | No pin and no candidates. |

Live 24-hour analytics returned results for both sales and monthly rents. The pre-existing **All scans** timeout for sales remains open and is tracked separately in the MVP roadmap.

## Comparable asking prices and sale building review

- [x] Compare active asking prices per square metre on the map and in Monitor. Each sample uses the same market, district, property category and VAT terms. It excludes the selected property's group, missed observations, land, starting prices and ranges. Pick a portal and an area tolerance of 10%, 20% or 30%. The median and the selected offer's difference from it appear with at least 10 peers. Contributing offers include observation dates and original links.
- [x] Inspect sale listings against the active cadastral dataset. Review up to 25 nearby buildings within 25 m, shared pins, or search by address and ID. A personal building choice stays in the current browser for that account and listing. The review discards stale choices when listing evidence or dataset version changes. No personal selection confirms a building or unit for other users.

Local checks on 23 December included 57 frontend tests, the production build, Go tests, lint and disposable PostGIS fixtures. Chrome used simulated authentication and market data to test rapid listing changes, map and monitor review, saving and removing a choice, stale evidence, comparison filters and phone analytics.

## Price changes and district trends

- [x] Use the monitor's comparison rules in the main map's **Changes** sidebar. Preserve repeated events, neutral updates, dates in Sofia time, old and new asks and the selected event when opening a listing.
- [x] Filter by minimum price cut, search unplaced ads across pages by district, and open each grouped ad's own history. Inventory still counts a grouped property once.
- [x] Compare fixed EUR asking prices for matching ads at two completed scans per portal and district. Show median net change, sample size, separate cut and rise counts, missing days and incomplete coverage. Sales and monthly rents stay separate.

Local verification on 23 December included 54 frontend tests, the production build, Go tests and disposable PostGIS fixtures. A cut followed by a rise back to the original ask counted twice with zero net movement. Chrome checks used simulated authentication and market responses for the sidebar, detail drawer, filters, grouped histories and phone analytics. Signed-in checks of repeated events, grouped ads and district sample counts remain open.

## Market monitor and collection

- [x] Verify the existing Imot.bg integration. Local inventory during this pass included 37,048 Imot sale offers and 17,029 Imot rental offers, across residential, commercial and land categories. The monitor reported 44,070 primary sale and 17,123 primary rental results across all sources.
- [x] Put **Price cut** and **Price rise** on the monitor overview. The activity feed shows native before and after asks and signed amount and percentage. The same classifier drives the monitor map markers, activity filters and analytics. The local sample had two actual price cuts. Rise and incompatible offers are covered in fixtures.
- [x] Add source-scope baseline handling. Preserve raw events and first observed asks. The monitor excludes first successful scan inventory from first-seen activity and surfaces baseline counts in scan history. Daily charts include completed quiet days and distinguish days with incomplete coverage.
- [x] Probe the sale activity revision on open-monitor polling. Local verification measured a 49-byte unchanged probe and approximately 44 MB for a full response following baseline exclusion. A changed revision or failed probe allows a full fetch. The revision includes run starts, completions and grouping changes. A run can trigger a fetch at its start and finish. The probe aggregates run metadata, so measure its database cost as run history grows. The client also does a full fetch at least every 15 minutes while polling and on explicit refresh.
- [x] Add opt-in gzip archival of validated collector JSONL and a read-only CSV export of run coverage and market observations. Exact scan archives are available going forward when the worker archive is enabled. In particular, Imot's existing unchanged-row optimization remains in place. Size archive storage and backups from measured daily volume.

## Retail monitor

- [x] Open the guest workspace on Overview and preserve direct map access.
- [x] Read completed scan events with stable IDs, observed times, old and new terms. Count offers per portal, including unplaced offers. Distinguish missing, withdrawn, historical and relisted.
- [x] Show active inventory, clickable change counts, recent activity and portal health. Preserve filters between counts and feed.
- [x] Support since last visit, today in Sofia, rolling periods and custom dates. Filter activity by source, type, area, price, location and change.
- [x] Add review controls, unread counts, listing details, history, original links and map navigation.
- [x] Show manual additions and latest edits separately from portal offers.
- [x] List, split and full map modes with shared selection and filters. Keep unplaced offers accessible.
- [x] Price labels, clusters, change markers and hover linkage. Separate optional geographic layers.
- [x] Property drawer with timeline, location confidence, possible matches, neighborhood context and notes.
- [x] Watch individual offers and named searches. Show unread matches.
- [x] Save drawn areas as part of named searches in this browser.
- [x] Compare arrivals, withdrawals and price movements by neighborhood over time with drill-downs.
- [x] Show portal totals per scan, neighborhood medians, the middle 50% of priced offers, observed spans and scan coverage.
- [x] Opt-in watchlist alerts on refresh. Deduplicate event IDs in this browser.
- [x] Test empty, failed, running and stale sources. Never represent a failed fetch as zero activity.
- [x] Verify desktop and phone layouts, local map access and browser persistence.
- [x] Run frontend tests and build, Go tests and a local smoke test.

### Local verification log

- 2026-12-18 — Baseline reviewed. GeoPulse stores offer events. The map sidebar currently compares only the latest two terms for active offers. Manual records expose creation and last edit times.

- 2026-12-18 — Local release at /monitor. The existing map is at /map. The monitor uses the opt-in activity=1 response from rental-offers or sale-offers. Withdrawals use the transition run timestamp. The feed uses observed terms for price changes and current listing attributes for property filters. All events currently load in one response. Add server pagination and aggregates if response size grows.
- 2026-12-18 — Frontend build and 32 tests passed. GeoPulse go test ./... passed. Compose smoke checks validated event identities, ordering, locations, histories and map tiles. Observed 75 active commercial offers with 32 unplaced, and 910 apartment offers with 706 unplaced during testing. These are sample counts from the local database, not fixed targets.
- 2026-12-18 — Chrome checks covered navigation, detail drawer, watch and review, saved polygon reload, analytics drill-down, market switch and 390px layout. Mocked empty, stale and failed responses, a watched price reduction, duplicate refresh and an outage after success. Real local scans contained first observations and detail changes. Further lifecycle tests need fixtures for withdrawal and relisting.

## MapLibre migration

- [x] Renderer migration and automated checks. All 51 frontend tests passed and the production build succeeded. The source, entry pages and dependency files contained no Leaflet or MarkerCluster references.
- [x] Signed-in production verification on release `9da6527`. Chrome rendered Sofia streets and attribution at zoom 18.5. Rapid monitor round trips returned to a single map with a working cadastral picker.
- [x] Protected tiles. Both map views now request a current Clerk token for their own application tiles. Zoning and neighborhood tiles returned HTTP 200 after the session aged. Both controls retained their state through dark and light mode.

See the [migration audit and regression checklist](maplibre-migration.md).

## Property picker

- [x] Local picker verification. The active PostGIS delivery `sofia-68134-20261217` contained 162,542 buildings and 872,355 units. In Chrome, **Tools → Choose a building** opened building `68134.105.59.2` from its footprint. On floor 3, unit `.5` showed 76.5 m² and `.6` showed “Not recorded”. The 1 km tab hid the floor controls and Escape closed the picker.
- [x] Production rollout. The signed-in map now serves `sofia-68134-20261217` with 162,542 buildings and 872,355 units. Both production flags are enabled. The local review write path remains disabled.
- [x] Signed-in Chrome checks. Opened [the reference location](https://lonctus.com/map?lat=42.6859399&lng=23.3239464&zoom=18.5), selected the footprint and verified both floor 3 units. Checked the 1 km view, clearing, Escape, the adjacent building `68134.105.60.3`, the empty-coverage message in Plovdiv and selection after rapid navigation. The rental viewport returned HTTP 200 after the database compatibility repair.

This closes the picker milestone. Matching real listings to confirmed buildings and units is tracked separately in the [rental plan](rental-cadastre-plan.md).

### Local implementation · 17 December 2026

The original picker returned empty collections because the local PostGIS database had no active delivery. The earlier CSV path also discarded floor geometry and accepted only two uses. Local Compose now enables both cadastre flags by default. Production was opt-in at this stage.

The active Sofia snapshot covers the 22 district folders under EKATTE 68134 with building and independent object files in [KAIS Open Data](https://kais.cadastre.bg/bg/OpenData). The Bankya and Novi Iskar folders for this code contained only land parcels and related rights. Separate settlements are outside this snapshot. The date is the download date. Source files have different timestamps.

| Local result | Count |
| --- | ---: |
| Buildings | 162,542 |
| Apartments | 645,699 |
| Commercial units (code 550) | 31,726 |
| Other units | 194,930 |
| All selectable units | 872,355 |
| Units with recorded area | 670,098 |

The import leaves 182 distinct source IDs unmatched after requiring a parent building. Review these on refresh. Never infer a parent by proximity. Keep provider archives outside the app and omit ownership files. See [KAIS import and refresh](cadastre-import.md).

## Rental review pilot

### Local release · 17 December 2026

Open **Commercial rentals** in the sidebar. Search by offer ID and choose **Review on cadastre**. The map uses dotted amber outlines for possible buildings. A shared pin or close area is only a lead. Select a building, compare the floor, use and advertised area with the property selector, and follow the original offer link for evidence. In **Choose on map**, the building overview separates nearby pins from confirmed offers. Purple units have a confirmed rental under the active filters.

For offers under **No pin**, the map shows SofiaPlan neighborhood boundaries. 19 offers have a name match. The other two show wider context for Манастирски ливади - изток and Овча купел. The latter shows the named 1 and 2 neighborhoods only. These outlines are search aids. The app never assigns their center to an offer. Use **Find by address or cadastral ID** for indexed Bulgarian address search or an exact four- or five-part identifier. Land listings have neighborhood context only.

#### Review decisions

On the local Compose stack, retrieve the reviewer key in a private terminal from the workspace root.

```sh
docker compose exec api cat /tmp/rental-review.key
```

The key rotates on API startup. **Review decision** accepts a reason and the key. Use **Building overview** to confirm only a building. Selecting an individual property changes the action to confirm that unit. Reject a wrong candidate or reset the offer's decisions to undo a link or rejection. Previous decisions remain in rental_reviews. The local role is shared. Production review writes are disabled and would need individual reviewer authentication.

The current data has no trustworthy structured cadastral identifier. Candidate discovery is automatic. Confirmations require independent evidence and a reviewer. No real offers were confirmed during testing.

#### What runs after each scan

GeoPulse migrations 000050 and 000051 add the decision log, live resolution and candidate views, and indexed address search. The map requests /api/rental-offers?cadastre=1 and refreshes on visibility changes and every minute while enabled. PostGIS computes the current shortlist on read, avoiding a separate worker and stale candidate cache. The existing filtered offer snapshot supplies counts and cards in both directions. No per-footprint network calls are needed.

Reviews are scoped by source, external ID, active dataset, evidence and revision. Price edits retain decisions. Changes to location evidence or lifecycle invalidate prior decisions. A refresh with a different dataset hides previous links. Late and conflicting submissions return HTTP 409. Coordinate-less confirmed offers use a point inside the building for navigation while the raw observation stays intact.

The Address.bg collector caches optional floor details for pinned listings for 24 hours within the collector container. Bulgarian Properties fills missing floors from the property characteristics. A complete rescan raised floor coverage from 20 to 43 offers. The [updated review](rental-cadastre-review.md) includes the refreshed floors. The earlier baseline below records the design inputs.

## Database restore drill

On 23 December the encrypted R2 snapshot `dcec9675` restored into an isolated database in 84 seconds. The check covered roles, grants, the Sofia delivery, rental rows and a PostGIS tile. Full service recovery remains untested. See `map-infra/docs/postgresql.md` in the workspace.

## Loader fix

Merged to frontend main as `a3dddf0` and released in `817b2dc` on 23 December. The startup animation stays in place through map initialization and fades on completion. The build and 51 tests passed. Desktop and mobile Chrome checks used simulated authentication and map responses, including failure, retry and reduced motion.
