"""Generate the Sofia extract of the 2026 WorldPop population projection."""

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject


SOURCE = (
    "https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2026/"
    "BGR/v1/100m/constrained/bgr_pop_2026_CN_100m_R2025A_v1.tif"
)
SOURCE_SHA256 = "6adda6d54d965f8df3e9865376ccdd0c31e3f936cd0cce5a7288d7663a123995"
SOFIA_BOUNDS = (23.10, 42.50, 23.65, 42.90)
CELL = 1000
GRID = "EPSG:3035"
OUTPUT = Path(__file__).resolve().parents[1] / "src/data/context/population2026.json"


def build_population_grid(path):
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != SOURCE_SHA256:
            raise ValueError(f"Expected the reviewed WorldPop raster from {SOURCE}")

    west, south, east, north = SOFIA_BOUNDS
    bounds = Transformer.from_crs("EPSG:4326", GRID, always_xy=True).transform_bounds(*SOFIA_BOUNDS)
    left = math.floor(bounds[0] / CELL) * CELL
    bottom = math.floor(bounds[1] / CELL) * CELL
    right = math.ceil(bounds[2] / CELL) * CELL
    top = math.ceil(bounds[3] / CELL) * CELL
    population = np.full(((top - bottom) // CELL, (right - left) // CELL), np.nan)

    # Sum fractional overlaps of source pixels into equal-area cells. The raster
    # stores population counts, so resampling with an average would lose people.
    with rasterio.open(path) as source:
        reproject(
            source=rasterio.band(source, 1),
            destination=population,
            dst_transform=from_origin(left, top, CELL, CELL),
            dst_crs=GRID,
            dst_nodata=np.nan,
            resampling=Resampling.sum,
        )

    to_lonlat = Transformer.from_crs(GRID, "EPSG:4326", always_xy=True)
    features = []
    for row, col in zip(*np.where(np.isfinite(population))):
        x, y = left + int(col) * CELL, top - (int(row) + 1) * CELL
        lon, lat = to_lonlat.transform(x + CELL / 2, y + CELL / 2)
        if not (west < lon < east and south < lat < north):
            continue
        if population[row, col] < 0:
            raise ValueError("Population estimates must be nonnegative")
        # Round only after summing and keep cells aligned to the Eurostat grid.
        corners = [(x, y), (x + CELL, y), (x + CELL, y + CELL), (x, y + CELL), (x, y)]
        ring = [[round(lon, 6), round(lat, 6)] for lon, lat in (to_lonlat.transform(*p) for p in corners)]
        features.append({
            "type": "Feature",
            "id": f"CRS3035RES1000mN{y}E{x}",
            "properties": {"population": round(float(population[row, col]))},
            "geometry": {"type": "Polygon", "coordinates": [ring]},
        })
    if not features:
        raise ValueError("No modeled cells in the Sofia extract")
    return {
        "type": "FeatureCollection",
        "source": SOURCE,
        "sourceSha256": SOURCE_SHA256,
        "attribution": "WorldPop, University of Southampton. Bondarenko et al. (2025), Global2 R2025A v1.",
        "citation": "https://hub.worldpop.org/doi/10.5258/SOTON/WP00839",
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "changes": "Sofia crop. Reprojected and summed onto EPSG:3035 1 km² cells, rounded to whole people.",
        "populationYear": 2026,
        "features": features,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raster", type=Path, help=SOURCE)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    data = build_population_grid(args.raster)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(data['features'])} modeled cells")
