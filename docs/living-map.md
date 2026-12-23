# Historical handoff · from Sofia snapshots to a living commercial property map

See the [December archive](completed-2026-12.md) for subsequent milestones. This document preserves the original proposals.

Handoff dated 2026-12-16. Phase 1 covers local development. Phase 2 begins with a local collector and replay path. Later rollout steps remain proposals. No scraper, import endpoint, migration, cluster operation or scheduled job was run during this audit.

## Product goal

When a Sofia commercial space appears, show the original offer, when we first saw it, the latest asking terms, confidence in its position and relevant neighborhood context. Keep an unplaced queue so a good offer never disappears just because the portal omitted a pin. Let someone reviewing the map answer “what changed since yesterday?” without opening each portal.

Start with rentals because the two existing collectors target rentals. Store sale separately from rent from day one. Assume Sofia city and commercial uses including shops, offices and warehouses until search scope is refined. Keep transaction type, monthly rent, total sale price, currency, VAT basis and area distinct. Do not rank mixed units together.

## Phase 1 · current state and reproduction

Use [the local runbook](../README.md). Work from my-map with sibling neofyis-geopulse, map-infra, internal-docs and backups. Preserve existing dirty Docker, env and infrastructure work. No changes to the deployment model are required for local development.

- The original frontend dev Compose file points to an absolute path on one Mac and expects external backends. Normal startup uses Clerk, a remote style fetch, several Vite proxies, and a Martin catalog discovered from the DB. Fresh migrations alone cannot reproduce a populated map.
- The separate local entry mounts the real Vue MapView, Pinia stores, MapLibre and deck.gl. It supplies read-only responses and a simplified street style. BulgarianProperties temporarily uses the Retail layer for visualization only. No account or database is created. Input files are trusted local snapshots, and the HTML contains embedded data. Keep it private.
- Run `docker compose up --build --wait` from the workspace root or my-map and open [the local map](http://127.0.0.1:8888/). The guest entry uses GeoPulse and Martin with the restored database. The legacy Clerk workflow remains optional. Keep the dev ports private. Local services omit Envoy.
- The local restore reached migration 44 with a clean schema and all materialized views populated. API reads returned 38 positioned Address.bg offers, 19 BulgarianProperties offers, seven retail records and 2,714 places. The income and zoning tile checks passed. These checks cover the April snapshot only. Production contents and Clerk login remain unverified.

### Evidence from disk

Counted COPY rows in the April 1 SQL and inspected decompressed table payloads in the April 19 PostgreSQL custom archive. This is a file-level audit. Confirm by querying the restored database before relying on constraints or derived view freshness.

| Dataset | April 1 SQL | April 19 geopulse.dump | Interpretation |
| --- | ---: | ---: | --- |
| Migration version, clean | 25 | 44 | The current last migration is 000044 |
| Address.bg | absent | 51 | 38 mapped, 13 missing location |
| BulgarianProperties | absent | 19 | 19 mapped |
| Manual retail listings | absent | 7 | Separate from automated offers |
| Places | 2,708 | 2,714 | Later scrape dates span Nov 18, 2025 to Apr 3, 2026 |
| SofiaPlan tables | 36 | 45 | Table count alone says little about freshness |
| Neighborhoods / property prices / zoning | 310 / 2,830 / 12,306 | 310 / 2,830 / 12,306 | Equal counts cannot establish unchanged geometry or prices |
| Zoning parameters / parking_zones | 0 / 0 | 0 / 0 | Investigate upstream shape and loader logs before treating as coverage |
| Pedestrian sensors / readings | absent | 36 / 125,606 | Check measurement dates and sensor uptime before using estimates |

The standalone preview uses the April 1 backup for 16,865 selected street segments and places (1,488 grocery stores, 500 gyms, 366 barbershops and 354 car washes). Other available context includes 22,539 OSM POIs, 112,883 population cells, 4,359 GTFS stops, 305,500 SofiaPlan pedestrian syntax records, 24 income rows and 24 business turnover rows. Treat the latter as area context. They cannot establish foot traffic at a particular storefront.

The two tracked scraper JSONL files match the later dump's source totals and scrape dates. The April 3 Address.bg file has 23 shops, 19 offices, seven workshop/storage offers and two office building/shopping centre offers. Of 51 records, 36 locations came from search, two from geocoding and 13 are unknown. The April 15 BulgarianProperties file has 15 shops and four office offers, all with detail-page coordinates. Three have missing or zero prices. There are 70 distinct source URLs and 57 positioned offers (81.4%). Neither the number of unique physical properties nor current availability can be inferred. Even a portal pin can be deliberately approximate.

After local restore, run this from my-map to verify the baseline and inspect unpopulated views.

```sh
docker compose -p lonctus-local -f local/compose.yaml exec -T database psql -U postgres -d geopulse -v ON_ERROR_STOP=1 <<'SQL'
SELECT * FROM schema_migrations;
SELECT geo_source, count(*), count(location), max(scraped_at) FROM adres_locations GROUP BY 1;
SELECT geo_source, count(*), count(location), max(scraped_at) FROM bgproperties_locations GROUP BY 1;
SELECT count(*) FROM retail_listings;
SELECT category, count(*), max(scraped_at) FROM places GROUP BY 1;
SELECT count(*) FROM sofiaplan_zoning_params;
SELECT matviewname, ispopulated FROM pg_matviews WHERE schemaname='public' ORDER BY 1;
SQL
```

### Where data stopped at the Phase 1 audit

| Surface | Verified behavior | Consequence |
| --- | --- | --- |
| neofyis-geopulse/scraper/scrape_address.py | Upserts by offer_id. Exceptions can roll back earlier work and continue. | Missing offers have no reliable retirement history. |
| scraper/scrape_bgproperties.py | Deletes rows before inserting, conflicts on URL, rolls back and continues on row errors. | A short crawl can replace useful data. A failed row can lose earlier writes. |
| cmd/main.go and internal/store/*locations.go | Two handwritten GET routes filter null coordinates. Manual retail has separate CRUD. | Unplaced offers disappear from map reads. The frontend has Address.bg and Retail layers but no corresponding BulgarianProperties client, layer or Vite proxy. |
| src/composables/useAdresLocationsLayer.ts and useRetailListingsLayer.ts | Popups interpolate fields and links into HTML. Layer data is cached. | External text needs safe rendering and the open map needs a refresh policy. |
| internal/app/sofiaplan.go and internal/store/sofiaplan.go | 45 configured datasets. Background loop logs individual failures and continues. Truncation precedes streamed inserts. | An accepted request or final log can conceal a failed or partial layer. |
| migrations/000029, 000035, 000043 | Tile materializations depend on imported data. | Updating a base table can leave the served layer stale. |
| map-infra/apps/places-scraper | Deployment, ingress and Envoy configuration for GeoPulse. | The name does not imply scheduled property collection. The Python scripts are separate. |

## Phase 2 · Address.bg collection and publication

### First PR · collect listings directly from Address.bg

The input is the public Sofia commercial rental search on Address.bg. No partner API, export, user file or AI extraction service is needed. Use a deterministic Python collector with the existing estate type filter and a Go CLI that can run the collector directly or replay its versioned output.

1. Check source terms, robots rules and permitted retention before live use. Make network access explicit. Use one rate-limited worker, bounded retries and same-origin links. Stop on access denial, redirects or challenge pages.
2. Parse the HTML-encoded Vue `:offers-object` attribute on each search page. Verify page numbers, stable totals, distinct IDs and terminal coverage. For offers missing a pin, inspect their detail page for map coordinates and floor. Keep unknown locations unplaced. Never save contact fields, descriptions or raw HTML.
3. Stream a versioned scan with source time and completion evidence to the same validator and transactional writer as replay. Preserve the previous state on any incomplete scan. Keep the existing map routes and tables untouched.
4. Test search and detail pages with synthetic HTML and a mock HTTP transport, including failures mid-crawl. Test the whole collector-to-PostGIS path locally. Verify live markup and coverage in an authorized shadow pilot before scheduling.

### Live verification · 2026-12-16

With owner authorization, the collector matched all 50 offers to HTML links across three live Sofia search pages. Publication into disposable PostGIS produced 29 valid pins and 21 unplaced offers after detail checks. The current filter includes two land plots. Review that scope before enabling regular collection. The test did not change map reads or production data. The next rollout check is a sustained shadow comparison before enabling any scheduled publication.

### Persistent local map · 2026-12-16

The local Compose API migrated the restored volume to 45. A manual live collection published 50 rentals, 29 positioned and 21 unplaced. The guest map reads `/api/local/address-offers` and refreshes the projection every minute while visible. Use the [local runbook](../README.md) to collect again. The old API still serves the April pins. The local Compose scheduler now collects every 30 minutes, separately from disposable replay. No production rollout is enabled.

Migration 46 preserves the 51 original April observations for comparison. The first December scan matched 21 by offer ID, including eight lower and two higher asking rents. Thirty older offers remain in Archive. Two of the ten rent changes also had area changes. The UI shows the first observations and rent or area changes with timestamps and EUR/m². Full observations are retained even on unchanged scans. No prices are inferred for the gap between April and December.

### BulgarianProperties and unified local map · 2026-12-16

The local Compose stack runs separate Address.bg and BulgarianProperties workers every 30 minutes. Migration 47 preserves 19 historical BulgarianProperties listings. The public Sofia shop catalogue returned 56 cards across two pages, of which 14 were monthly rentals. All 14 had approximate pins. Four matched April IDs and URLs, and 15 remained historical. The shop catalogue includes some offices and restaurants. Broader office and warehouse coverage remains unverified.

The shared writer isolates source identity, completeness checks, cursors, events and lifecycle state. The local `/api/local/rental-offers` endpoint serves both portals with separate scan clocks. **Commercial rentals** showed 64 current offers, 43 positioned, 21 unplaced and 45 archived. Filter by portal, type, maximum asking rent or minimum area. Starting prices and area ranges are labeled. Possible matches require different portals, compatible floor and type, distance within 100 m and area difference within 3%. These suggestions never merge offers.

Next, verify ongoing coverage and removals, review potential matches, add stale-source indicators and formalize the shared read contract and pagination before production rollout. No production cluster changes have been made.

### First PR · offline acceptance

In **neofyis-geopulse**, run `sh test/address-ingest.sh` after installing the scraper requirements as described in the backend README. This uses synthetic HTML, a simulated HTTP client and a fresh PostGIS container. The live path is `go run ./cmd/ingest collect --live --dry-run` with the Python environment activated, after access review. It needs no import file. The legacy scraper entry point now requires explicit live mode and emits observations only.

Migration 000045 adds the ingestion tables alongside the legacy listings. Validate two identical imports, a price change, a malformed final row, an interrupted commit, overlapping runs, a large count drop, withdrawal and relisting. Check first-seen time, unplaced offers, the event log and cursor. Local writes require an explicitly marked disposable database. Do not schedule, enable alerts or change map reads at this boundary.

### Storage and publication contract

Use Postgres/PostGIS and one bounded worker initially. Keep Python for HTML parsing and Go for durable publication and read APIs. Reuse existing infrastructure. Introduce a queue service only if measured backlogs justify it.

| Proposed relation | Minimum invariants |
| --- | --- |
| sources | Stable key, owner, allowed scope, fetch policy, parser version, expected cadence, enabled flag and last successful cursor |
| ingestion_runs | UUID, source, scope fingerprint, mode, start/end UTC, parser version, page counts, content hash, artifact reference, counts, status and error. Unique retry key and a lease per source/scope |
| offer_observations | Immutable run, source ID, observed UTC, optional published UTC, canonical URL, normalized fields, content hash, location provenance and quality. Unique per run and external ID |
| offers | Unique (source, external_id), first/last seen, last changed, last complete run, missing count, lifecycle, current observation, optional property group and nullable Point 4326. GiST location and B-tree change cursor |
| offer_events / outbox | Stable event ID, observation, transition, old/new values and delivery state. Uniqueness by observation and transition. Alert delivery retries do not duplicate events |
| dataset_versions | Dataset, upstream date, retrieved UTC, hash, validation summary, active version, previous version and tile publication status |

- Fetch with explicit timeouts, per-domain limits, backoff with jitter and Retry-After support. Prefer permitted APIs, feeds and conditional requests. Review each source's terms, access and retention before enabling it. Stop on denied access, challenge pages or schema drift. Log counts and diagnostic codes, never credentials. Keep permitted raw artifacts private with a short expiry. Preserve hashes and parser versions for reproducibility.
- Track requested area, category, page cursor and terminal page evidence. A failed detail request, repeated page, unexpected empty result, changed scope or unexplained count collapse makes the run incomplete. Stage and compare with the previous complete run for that same scope. Initially require review for a drop over 30%. Calibrate after observing normal variation. Mark stale runs failed when their lease expires.
- Validate source IDs, currency, period, positive area, plausible bounds and coordinate order. Handle null price as unknown and preserve original units. Reject swapped or impossible coordinates. Preserve approximate, neighborhood-only and unknown states. Record geocoding provider and precision. Never display a district centroid as an exact address. Cache allowed lookups. Keep unplaced offers searchable.
- Lock one source/scope, stage, validate, then publish the current projection, observations, events and cursor in one transaction. Failure leaves the previous projection and cursor intact. Record failed status outside that transaction. Hash normalized business fields independently of crawl timestamps. Replays produce no new event. Delayed backfills cannot overwrite newer observations or generate new-listing notifications.
- Keep source identity distinct from physical property identity. Start with Address offer_id. Validate BulgarianProperties property_id stability before replacing URL identity. Preserve URL aliases. Suggest cross-portal matches using normalized address, area, floor and distance with location confidence. Never merge by coordinates alone. Make grouping reversible and retain every source link.
- Emit new, price changed, terms changed, withdrawn and relisted events. Only count absence in complete comparable scans. Proposed initial withdrawal threshold is three consecutive complete misses over at least 24 hours, or confirmed explicit removal. Never age out from a failed, partial or incremental scan. Display stale source state independently. Bootstrap historical snapshots silently.

### Delivery sequence after the first PR

1. **Shared production reads.** The second adapter and local baseline are in place. Define the new contract in typespec and regenerate API code using repository tooling. Add bounding box, source, offer type, price, area, quality, status, changed-since and stable cursor pagination. Include an unplaced list, per-source freshness and event feed. Preserve manual IDs, authors and permissions. Review Envoy, nginx and Vite routes together.
2. **Living map.** Extend the local unified commercial layer with new-since-last-visit indicators. Render untrusted fields as text and allow only validated HTTP(S) links. Poll the change cursor every 60 seconds while visible, refresh on refocus and apply removals to cached GeoJSON. Defer push transport until needed. Make UTC storage and Europe/Sofia display explicit. Saved search matches should surface in-app first. External alerts require opt-in and idempotent delivery.
3. **Live pilot.** Run one approved source in shadow mode with no user alerts. Compare listings to portal results manually, including missing coordinates and removals. If permitted, start with a 30-minute discovery interval, changed detail pages only and one daily complete reconciliation. Measure publication delay separately from first observation. Target 95% of accepted changes visible within two minutes of successful publication. Never promise listing-to-map latency without reliable upstream publication times.
4. **Context refresh.** Pilot SofiaPlan neighborhoods (297) and property prices (624), then zoning (292) and investigate empty parameters (502). Stage a full version per layer, validate content type, required properties, CRS conversion including BGS2005, geometry validity, Sofia extent and count drift. Promote atomically while preserving view dependencies and stable table names. Keep the prior version for rollback. Test a malformed final feature and an unknown layer selector. Neither may publish. Replace fire-and-forget success with per-dataset outcomes.
5. **Derived data.** Inventory dependencies using migrations and pg_depend. Refresh affected materialized views in order after promotion, including pedestrian, food access and traffic dependencies. Use concurrent refresh only for populated views with suitable unique indexes. Serialize heavy work on the Pi. Record base and served versions separately until catalog, nonempty tile, expected attributes and rendered sample pass. Retry a failed refresh without refetching. Restore prior data and refresh dependents if validation fails.
6. **Expand coverage.** Check SofiaPlan metadata weekly and fetch changed layers only. Check GTFS availability daily and validate service calendars. Plan weekly bounded OSM diffs, source-specific Places refresh within quotas, population updates on release and sensor increments by timestamp with overlap and deduplication. Reconfirm licensing, measurement intervals and upstream availability first. Show source date, fetch date and modeled versus observed status on every analytical layer.
7. **Agents.** Let agents propose sources, extract fields from permitted pages and suggest uncertain matches with evidence. Treat web content as untrusted input. Restrict fetch hosts and data fields. Require adapter tests and human review before enabling a new domain. Agents submit observations through the same validator and have no direct production writes.

### Operations, rollout and acceptance

- Keep Kustomize and Flux. Before changing map-infra, read its AGENTS.md and database runbook. Build a versioned ARM64-compatible worker image. Add suspended CronJobs per source with Forbid concurrency, deadlines, retry limits, resource limits, scoped secrets and separate DB roles. Use a database lock as well as scheduler exclusion. Stagger expensive jobs around backups. Validate rendered production overlays and follow normal reviewed image promotion. No direct cluster edits.
- Track last complete success, lag, page coverage, counts by outcome, unplaced percentage, parse failures, HTTP errors, run duration, tile generation lag and alert backlog. Alert after two missed collection intervals, unexpected zero results, sustained validation failures or stale views. Expose status without raw payloads. Distinguish “no new offers” from “collection failed”.
- Test 429, HTML instead of data, duplicated pages, timeout, interrupted commit, overlapping jobs, late replay, source ID collision, malformed geometry, null price, partial disappearance, relisting and repeated notification delivery. Confirm old clients still work, user edits survive and no initial alert flood occurs. For the April fixtures expect 51 plus 19 observations, 57 positioned, 13 unplaced and seven manual records untouched.
- Enable one source only after repeatable restore, fixture tests, seven days of shadow comparisons and an exercised rollback. To roll back, suspend scheduling via GitOps, pause dispatch, switch reads back to legacy or the last validated projection, rebuild derived layers and reconcile the event cursor before resuming. Retain observations for diagnosis within policy. Never clear a serving table to recover a crawler.
