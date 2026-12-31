# Lonctus · Sofia map

## Install on iPhone

Open [Lonctus](https://lonctus.com/) in Safari and tap **Share → Add to Home Screen**.
Leave **Open as Web App** on if shown, then tap **Add**.

The installed app opens **Overview** (`/monitor`) even if you saved the landing page
to your Home Screen. If you need to sign in, you’ll return to Overview or the specific
page you opened. Visiting `/` in a browser still shows the landing page.

The production build registers a service worker over HTTPS (or localhost). After the
first online visit, a failed page load shows a retry screen in Bulgarian or English.
The map, listings and sign-in require a connection. The worker stores no account or map data.

## Shop price history

Sign in and open **Business → Shop price history** or visit the [history page](https://lonctus.com/property-history/). Choose rent or sale, then a year or quarter. Select a neighborhood on the map or in the filters. An area and tolerance narrow the sample. Medians require ten comparable advertisements.

The history view reads the PostgreSQL-backed service at `/api/property-history/report`. The app requests it with a Clerk session and clears it on sign-out. The local guest preview has no access to the private service. For authenticated Vite development, set `PROPERTY_HISTORY_API_URL` to an approved local history gateway.

## Run locally

From this checkout (`my-map-retail`), run

```sh
docker compose up --build --wait
```

Open [the Sofia overview](http://127.0.0.1:8888/). Compose runs in the background. Stop it with `docker compose down`. The database survives restarts.

Use a local Docker engine with Compose 2.20+ and the existing sibling paths `../geopulse-home2u` and `../backups/geopulse.dump`. The first boot builds GeoPulse and Vue, restores the trusted April 19 backup into PostGIS and starts Martin. Allow several minutes. Later boots reuse the named volume even if the dump changes. OpenFreeMap needs internet access. No host Node, Python, Clerk key or .env setup is needed.

The guest starts on [Overview](http://127.0.0.1:8888/monitor). [Map layers](http://127.0.0.1:8888/map) opens the existing geographic tools with commercial rentals enabled. Turn on **Manual retail** in the sidebar to see manually added locations. Startup uses saved data and starts the rental and sale schedulers. Clerk features, the separate analysis service and the legacy tile server are outside guest mode. Keep the ports private because the local API allows writes without login.

Set `INGEST_ARCHIVE_DIR=/scan-archive` in the Compose environment before starting the collectors to save validated gzip JSONL in the named `scan-archive` volume. The archive is opt-in. Include the volume in backups when enabled. The database tracks file paths relative to the archive root.

- Check the map proxy, listings, places and two Sofia tiles with `docker compose exec frontend node local/check.mjs`.
- Inspect startup with `docker compose logs --tail 60`. The snapshot container exits successfully after initialization.
- Vue source changes reload automatically. Repeat the startup command after backend or dependency changes.

## Review market activity

On **Listings** (Обяви), choose **Split view** (Списък и карта) to [browse Sofia by neighborhood](http://127.0.0.1:8888/monitor/inventory?mode=split). Search the neighborhood list or select an area on the map to see its matching offers, including those without pins. Switch back to **List** to keep browsing with the same filters.

For [Houses around Sofia](http://127.0.0.1:8888/monitor/inventory?market=sale&houses=all&mode=split) (Къщи около София), select a settlement to filter the list. Open any house to view its location. The ≈ symbol marks the approximate area when a usable property pin is missing. This view needs regional sale scans.

Open a metric to inspect changes, or choose **Active now** to browse the current inventory. The default activity period is **Last 24 hours**. Use **All scans** and **Unread only** to work through older changes. Times are local to Sofia.

**Time on market** (На пазара) counts full 24-hour periods between the first and last confirmed sightings of the same portal listing. The ad may be older. The count includes gaps and relistings under the same ID and stops at the last sighting if an ad goes missing or is withdrawn. **Seen once** means there is only one observation. **No data** means there is no reliable observation span, as with historical snapshots.

Use **Listings → Split view → Draw area** and select at least three points. Apply the area, then name it under **More filters & save**. Watchlist settings, notes and reviews are stored in this browser for each market. In-app alerts run when the selected market is open and visible. No email or Telegram messages are sent.

See [open MVP work](docs/retail-monitoring.md) and the [December archive](docs/completed-2026-12.md) for completed features and verification.

## Monitor Sofia apartments for sale

Open [the map](http://127.0.0.1:8888/map) and select **Properties → Apartments for sale**. Switch back to **Commercial rentals** for monthly prices. The two markets have separate filters and histories. Check **No pin** for offers without map coordinates, including Home2U. **Changes** compares the latest comparable asking prices. Expand a listing for its full price history. **Archive** records withdrawals, which do not prove a sale.

The three local sale schedulers check all days every three hours at 00:20, 03:20, …, 21:20 UTC while Docker is running and the host is awake. Startup waits for the next slot. The sidebar reports each portal’s last successful scan in Sofia time and marks running or failed scans. To inspect schedules or start one scan immediately, run

```sh
docker compose logs --tail 10 address-sale-scheduler bgproperties-sale-scheduler home2u-sale-scheduler
docker compose exec address-sale-scheduler /ingest collect --source address_sale --local-compose --live --apply
```

For the other portals, replace `address` in the service and source names with `bgproperties` or `home2u`. The app uses the sibling `geopulse-home2u` checkout unless `GEOPULSE_ROOT` overrides it.

## Refresh commercial rentals

The local `address-scheduler`, `bgproperties-scheduler` and `home2u-scheduler` services run at 09:00, 12:00 and 15:00 Europe/Sofia, Monday to Friday while Docker is running and the host is awake. Restarting waits for the next slot. Inspect the next scan in Sofia time with `docker compose logs --tail 10 address-scheduler bgproperties-scheduler home2u-scheduler`. For BulgarianProperties use `docker compose stop bgproperties-scheduler` and `docker compose start bgproperties-scheduler`. Pause Address.bg with `docker compose stop address-scheduler` and resume with `docker compose start address-scheduler`. Never remove the pgdata volume if you want to keep history.

**Changes** shows the most recent monthly rent difference for each active listing with comparable prices. Expand a row for the original snapshot, first live observation and subsequent changes in rent or area. Dates indicate when we observed the terms. The **Archive** includes historical-only and withdrawn listings. It does not imply a lease was signed. No data was collected between the April snapshot and the first December scan.

To collect an extra scan between scheduled runs, use

```sh
docker compose run --rm --build --no-deps address-collector --apply
docker compose run --rm --build --no-deps bgproperties-collector --apply
```

Omit `--apply` for a live preview. The job requires network access. The collector uses the Compose database over its internal network. It keeps the April tables and manual listings intact. Failures leave the last complete projection available. The layer shows legacy pins until the first successful collection.

Open **Map Layers → Commercial rentals**. Choose a portal or property type and set maximum monthly rent or minimum area to filter both pins and rows. Price filters use starting prices and exclude unknown rents. Area ranges match when the upper end reaches your minimum. Confirm available units with the listing. The **Possible match** link suggests nearby listings on the other portal with the same type, compatible floors and similar area. The records stay separate. Use **No pin** to browse rentals with unknown locations or **On map** to zoom to a portal pin. Search by Bulgarian neighborhood, property type or offer ID. Each portal time is its last successful observation in Sofia time. The visible map checks the local API every minute and on tab return. This does not trigger a new crawl.

## Optional host workflows

Use Node 22.20+ or 24 and run `npm ci` once in this directory. Keep `geopulse-home2u` beside this checkout.

| Command | What opens | Requirements |
| --- | --- | --- |
| `npm run dev:local` | Read-only map with hot reload at `http://127.0.0.1:8888/local/` (or next free port) | Python 3 and the two tracked JSONL files in the sibling scraper directory |
| `npm run build:local` | Open `local-preview/index.html` directly in Chrome after building | Same inputs, no server |
| `npm run dev:stack` | Regular Clerk app at `/map`, backed by local PostGIS, GeoPulse and Martin | Docker Compose v2 with wait support, curl, a development Clerk key in `.env`, and `../backups/geopulse.dump` |

### Snapshot mode

The separate entry point mounts the real MapView with in-memory GET responses. It starts with Address.bg and Retail Listings enabled. Teal rings show BulgarianProperties offers mapped to the retail display format as approximate. This mapping exists only in the preview. The normal Retail layer reads manual records. The badge counts loaded rows across Sofia, including points outside the viewport. Missing coordinates stay off the map.

The optional `../backups/geopulse_20260401_142648.sql` supplies simplified streets and limited place fields. Without it the background is plain. Restart after changing input files. This is an April 2026 snapshot. Login, edits, search services, detailed place filters and server-backed analysis layers are unavailable or incomplete. Keep the generated HTML private because it embeds data. Use `npm run build` for releases.

### Clerk development with host Vite

Stop the Compose stack before switching to this workflow. The old frontend-only configuration is available with `-f docker-compose.external.yml`. Only use a trusted local backup and local Docker engine. The launcher builds the sibling API, restores the April 19 custom archive into a new database on first start, waits for API migrations and starts Martin with automatic discovery. Docker Desktop on Apple Silicon needs amd64 emulation for the PostGIS image. Allow time for the initial build and restore. The API and tile ports are loopback-only. The database has no published port. Use a Clerk development instance configured for the local origin. The normal map uses OpenFreeMap online.

- Run `npm run check:stack` in another terminal to test readiness, listing and place reads, Martin catalog and two central Sofia tiles.
- Inspect failures with `docker compose -p lonctus-local -f local/compose.yaml logs --tail 60`. If restore fails, inspect the snapshot logs before restarting. A failed transaction leaves an unpublished staging database. Existing geopulse databases are reused, even if the backup changes.
- Stop Vite with Ctrl-C and run `npm run stop:stack`. The named volume survives. No automatic reset or production connection is required.
- To use already running services, run `npm run dev` with `VITE_CLERK_PUBLISHABLE_KEY` set. Vite defaults to GeoPulse on 8080 and Martin on 3000. The stack launcher sets `PLACES_API_URL` and `MARTIN_API_URL` to ports 18080 and 13000. Legacy tiles and the separate analysis service are outside this stack.

See [the data audit and ingestion handoff](docs/living-map.md) for the original December audit.

## Market monitor code

[`MonitorView.vue`](src/views/MonitorView.vue) connects route state, filters and map interactions to the [monitor composables](src/components/monitor/).

| Responsibility | Code |
| --- | --- |
| Refresh, cancellation, version checks and paging | `useMarketFeed.ts` keeps each response with its query and request time. A new publication restarts pagination. |
| Date ranges and comparisons | [`marketPeriod.ts`](src/api/marketPeriod.ts) distinguishes rolling hours from Sofia calendar days. `useMarketComparison.ts` reuses complete comparisons returned by the API. |
| Filter options and neighborhood counts | `useMarketFacets.ts` caches market-wide options and reloads counts when filters change. |
| Listing details | `useOfferSelection.ts` keeps the selected card available while details load. |
| Watchlist alerts | `useMarketAlerts.ts` keeps the publication window fixed until every page has been read. `useReview.ts` persists the checkpoint for the account and market. |

[`marketPagination.ts`](src/api/marketPagination.ts) merges overlapping pages by portal and offer ID, or by event ID. Check that the publication or comparison still matches before merging. Saved-search reviews use the shared cursor helper and reject duplicate rows so an incomplete review cannot advance the checkpoint.

## Map architecture and validation

The production build checks Vite's Node configuration with TypeScript 7 (`typescript-native`). Vue type checking and the test loader still require the JavaScript compiler API from TypeScript 5.9. MapLibre 6 loads its worker from a separate URL, so map entry points use `src/mapRenderer.ts` to register the worker asset bundled by Vite. The standalone snapshot embeds its own copy for offline use.

OpenFreeMap supplies light/dark basemap styles. Martin and the API supply application data; MapLibre renders the vector and GeoJSON overlays. Basemap switches preserve the overlays, their filters, and visibility. Map coordinates use `[longitude, latitude]`; polygon/filter state uses `[latitude, longitude]` and converts at the rendering boundary.

The installed deck.gl 9.4 integration uses `MapboxOverlay` from `@deck.gl/mapbox` for MapLibre compatibility. This is an overlay adapter, not the Mapbox GL JS renderer. There is no `mapbox-gl` dependency or renderer token requirement. Google Maps links and place photos are separate place-data features.

```bash
npm test           # Map, monitor and API regression tests
npm run typecheck  # TypeScript and Vue checks
npm run lint       # Type checks and ESLint
npm run build      # Type checks and production bundle
```

See [the migration plan and verification checklist](docs/maplibre-migration.md) for the audit and reusable browser checks.

## Image releases

See [Semantic image releases](RELEASE.md) for version tags, GitHub secrets, and deployment.
