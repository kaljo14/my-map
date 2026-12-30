# Sofia access and resident estimates

Open **Business selector → Layers**. These layers compare locations using dated 100 m cells. An address takes the value of its cell. The service measures come from [Eurostat GISCO accessibility grids](https://ec.europa.eu/eurostat/web/gisco/geodata/geographic-accessibility). Eurostat assigns a road network node to each covered cell and computes distances or times from it. The model allows up to 1,500 m between a cell and its node. Use particular care around mountains, rail yards and other barriers.

| File | First value | Second value | Edition and limits |
| --- | --- | --- | --- |
| schools.bin | Metres to nearest primary school by combined walking and cycling network | Mean distance to three nearest | 2023 grid, v2026_10. The [Bulgarian input](https://gisco-services.ec.europa.eu/pub/education/metadata.pdf) is listed with a 2019 reference. Check routes, eligibility and school operations separately. |
| healthcare.bin | Driving seconds to nearest main healthcare service | Mean time to three nearest | 2023 grid, v2026_10, using [December 2022 Bulgarian data](https://gisco-services.ec.europa.eu/pub/healthcare/metadata.pdf). These are modeled travel times. They cannot establish emergency response or service availability. |
| charging.bin | Driving metres to nearest EV charging point | Mean distance to five nearest | 2025 grid, v2026_09. The underlying roads date to 2023. A site may have several points. Charger status and occupancy are unknown. |
| population.bin | Estimated residents in this 100 m square | — | 2021 residents allocated from the 1 km census. Zero can result from rounding. Avoid claims about individual buildings or current occupancy. |

For the routing assumptions, see the [school and healthcare methodology](https://ec.europa.eu/eurostat/documents/d/gisco/documentation_education_healthcare) and [charging methodology](https://ec.europa.eu/eurostat/documents/d/gisco/documentation_evrp). These precomputed indicators are independent of the app’s site comparisons and its pedestrian network.

## Population model

For age comparisons in Business selector, open **Population 2021 · census** under **City and access**. The map can shade each 1 km² census cell by the count or share of residents aged 0–14, 15–64 or 65+. The minimum-resident filter always uses the total population. Shares use that total as the denominator, even when statistical protection affects the age-group sum. The map hides shares when the total is missing or zero, the age count is missing, or the age count exceeds the total. Very small totals can produce extreme shares. No ages are assigned to individual 100 m cells.

The 2,002 published [Eurostat census](https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids) cells in GeoPulse migration 67 provide control totals. Each 1 km square is divided into 100 smaller squares. [WorldPop Global2](https://hub.worldpop.org/geodata/listing?id=135) constrained estimates for Bulgaria, year 2021, release R2025A v1, supply the relative weights. This is a modeled, alpha release. [WorldPop source TIFF](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2021/BGR/v1/100m/constrained/bgr_pop_2021_CN_100m_R2025A_v1.tif) pixels span three arcseconds in WGS84.

The generator reprojects the weights with GDAL sum resampling into the equal-area grid. Within each parent it distributes the census total in proportion to these weights. The largest fractional remainders receive the remaining whole residents, breaking ties in row order. Missing parent counts stay missing, and a positive parent without any weights fails the build. The resulting 200,200 cells preserve each census count and total 1,308,202 across the crop. This includes territory beyond the city limits. Census statistical protection and the accuracy of the WorldPop settlement model both affect these estimates.

## Binary layout

[grids.json](../public/intelligence/grids.json) describes the files, source revisions, download URLs, attribution and checksums. The 520 columns and 510 rows start at the upper-left corner E 5,388,000 and N 2,300,000 in EPSG:3035. For a projected location, take the floor of (E − 5,388,000) / 100 and (2,300,000 − N) / 100. Reject columns outside 0–519 and rows outside 0–509.

Files contain unsigned little-endian 16-bit integers. Each row runs west to east, and rows run north to south. Read bands together for each cell. Treat 65535 as missing **independently for each band**. A nearest value may exist without a corresponding mean. A zero value is valid.

## Rebuild

Run from the frontend repository. The reviewed environment used Python 3.14, NumPy 2.6.0 and Rasterio 1.5.2 with GDAL 3.12.2. The default census input is the sibling GeoPulse migration. Pass `--census /path/to/000067_map_evidence.up.sql` for another checkout.

```sh
python3 -m venv /tmp/sofia-grids-venv
/tmp/sofia-grids-venv/bin/python -m pip install numpy==2.6.0 rasterio==1.5.2
/tmp/sofia-grids-venv/bin/python scripts/access_grids.py /tmp/sofia-grids-inputs --check
node --test tests/access-grids.test.mjs
```

Omit `--check` to regenerate the four files and metadata. The first run downloads about 132 MB. Subsequent runs reuse the input directory. GISCO files are read through byte ranges for their TIFF header, 510 compressed rows and directory. A changed input digest requires review. For a new release, derive the byte spans again from the GeoTIFF strip offsets and lengths, verify the projection and bands, then update the dates, source digests and QA fixtures. Tests independently verify parent counts, data gaps, checksums and sampled raw values.

## Attribution

Accessed 30 December 2026. © European Union 2026, Eurostat GISCO. The service data were cropped and re-encoded. The population data were cropped and combined with WorldPop. Eurostat is not responsible for changes or the resulting analysis. [Eurostat reuse provisions](https://ec.europa.eu/eurostat/web/main/help/copyright-notice) apply.

WorldPop, University of Southampton, Bondarenko et al. (2025), [Global2 constrained population estimates, R2025A v1](https://doi.org/10.5258/SOTON/WP00839), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Sofia extract is reprojected and rescaled to the published census totals.

## Sensitivity check against the 500 m report

Six metro station coordinates were tested against the 2021 census on 30 December 2026. The site report distributes residents evenly across each 1 km² cell intersecting the 500 m circle. The second estimate applies the same area weighting to the 100 m model. Both use a 500 m buffer in UTM zone 34N and intersection areas in EPSG:3035.

| Centre | Longitude, latitude | Report | 100 m model | Change |
| --- | --- | ---: | ---: | ---: |
| Vasil Levski Stadium | 23.332180, 42.686127 | 6,541 | 6,430 | −2% |
| Lyulin | 23.256783, 42.718605 | 11,597 | 11,740 | +1% |
| Business Park | 23.373066, 42.629868 | 5,016 | 6,487 | +29% |
| Zapaden Park | 23.270391, 42.711212 | 8,279 | 7,982 | −4% |
| Serdika | 23.321358, 42.697796 | 5,957 | 5,877 | −1% |
| Mladost I | 23.371956, 42.653938 | 12,511 | 12,385 | −1% |

Business Park shows why the map keeps the two estimates separate. The circle contains parts of four census squares. In two of them the 100 m weights concentrate more residents in the part inside the circle, adding roughly 838 and 580 people compared with an even allocation. The parent totals agree exactly. Neither allocation has been validated against building occupancy. The report retains the original area-weighted baseline.
