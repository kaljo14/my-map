# Performance review and fix plan

24 December 2026 · Frontend baseline `a35793f` · GeoPulse baseline `41c7c34`

## Analytics changes in this patch

The authenticated Vue route `/monitor/analytics` loads `MonitorView.vue`.
In production, Nginx serves the SPA and forwards the rental and sale offers
requests with authorization to the GeoPulse Envoy sidecar. Nginx already
compresses JSON. GeoPulse's `listingOffers` admits two listing reads at a time,
with four waiting places and a 500 ms queue deadline. `readMarketView` runs
a read-only PostgreSQL transaction and returns private, non-storable JSON.
Analytics has a 13 s budget inside the 15 s HTTP write deadline. History has
5 s per page. The changes preserve these limits and the authentication path.

- Load `view=analytics&part=overview` first. Use the returned property types
  and districts immediately, then fetch the complete filter options on demand.
  Compute same-listing trends when the user expands the report. Discard a
  result from a different market version or superseded filter set.
- Reuse the returned previous calendar period when dates match and both
  arrays fit within their row limits. Otherwise request `part=comparison`
  with explicit bounds. This skips current inventory pricing and trend matching.
- Keep the original history bounds for scope checks. Skip unsupported reads
  and pages outside the possible scan window. Preserve gaps, pooled samples
  and the distinction between unobserved days and zero activity.
- Use the existing first-seen date and reviewed location rule, perform indexed
  current observation lookups on filtered reads, and join period events to
  the filtered inventory once. A local plan for sales without pins showed
  278 passes over 37,866 listings before isolating the event lookup.
- Draw chart markers in SVG paths and update only the highlighted circles.
  Mount the data-quality calendar and trend tables on expansion.

### Local evidence

Original and updated Go handlers ran against the same local PostGIS 16
snapshot with 61,242 offers, 163,279 observations and 61,491 events.
Each row reports median elapsed milliseconds for three alternating HTTP
requests per version after warm-up, including response body download over
loopback. This excludes authentication, reverse proxies, browser rendering
and Pi resource limits. The snapshot has few days of scans. The 30-day
window starts at `2026-11-24T22:00:00Z`. The unfiltered all-scans and office
queries omit dates. The previous window ends at that same start timestamp.

| Request | Original full response | Updated request | Raw bytes before → after |
| --- | ---: | ---: | ---: |
| 30-day sales overview | 530 ms | 447 ms | 57,487 → 56,646 |
| All-scans sales overview | 836 ms | 447 ms | 81,205 → 56,646 |
| Sales, office filter | 497 ms | 150 ms | 28,559 → 27,440 |
| 30-day sales without pins | 1,767 ms | 413 ms | 55,433 → 54,572 |
| 30-day sales with pins | 255 ms | 100 ms | 33,265 → 32,404 |
| 30-day rentals | 200 ms | 170 ms | 48,639 → 47,798 |
| 30-day rentals, Address | 128 ms | 23 ms | 12,292 → 12,114 |
| Comparison with no scans | 488 ms | 10 ms | 50,316 → 771 |
| Comparison with 30-day sales activity | 533 ms | 32 ms | 57,487 → 1,438 |

Compared decoded responses for ten cases, including a polygon. Full responses
matched the baseline. Each partial response matched the corresponding fields.
Opening trends incurs a separate request. Initial savings vary with coverage.

In local Chrome the new sales page requested the overview and one history
page. Opening a completed custom comparison reused the previous arrays.
With synthetic 365-day comparisons, five portals, 140 districts and 50
recent scans, analytics descendants fell from 11,753 to 2,526. Average
simulated mousemove and Vue update time fell from 1.91 to 0.26 ms across
60 events in development Chrome. That timing excludes paint and network.

Two local bursts of four simultaneous sales overviews all completed, but
queued requests waited about 440–450 ms of their 500 ms budget. Test the
target host under mixed traffic before changing concurrency.

## Next fixes, in order

These items are planned separately. Paths are relative to the frontend
unless prefixed with GeoPulse.

### 1. Avoid loading invisible place categories on /map

**Evidence.** `InteractiveMap.vue` calls `fetchAll()` on mount.
`usePlacesManager.ts` initializes four hidden categories and
`usePlacesDeckLayer.ts` indexes the results. Four local GETs returned
2,714 rows and 15,097,650 uncompressed JSON bytes. GeoPulse
`internal/store/queries.sql` includes review text and photos in category reads.

**Fix.** Load and index a category on first visibility, including restoration
from a link. Share in-flight requests, retry failures, clear data on account
changes and invalidate the affected category on edits. Then add an opt-in
map projection with just the necessary fields. Keep the existing API for
detail consumers. Omitting photos and reviews alone reduced local serialized
JSON by about 73% in an offline comparison.

**Acceptance.** A plain map starts with zero category requests and zero hidden
indexes. One restored layer makes one request. Repeated toggles, edits,
rating and tag filters, popups and auth changes stay correct.

### 2. Remove the extra inventory fetch and reduce viewport work

**Evidence.** In `src/views/MonitorView.vue` the default split map initially
lacks bounds. It waits for inventory before mounting `MarketMap.vue`, which
then emits bounds and triggers a viewport request. On each redraw the map
replaces all markers and enumerates every leaf of visible clusters. GeoPulse
`market_views_sql.go` also evaluates viewport and global counts for the same
filter set.

**Fix.** Mount the map shell independently and wait for its first valid
bounds in split and map inventory modes. Reuse markers by stable key, defer
leaf expansion until selection and coalesce resize and movement redraws.
Profile viewport SQL on a restore before changing it. Compare a narrow shared
filtered result with separate native and reviewed pin branches. Preserve
global totals, since a bounding box only limits the visible results.

**Acceptance.** One viewport read and no initial inventory read on a cold
split link, excluding facets. Test list mode, activity mode, district
selection, missing and reviewed pins, pan and zoom, resize and retries.
Compare request latency and main-thread time on the same recorded pan.

### 3. Bound activity pagination work in GeoPulse

**Evidence.** `internal/handler/market_views_sql.go` materializes matching
events with old and new JSON before applying the page cursor and limit.
`useAdresLocationsLayer.ts` requests another page on each continuation.

**Fix.** Separate activity pagination from summary totals. Apply the
timestamp and ID cursor before expensive work, retain only keys and movement
for filtering, then retrieve payloads for visible IDs. Keep summary counts
independent of pagination.

**Acceptance.** Compare first and deep pages on a restore with
`EXPLAIN (ANALYZE, BUFFERS)`. Record rows processed, temporary blocks and
latency. Require identical ordering and cursors, including timestamp ties,
baseline suppression, price terms and watch filters. Verify no duplicates
across pages.

### 4. Reduce landing page image cost

**Evidence.** `HowItWorksSection.vue`, `MapAccess.vue` and
`ShowcaseSection.vue` reference `screen.png`, `screen2.png` and
`rental-map.png`, totaling 5,280,096 bytes on disk.

**Fix and acceptance.** Use responsive modern formats, reserve image
dimensions and defer offscreen backgrounds and the below-fold screenshot.
Pause offscreen animation. Check a cold mobile waterfall for fewer initial
bytes and compare largest contentful paint and layout shift. Keep the
first visible hero image eager.

### 5. Keep cold gallery requests within the HTTP deadline

**Evidence.** GeoPulse `internal/handler/listing_photos.go` and
`gallery_worker.go` share a per-portal slot. A miss can wait on a collector
and start a Python process with little room left before the write timeout.

**Fix and acceptance.** Deduplicate pending requests by listing, prioritize
interactive work in a bounded queue and fall back to the existing preview
before the deadline. Preserve portal rate limits and robots rules. Test
cache hits, concurrent misses, client cancellation and collector contention.
Measure time to preview and count subprocesses and timeouts.

### 6. Reduce JavaScript downloaded before a map interaction

**Evidence.** The production build reports 1.08 MB for MapView and 1.05 MB
for MapLibre before compression. These are route-specific chunks. Monitor
views also import `pinAreas.json` through `portalPins.ts` and
`listingDistricts.ts`. The source polygons weigh 266 KB.

**Fix and acceptance.** Capture the production dependency waterfall for
analytics and the full map separately. Generate a small district name and
bounds index for analytics. Load full polygons before validating any listing
pins, and defer optional deck.gl layers until requested if the trace shows
that they delay the map. Compare compressed bytes, script evaluation time
and time to first useful map. Retain the existing pin validation tests.

## Release and measurement

1. Run `npm test` and `npm run build` in the frontend and `go test ./...`
   in GeoPulse. On a local PostGIS test database set `RENTAL_TEST_DATABASE_URL`
   and run `go test ./internal/handler -run 'Test(Analytics|ListingCoverage)' -count=1`.
2. Release GeoPulse first, then the frontend. The full analytics response
   remains available for old clients. An older API ignores the optional
   part and returns the full result. Neither change needs a schema migration.
3. On the authenticated deployment compare cold and warm opens with 1, 2
   and 4 users, including filters, comparisons, map pans and a running
   collector. Track time to first overview and complete history, p50/p95
   by view and part, queue and pool waits, 503s, transfer size and database
   temporary files. Use the workload checks in `map-infra/docs/pi-workload-budget.md`.
4. Roll back the affected release if totals, scan gaps or pin counts change,
   errors increase or representative p95 worsens. Keep private responses out
   of shared proxy caches.
