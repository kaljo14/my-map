# Load a small Bulgarian cadastre extract

Use an authorized extract from [KAIS Open Data](https://kais.cadastre.bg/bg/OpenData) or [INSPIRE](https://inspire.egov.bg/). Check its coverage date, reuse conditions, attribution requirements and field names before publication. Keep the original export outside the web root. **Anything in public is downloadable**, including all unit details. Inspect the result before deploying. Record the source, date and mapping alongside the original.

From `my-map`, with Python 3 and a neighborhood-sized extract, run

```sh
python3 local/import_cadastre.py /path/buildings.geojson /tmp/cadastre.geojson \
  --building-id identifier --address street_address \
  --units /path/units.csv --unit-id identifier --kind use \
  --apartment-value apartment --retail-value retail
```

The example names are illustrative. Substitute the actual columns and exact use values. Run `python3 local/import_cadastre.py --help` for field overrides. Omit `--units` for footprints only. The OpenStreetMap picker does not load this file. Keep the output outside the web root. The importer refuses to overwrite an existing file. For updates write to a fresh path, inspect the output, then replace the previous file.

- Buildings must be a nonempty GeoJSON FeatureCollection with WGS84 longitude and latitude pairs, closed Polygon or MultiPolygon rings and unique four-part numeric identifiers. Default columns are `building_id` and optional `address`. The importer checks basic shape and coordinate bounds. Check polygon topology separately in GIS software.
- Alternatively pass a local `.shp` with its sidecars and GDAL's `ogr2ogr` installed. It reprojects to WGS84. Use `--source-crs` only with a verified CRS if metadata is missing or incorrect. Use `--encoding` to override DBF encoding. This path requires verification on an actual delivery.
- Supply UTF-8 CSV with headers `id,kind,entrance,floor,number,area`. Only id and kind are required. Use `--delimiter ';'` for semicolons. Area is positive square meters. Only apartment and retail uses are supported. Filter other uses and normalize multiple codes upstream. Each five-part unit ID must match its parent building exactly after removing the last part. Duplicates, orphan units and unknown uses stop the import.
- Output properties contain only `building_id`, optional `address` and a `units` array with the fields above. This pilot loads the whole file in memory. Clip both datasets to the same building set before conversion.

Run `node --test tests/cadastre-import.test.mjs` to check the GeoJSON and CSV path with synthetic data.
