# Refresh Sofia cadastral floor plans

From [KAIS Open Data](https://kais.cadastre.bg/bg/OpenData), select **област София (столица) → община Столична**. For each desired district of гр. София (68134), keep **сгради.zip** and **самостоятелни обекти.zip** in a separate directory outside the web root. Exclude ownership and land files. Check current attribution and reuse terms before publication.

Start local Compose with migration 000049. From my-map, use a unique version and the actual download date. Include all districts for that version in one run. This replaces the active snapshot and retains prior versions.

```sh
python3 -m venv /tmp/kais-env
. /tmp/kais-env/bin/activate
pip install pyshp==3.2.0 pyproj==3.8.0
sh local/load-kais.sh sofia-68134-YYYYMMDD YYYY-MM-DD \
  /path/to/sofia/*/сгради.zip /path/to/sofia/*/самостоятелни\ обекти.zip
```

The converter checks BGS2005 / CCS2005 (EPSG 7801), reads UTF-8 DBF fields and exports only selected attributes and geometry. PostGIS transforms polygons to WGS84. The import groups repeated cadnum values into floor shapes, uses flrnum with addrflr fallback, and uses positive, consistent apparea values for recorded square metres. Polygon size is never a substitute. Code 500 maps to apartments, 550 to commercial use and other units retain apptype. Building use and floors come from functype and flrcount.

Compare source_ids with buildings plus units after loading. Units without an exact parent are omitted. Inspect coverage before rollout. The SQL activation is transactional. The local Compose flags default to enabled. Use the activation command below to roll back.

# Load a small Bulgarian cadastre extract

Use an authorized extract from [KAIS Open Data](https://kais.cadastre.bg/bg/OpenData) or [INSPIRE](https://inspire.egov.bg/). Check its coverage date, reuse conditions, attribution requirements and field names before publication. Keep the original export outside the web root. **Anything in public is downloadable**, including all unit details. Inspect the result before deploying. Record the source, date and mapping alongside the original.

From `my-map`, with Python 3 and a neighborhood-sized extract, run

```sh
python3 local/import_cadastre.py /path/buildings.geojson /tmp/cadastre.geojson \
  --building-id identifier --address street_address \
  --units /path/units.csv --unit-id identifier --kind use \
  --apartment-value apartment --retail-value retail
```

The example names are illustrative. Substitute the actual columns and exact use values. Run `python3 local/import_cadastre.py --help` for field overrides. Omit `--units` for footprints only. Import this file into GeoPulse before using the picker. Keep the output outside the web root. The importer refuses to overwrite an existing file. For updates write to a fresh path, inspect the output, then replace the previous file.

- Buildings must be a nonempty GeoJSON FeatureCollection with WGS84 longitude and latitude pairs, closed Polygon or MultiPolygon rings and unique four-part numeric identifiers. Default columns are `building_id` and optional `address`. The importer checks basic shape and coordinate bounds. Check polygon topology separately in GIS software.
- Alternatively pass a local `.shp` with its sidecars and GDAL's `ogr2ogr` installed. It reprojects to WGS84. Use `--source-crs` only with a verified CRS if metadata is missing or incorrect. Use `--encoding` to override DBF encoding. This path requires verification on an actual delivery.
- Supply UTF-8 CSV with headers `id,kind,entrance,floor,number,area`. Only id and kind are required. Use `--delimiter ';'` for semicolons. Area is positive square meters. Only apartment and retail uses are supported. Filter other uses and normalize multiple codes upstream. Each five-part unit ID must match its parent building exactly after removing the last part. Duplicates, orphan units and unknown uses stop the import.
- Output properties contain only `building_id`, optional `address` and a `units` array with the fields above. This pilot loads the whole file in memory. Clip both datasets to the same building set before conversion.

Run `node --test tests/cadastre-import.test.mjs` to check the GeoJSON and CSV path with synthetic data.

## Publish a pilot extract

Start GeoPulse against the development database so it applies migration `000048`. From the `neofyis-geopulse` checkout, with `DATABASE_URL` pointing to that database, import the normalized output and provide the actual attribution and effective date. The new version becomes active after both buildings and units pass validation. Earlier versions remain available.

```sh
go run ./cmd/cadastre -version sofia-pilot-1 -file /tmp/cadastre.geojson \
  -source 'Attribution from the extract' -date YYYY-MM-DD
```

Set `CADASTRE_ENABLED=1` for the GeoPulse API and `VITE_CADASTRE_ENABLED=1` for the map dev server or frontend build. For the local Compose stack, pass both variables when starting it. In **Choose on map**, zoom in and click a teal footprint. The **Property** dropdown lists the imported units. For a building with no unit records, it stays on **Building overview** and explains the missing data. Check both the building overview and the unit fields against the extract.

To review current portal offers against the active dataset, run the following command from GeoPulse. With migration 000050 the report lists up to five remaining footprints within 25 metres, the full candidate count, confirmation state, shared pins, area hints and offers without candidates. It makes no writes and all candidates require review.

```sh
go run ./cmd/cadastre -review > /tmp/cadastre-candidates.csv
```

To make a previous import current again, use `go run ./cmd/cadastre -activate -version <previous-version>`.
