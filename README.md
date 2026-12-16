# Lonctus · Sofia map

## Run locally

From the workspace root (`mymap`) or this directory (`my-map`), run

```sh
docker compose up --build --wait
```

Open [the Sofia map](http://127.0.0.1:8888/). Compose runs in the background. Stop it with `docker compose down`. The database survives restarts.

Use a local Docker engine with Compose 2.20+ and the existing sibling paths `../neofyis-geopulse` and `../backups/geopulse.dump`. The first boot builds GeoPulse and Vue, restores the trusted April 19 backup into PostGIS and starts Martin. Allow several minutes. Later boots reuse the named volume even if the dump changes. OpenFreeMap needs internet access. No host Node, Python, Clerk key or .env setup is needed.

The local guest opens the map with Address.bg and manual Retail Listings enabled. The API also serves BulgarianProperties, which has no dedicated map layer yet. This uses saved data. No scrapers run. Clerk features, the separate analysis service and the legacy tile server are outside guest mode. Keep the ports private because the local API allows writes without login.

- Check the map proxy, listings, places and two Sofia tiles with `docker compose exec frontend node local/check.mjs`.
- Inspect startup with `docker compose logs --tail 60`. The snapshot container exits successfully after initialization.
- Vue source changes reload automatically. Repeat the startup command after backend or dependency changes.

For a fresh checkout, run Compose directly in `my-map`. To also run it from the parent directory, copy `local/workspace-compose.yaml.example` to `../compose.yaml` once.

## Optional host workflows

Use Node 22.20+ or 24 and run `npm ci` once in this directory. Keep `neofyis-geopulse` beside this checkout.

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

See [the data audit and ingestion handoff](docs/living-map.md) for verified scope, limitations and the next implementation steps.

## Map architecture and validation

OpenFreeMap supplies light/dark basemap styles. Martin and the API supply application data; MapLibre renders the vector and GeoJSON overlays. Basemap switches preserve the overlays, their filters, and visibility. Map coordinates use `[longitude, latitude]`; polygon/filter state uses `[latitude, longitude]` and converts at the rendering boundary.

The installed deck.gl 9.2 integration uses `MapboxOverlay` from `@deck.gl/mapbox` for MapLibre compatibility. This is an overlay adapter, not the Mapbox GL JS renderer. There is no `mapbox-gl` dependency or renderer token requirement. Google Maps links and place photos are separate place-data features.

```bash
npm test         # Map lifecycle, URL sync, theme preservation, clustering, drawing
npm run build   # Type-check and production bundle
```

See [the migration plan and verification checklist](docs/maplibre-migration.md) for the audit, completed changes, and remaining live-browser checks.

## Image releases

See [Semantic image releases](RELEASE.md) for version tags, GitHub secrets, and deployment.
