"""Reproduce the 100 m Sofia service and population grids. See docs/access-grids.md."""

import argparse
import json
import tempfile
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
import rasterio as rio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "intelligence"
CENSUS = ROOT.parent / "neofyis-geopulse/migrations/000067_map_evidence.up.sql"
CRS, STEP, NODATA = "EPSG:3035", 100, 65535
WEST, NORTH, WIDTH, HEIGHT = 5388000, 2300000, 520, 510
TRANSFORM = from_origin(WEST, NORTH, STEP, STEP)

EUROSTAT = "https://ec.europa.eu/eurostat/"
ACCESS = EUROSTAT + "web/gisco/geodata/geographic-accessibility"
ACCESS_FILE = EUROSTAT + "cache/GISCO/pub/accessibility/services/euro_access_"
WORLDPOP = "https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2021/BGR/v1/100m/constrained/bgr_pop_2021_CN_100m_R2025A_v1.tif"
WORLDPOP_SHA = "b34ad7128a047814a179741a77bbcc547f30b4e41cec7f7e2d39c8e56484ff0d"
CENSUS_SHA = "658b78f8ea695aa1c0e6108ef5afb20bf1d02376dbdac34f989fb0f3cf0beea6"

# Inclusive byte ranges of the reviewed 510 scan lines and TIFF directory.
# The digest covers the concatenation of the 8-byte header, scan lines and directory.
SOURCES = {
    "schools": (
        "education_2023_FOOT_BIKE_M_100m_v2026_10",
        (1965886118, 2001718511),
        (2324628958, 2324997537),
        "bc3cd3644d5d1a1684d8480eed65fddab0c2523d9759b70270e45c2f0173e757",
        "Primary education, combined walking and cycling network distance",
        "2019 Bulgarian education register listed in Eurostat metadata",
    ),
    "healthcare": (
        "healthcare_2023_CAR_S_100m_v2026_10",
        (1765123061, 1796360999),
        (2087525192, 2087893771),
        "eb713ee742d2c18b1779637a599cb198b8fc43a19cfe79dd6ae939c8af1ec9e0",
        "Main healthcare services, modeled driving time",
        "December 2022 Bulgarian National Statistical Institute data",
    ),
    "charging": (
        "evrp_2025_CAR_M_100m_v2026_09",
        (2484206944, 2535110198),
        (2945361312, 2945729891),
        "2ea70190fe235489bcb67a1526f05ab5856d0a5b73c8f8c2d37bfb950d1ee6dc",
        "Electric vehicle charging points, driving distance",
        "2025 charging points, 2023 road network",
    ),
}


def fetch(file, url, span=None):
    if file.exists():
        return file.read_bytes()
    headers = {}
    if span:
        start, end = span
        headers["Range"] = f"bytes={start}-{end}"
    with urlopen(Request(url, headers=headers), timeout=240) as res:
        if span and (
            res.status != 206
            or not res.headers.get("Content-Range", "").startswith(
                f"bytes {start}-{end}/"
            )
        ):
            raise ValueError(f"{url} did not return the requested range")
        body = res.read()
    if span and len(body) != end - start + 1:
        raise ValueError(f"Incomplete range for {url}")
    file.write_bytes(body)
    return body


def accessibility(key, cache):
    name, data_range, directory_range, digest, description, vintage = SOURCES[key]
    url = ACCESS_FILE + name + ".tif"
    parts = {"head": (0, 7), "data": data_range, "tail": directory_range}
    integrity = sha256()
    # Sparse TIFF. GDAL needs the directory and the strips we read, not all of Europe.
    with tempfile.NamedTemporaryFile() as tmp:
        for ext, span in parts.items():
            body = fetch(cache / f"{name}.{ext}", url, span)
            integrity.update(body)
            tmp.seek(span[0])
            tmp.write(body)
        if integrity.hexdigest() != digest:
            raise ValueError(f"Unreviewed GeoTIFF revision or corrupt cache for {key}")
        tmp.flush()
        k = 5 if key == "charging" else 3
        with rio.open(tmp.name) as src:
            row, col = src.index(WEST + STEP / 2, NORTH - STEP / 2)
            window = rio.windows.Window(col, row, WIDTH, HEIGHT)
            if (
                src.crs != CRS
                or src.window_transform(window) != TRANSFORM
                or src.descriptions != ("n1", f"n{k}")
                or src.nodata != -9999
            ):
                raise ValueError(f"Unexpected grid or band definitions for {key}")
            values = src.read(window=window).transpose(1, 2, 0).astype(np.int32)
    if np.any(values >= NODATA):
        raise ValueError(
            f"Value cannot fit in a UInt16 with a reserved sentinel in {key}"
        )
    values[values == -9999] = NODATA
    nearest, mean = values[:, :, 0], values[:, :, 1]
    if np.any((mean != NODATA) & (mean < nearest)):
        raise ValueError(f"Inconsistent distances in {key}")
    is_ev = key == "charging"
    return values, {
        "source": "Eurostat GISCO, Geographic accessibility",
        "url": ACCESS,
        "download": url,
        "edition": "2025 (v2026_09)" if is_ev else "2023 (v2026_10)",
        "inputs": vintage,
        "description": description,
        "bands": ["nearest", f"mean{k}"],
        "units": "s" if key == "healthcare" else "m",
        "attribution": "© European Union 2026. Cropped to Sofia and re-encoded.",
        "methodology": EUROSTAT
        + "documents/d/gisco/documentation_"
        + ("evrp" if is_ev else "education_healthcare"),
        "rangesSha256": digest,
    }


def allocate(weights, total):
    """Apportion an integer count with a stable largest-remainder tie break."""
    if not total:
        return np.zeros_like(weights, dtype=np.int32)
    if weights.sum() <= 0:
        raise ValueError("Positive census total without WorldPop support")
    model = weights / weights.sum() * total
    counts = np.floor(model).astype(np.int32)
    order = np.argsort((counts - model).ravel(), kind="stable")
    counts.flat[order[: total - counts.sum()]] += 1
    if counts.sum() != total or np.any((counts > 0) & (weights <= 0)):
        raise ValueError("Population allocation failed")
    return counts


def population(cache, census):
    # Reuse the exact census edition and disclosure treatment from GeoPulse.
    rows = census.read_text().split("FROM (VALUES\n", 1)[1].split("\n) AS cells", 1)[0]
    if sha256(rows.encode()).hexdigest() != CENSUS_SHA:
        raise ValueError("Check census edition, coverage and suppression codes")
    tif = cache / WORLDPOP.rsplit("/", 1)[1]
    if sha256(fetch(tif, WORLDPOP)).hexdigest() != WORLDPOP_SHA:
        raise ValueError("WorldPop input changed")
    weights = np.zeros((HEIGHT, WIDTH), dtype=np.float64)
    with rio.open(tif) as src:
        reproject(
            rio.band(src, 1),
            weights,
            dst_transform=TRANSFORM,
            dst_crs=CRS,
            dst_nodata=0,
            resampling=Resampling.sum,
        )
    if not np.all(np.isfinite(weights)) or np.any(weights < 0):
        raise ValueError("Invalid WorldPop weights")
    values = np.full((HEIGHT, WIDTH, 1), NODATA, dtype=np.int32)
    for line in rows.splitlines():
        e, n, total, *_ = line.rstrip(",").strip("()").split(",")
        if total == "NULL":
            continue
        r = (NORTH - int(n) - 1000) // STEP
        c = (int(e) - WEST) // STEP
        block = values[r : r + 10, c : c + 10, 0]
        if block.shape != (10, 10) or (block != NODATA).any():
            raise ValueError("Duplicate or out-of-range census cell")
        block[:] = allocate(weights[r : r + 10, c : c + 10], int(total))
    if values[values != NODATA].sum() != 1308202:
        raise ValueError("Unexpected census crop total")
    return values, {
        "source": "Eurostat Census 2021 V3 and WorldPop Global2",
        "url": EUROSTAT + "web/gisco/geodata/population-distribution/population-grids",
        "download": WORLDPOP,
        "edition": "2021 (Census V3, WorldPop R2025A v1)",
        "description": "Modeled residents per 100 m cell. WorldPop constrained estimates reprojected and used as weights within each 1 km census cell. Rounded to preserve parent totals.",
        "bands": ["residents"],
        "units": "people",
        "attribution": "© European Union 2026. WorldPop, University of Southampton, Bondarenko et al. (2025), CC BY 4.0. Cropped to Sofia, reprojected and combined.",
        "worldPop": "https://doi.org/10.5258/SOTON/WP00839",
        "worldPopLicense": "https://creativecommons.org/licenses/by/4.0/",
        "worldPopSha256": WORLDPOP_SHA,
        "censusRowsSha256": CENSUS_SHA,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="directory for reviewed raw inputs")
    parser.add_argument("--census", type=Path, default=CENSUS)
    parser.add_argument(
        "--check", action="store_true", help="compare without writing assets"
    )
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        grids = dict(
            zip(
                SOURCES,
                pool.map(lambda key: accessibility(key, options.cache), SOURCES),
            )
        )
    grids["population"] = population(options.cache, options.census)

    assets = {}
    layers = {}
    for key, (values, details) in grids.items():
        valid = values[values != NODATA]
        if (
            values.shape != (HEIGHT, WIDTH, len(details["bands"]))
            or valid.size == 0
            or valid.min() < 0
            or valid.max() >= NODATA
        ):
            raise ValueError(f"Invalid grid shape or range for {key}")
        file = f"{key}.bin"
        body = values.astype("<u2").tobytes()
        assets[file] = body
        layers[key] = {
            "file": file,
            **details,
            "validCells": np.sum(values != NODATA, axis=(0, 1)).tolist(),
            "sha256": sha256(body).hexdigest(),
        }

    metadata = {
        "crs": CRS,
        "west": WEST,
        "north": NORTH,
        "cellSize": STEP,
        "width": WIDTH,
        "height": HEIGHT,
        "nodata": NODATA,
        "encoding": "uint16le",
        "layout": "North to south, west to east, bands interleaved per pixel",
        "retrieved": "2026-12-30",
        "eurostatReuse": EUROSTAT + "web/main/help/copyright-notice",
        "disclaimer": "Eurostat is not responsible for the modifications or the resulting analysis.",
        "layers": layers,
    }
    assets["grids.json"] = (
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n"
    ).encode()
    if not options.check:
        OUT.mkdir(exist_ok=True, parents=True)
    for name, body in assets.items():
        path = OUT / name
        if options.check:
            if path.read_bytes() != body:
                raise ValueError(f"Rebuild differs from {path}")
        else:
            path.write_bytes(body)
        print(name, len(body), sha256(body).hexdigest())


if __name__ == "__main__":
    main()
