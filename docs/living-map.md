# From Sofia snapshots to a living commercial property map

Handoff dated 2026-12-16. Phase 1 covers local development. Everything under Phase 2 is a proposal. No scraper, import endpoint, migration, cluster operation or scheduled job was run during this audit.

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

### Where data stops today

| Surface | Verified behavior | Consequence |
| --- | --- | --- |
| neofyis-geopulse/scraper/scrape_address.py | Upserts by offer_id. Exceptions can roll back earlier work and continue. | Missing offers have no reliable retirement history. |
| scraper/scrape_bgproperties.py | Deletes rows before inserting, conflicts on URL, rolls back and continues on row errors. | A short crawl can replace useful data. A failed row can lose earlier writes. |
| cmd/main.go and internal/store/*locations.go | Two handwritten GET routes filter null coordinates. Manual retail has separate CRUD. | Unplaced offers disappear from map reads. The frontend has Address.bg and Retail layers but no corresponding BulgarianProperties client, layer or Vite proxy. |
| src/composables/useAdresLocationsLayer.ts and useRetailListingsLayer.ts | Popups interpolate fields and links into HTML. Layer data is cached. | External text needs safe rendering and the open map needs a refresh policy. |
| internal/app/sofiaplan.go and internal/store/sofiaplan.go | 45 configured datasets. Background loop logs individual failures and continues. Truncation precedes streamed inserts. | An accepted request or final log can conceal a failed or partial layer. |
| migrations/000029, 000035, 000043 | Tile materializations depend on imported data. | Updating a base table can leave the served layer stale. |
| map-infra/apps/places-scraper | Deployment, ingress and Envoy configuration for GeoPulse. | The name does not imply scheduled property collection. The Python scripts are separate. |

## Phase 2 · plan only

### Next agent's first PR

Start in **neofyis-geopulse**. Build a deterministic, offline Address.bg replay against a disposable PostGIS test database. Read scraper/scrape_address.py, migrations 000037–000044, internal/store/adres_locations.go and cmd/main.go. Check the latest migration number before allocating one. Do not execute the existing scraper entry points against a real database. Implement the following small slice before adding any scheduler.

1. Extract a pure adapter accepting one parsed source record and returning a typed observation or a rejection with reason. Build sanitized synthetic fixtures matching the existing JSONL shape. Include Bulgarian text, decimals, missing coordinates, a reused URL, a changed price and a malformed row. Keep actual dumps, raw pages and personal contacts out of Git.
2. Add additive migrations for sources, runs, observations, current offers and events as described below. Keep all three existing listing tables and routes working. Use a single database writer in GeoPulse or its CLI. Have the Python adapters emit the same versioned format. Do not give each collector its own publication logic.
3. Add a proposed CLI such as `go run ./cmd/ingest replay --source address --file testdata/address.jsonl --dry-run`. Default to validation and a count diff. Local writes require an explicit disposable target. Distinguish replay/backfill from live observation time. No HTTP, geocoder calls, alerts or production credentials in fixture tests.
4. Demonstrate two identical imports, then an update, then a broken page. Assert the event log, current rows, run status, original first-seen time and missing-coordinate queue. Exercise failure after staging and before commit. Capture the commands and results in the backend README. This is the first review boundary.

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

1. **Second adapter and reads.** Replay BulgarianProperties through the same writer. Backfill existing rows with original timestamps and a baseline marker. Compare counts to legacy reads. Define the new contract in typespec and regenerate API code using repository tooling. Add bounding box, source, offer type, price, area, quality, status, changed-since and stable cursor pagination. Include an unplaced list, per-source freshness and event feed. Preserve manual IDs, authors and permissions. Review Envoy, nginx and Vite routes together.
2. **Living map.** Add a unified commercial layer with source filters, list and map selection, new-since-last-visit, price history and approximate badges. Render untrusted fields as text and allow only validated HTTP(S) links. Poll the change cursor every 60 seconds while visible, refresh on refocus and apply removals to cached GeoJSON. Defer push transport until needed. Make UTC storage and Europe/Sofia display explicit. Saved search matches should surface in-app first. External alerts require opt-in and idempotent delivery.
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
