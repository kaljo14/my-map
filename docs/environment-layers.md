# Sofia tree cover, land use and summer heat

Open **Business selector → Layers → Land and environment**. The three layers describe **100 m cells** across Sofia and its surroundings. A cell can include several buildings, streets and gardens. A blank cell indicates insufficient evidence. Use the date and source shown on the map when comparing locations.

| File | Meaning | Cells with data out of 265,200 |
| --- | --- | --- |
| canopy.bin | Percentage of the cell classified as tree cover in 2021 | 265,200 |
| landuse.bin | Most extensive mapped land-use group in 2021 | 250,692 |
| heat.bin | Typical daytime land-surface temperature difference in °C and count of qualifying summer dates, 2024–2026 | 254,813 |

[environment.json](../public/intelligence/environment.json) records the source links, dates, attribution, scene list, reference temperatures, encoding and SHA-256 checksums. The data were retrieved on 30 December 2026.

## Tree cover

[ESA WorldCover 2021 v200](https://doi.org/10.5281/zenodo.7254221) supplies nominal 10 m land-cover classes. The generator crops tile N42E021, samples the source class every 5 m in an equal-area projection and rounds the percentage of samples labelled tree cover (class 10). All 400 samples must be present. The sampling grid estimates area and adds no source detail. A 100% reading means the whole sampled cell falls in the tree class. Crown density, shade hours and public park access remain unknown.

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Zanaga et al. (2022), [WorldCover data access](https://esa-worldcover.org/en/data-access), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The separate 2024 Copernicus Tree Cover Density download required an authenticated account.

## Urban land use

[Urban Atlas 2021](https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2021) maps urban areas down to 0.25 ha and rural areas down to 1 ha. Validation is pending. The layer describes broad land use. Check planning permissions, current occupancy and individual businesses separately.

The generator requests 12 adjoining tiles of the UA_LCU_2021_VECTOR layer from the [official WMS](https://mapserver.dataspace.copernicus.eu/ogc?service=WMS&request=GetCapabilities&version=1.3.0). It groups exact opaque [legend colours](https://mapserver.dataspace.copernicus.eu/ogc?version=1.3.0&service=WMS&request=GetLegendGraphic&sld_version=1.1.0&layer=UA_LCU_2021_VECTOR&format=image/png&STYLE=clms_ua_land-cover-land-use_europe_V025ha_3yearly_v1_2021) into eight classes. Unmatched colours, including blended edges, are ignored. At least 280 of 400 samples spaced 5 m apart must be classified. The largest group wins. Ties stay blank. Narrow features can disappear, especially alongside larger uses.

A conversion check compared this method with the same service’s vector output over E 5,401,000–5,414,000 and N 2,283,000–2,300,000 in EPSG:3035. Rasterising 2,140 features by their code_2021 attribute gave the same group in 21,913 of 22,081 comparable cells. This checks encoding consistency for one tile. It cannot establish real-world accuracy.

Generated using European Union's Copernicus Land Monitoring Service information. [Urban Atlas DOI](https://doi.org/10.2909/05ae1ee1-e550-4e66-b74d-4926322d981a). © European Union, Copernicus Land Monitoring Service, European Environment Agency (EEA). [CLMS reuse terms](https://land.copernicus.eu/en/faq/data-use-terms-and-conditions).

## Summer surface heat

A reading of +4.2 °C means the surface usually measured 4.2 °C warmer than the reference area on the qualifying satellite passes. The measure depends on elevation, land cover, weather and which clear days were available. Air temperature and indoor comfort require different observations.

1. Select [Landsat 8 and 9 Collection 2 Level-2](https://www.usgs.gov/landsat-missions/landsat-collection-2-surface-temperature) Tier 1 surface-temperature scenes for path 184, row 030, June–August 2024–2026. A scene cloud-cover ceiling of under 15% left 22 candidates. The [thermal sensor](https://www.usgs.gov/faqs/what-are-band-designations-landsat-satellites) measures at 100 m and the distributed data use a 30 m grid.
2. Keep clear land ([QA_PIXEL](https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands) low byte 64), positive ST_B10, estimated uncertainty at most 3 K and distance from cloud at least 1 km. Sample the source every 10 m. Require 80 of 100 valid samples per cell. Convert the cell mean digital number to °C using DN × 0.00341802 + 149 − 273.15.
3. For each scene, take the median across valid cells within 8 km of 23.321 E, 42.696 N. Require 60% coverage of this reference circle. Seventeen dates qualified. Subtract that day's reference from each valid cell.
4. Take the median of those differences where at least four dates from at least two summers qualify. Round to tenths of a degree and retain the date count. Different cells can have different sets of dates.

Landsat imagery courtesy of the U.S. Geological Survey. [Dataset DOI](https://doi.org/10.5066/P9OGBGM6), [public domain](https://www.usgs.gov/latest-landsat-newsletter/latest-landsat-november-2025). The [Planetary Computer catalogue](https://planetarycomputer.microsoft.com/api/stac/v1/collections/landsat-c2-l2) provides the scene files.

## Rebuild and verify

The layers share the [access grid layout](access-grids.md#binary-layout). Tree cover and land use each contain one unsigned little-endian 16-bit value per cell. Heat uses two interleaved values per cell. Handle 65535 as missing before decoding the first value with (raw − 1000) / 10. The second value is the number of dates.

Run from the frontend repository. The first run downloads public source crops. The scratch directory caches these inputs for offline rebuilds. The generator checks the reviewed crop digests before writing. A changed input needs a new review of the edition, methods and test fixtures.

```sh
python3 -m venv /tmp/sofia-environment-venv
/tmp/sofia-environment-venv/bin/python -m pip install numpy==2.6.0 rasterio==1.5.2 requests==2.34.2
/tmp/sofia-environment-venv/bin/python scripts/environment_layers.py /tmp/sofia-environment-inputs --check
node --test tests/environment-layers.test.mjs
```

Omit `--check` to regenerate the three binaries and their manifest. The test checks the assets, coverage and browser grid reader at two reviewed coordinates.
