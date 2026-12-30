"""Build Sofia's 100 m context rasters. See docs/environment-layers.md."""

import argparse
import json
import warnings
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path

import numpy as np
import rasterio as rio
import requests
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform_bounds

OUTPUT = Path(__file__).resolve().parents[1] / "public" / "intelligence"
CRS = "EPSG:3035"
WEST, NORTH, WIDTH, HEIGHT, STEP = 5388000, 2300000, 520, 510, 100
BOUNDS = WEST, NORTH - HEIGHT * STEP, WEST + WIDTH * STEP, NORTH
NODATA = 65535
PC = "https://planetarycomputer.microsoft.com/api/"
BANDS = ["lwir11", "qa_pixel", "qa", "cdist"]


def fetch(url, **params):
    response = requests.get(url, params=params, timeout=120)
    response.raise_for_status()
    return response


def scene_catalogue(cache):
    catalogue = cache / "stac.json"
    if not catalogue.exists():
        results = fetch(
            PC + "stac/v1/search",
            collections="landsat-c2-l2",
            bbox="23.3209,42.6959,23.3211,42.6961",
            datetime="2024-06-01T00:00:00Z/2026-08-31T23:59:59Z",
            limit=250,
        ).json()
        catalogue.write_text(json.dumps(results))
    else:
        results = json.loads(catalogue.read_text())
    scenes = [
        s
        for s in results["features"]
        if s["id"].startswith(("LC08_L2SP_184030_", "LC09_L2SP_184030_"))
        and s["id"].endswith("_T1")
        and s["id"].split("_")[3][4:6] in ("06", "07", "08")
        and s["properties"]["eo:cloud_cover"] < 15
    ]
    if len(scenes) != 22 or any(x["rel"] == "next" for x in results["links"]):
        raise ValueError("Check catalogue revision and scene count")
    return sorted(scenes, key=lambda s: s["properties"]["datetime"])


def download_thermal(cache):
    scenes = scene_catalogue(cache)
    paths = [cache / (s["assets"]["lwir11"]["href"].split("/")[-2] + ".npz") for s in scenes]
    if all(p.is_file() for p in paths):
        return paths
    token = fetch(PC + "sas/v1/token/landsateuwest/landsat-c2").json()["token"]

    def crop(scene, target):
        if not target.is_file():
            arrays = {}
            with rio.Env(
                GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                GDAL_HTTP_MAX_RETRY=3,
                GDAL_HTTP_RETRY_DELAY=2,
            ):
                for band in BANDS:
                    url = scene["assets"][band]["href"]
                    if not url.startswith(
                        "https://landsateuwest.blob.core.windows.net/landsat-c2/"
                    ):
                        raise ValueError("Check imagery provider")
                    with rio.open(url + "?" + token) as src:
                        box = transform_bounds(CRS, src.crs, *BOUNDS)
                        win = src.window(box[0] - 100, box[1] - 100, box[2] + 100, box[3] + 100)
                        win = win.round_offsets().round_lengths()
                        affine = src.window_transform(win)
                        if "transform" in arrays and not np.array_equal(
                            arrays["transform"], affine
                        ):
                            raise ValueError("Thermal grid misalignment")
                        arrays["transform"] = np.asarray(affine)
                        arrays["epsg"] = src.crs.to_epsg()
                        arrays[band] = src.read(1, window=win)
            np.savez_compressed(target, **arrays)
            print("Cropped", target.name, flush=True)
        return target

    with ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(crop, scenes, paths))


def sample_grid(data, src_transform, src_crs, resolution):
    """Sample source pixels on a fine equal-area grid, preserving classes and QA masks."""
    cells = STEP // resolution
    out = np.zeros((HEIGHT * cells, WIDTH * cells), dtype=data.dtype)
    reproject(
        data,
        out,
        src_transform=src_transform,
        src_crs=src_crs,
        dst_transform=from_origin(WEST, NORTH, resolution, resolution),
        dst_crs=CRS,
        resampling=Resampling.nearest,
    )
    return out.reshape(HEIGHT, cells, WIDTH, cells)


def thermal_scene(path, digest):
    with np.load(path) as arrays:
        dn, flags, uncertainty, cloud_dist = (arrays[b] for b in BANDS)
        digest.update(path.stem.encode())
        for array in (
            arrays["epsg"],
            arrays["transform"],
            dn,
            flags,
            uncertainty,
            cloud_dist,
        ):
            digest.update(array.tobytes())
        keep = ((flags & 255) == 64) & (dn > 0)  # clear dry land
        keep &= (uncertainty >= 0) & (uncertainty <= 300) & (cloud_dist >= 100)
        subgrid = sample_grid(
            np.where(keep, dn, 0),
            rio.Affine(*arrays["transform"][:6]),
            int(arrays["epsg"]),
            10,
        )
    fraction = (subgrid > 0).sum(axis=(1, 3))
    mean_dn = subgrid.sum(axis=(1, 3)) / np.maximum(1, fraction)
    return np.where(fraction >= 80, mean_dn * 0.00341802 + 149 - 273.15, np.nan)


def heat(scenes):
    # Centre at the project's test pin 23.321 E, 42.696 N in EPSG:3035.
    yy, xx = np.ogrid[:HEIGHT, :WIDTH]
    reference = (WEST + (xx + 0.5) * STEP - 5409478) ** 2 + (
        NORTH - (yy + 0.5) * STEP - 2273359
    ) ** 2 <= 8000**2
    anomalies, years, used = [], [], []
    digest = sha256()
    for path in sorted(scenes):
        temp = thermal_scene(path, digest)
        core = temp[reference]
        if np.isfinite(core).mean() < 0.6:
            continue
        baseline = np.nanmedian(core)
        anomalies.append(temp - baseline)
        years.append(path.name.split("_")[3][:4])
        used.append({"scene": path.stem, "referenceC": round(float(baseline), 2)})
    if digest.hexdigest() != "64b30cdb5a725ef0cc94150dcb20a99f2a4b3c6742074a103cb58e641b86407f":
        raise ValueError("Inspect revised Landsat source crops before publishing.")
    stack = np.stack(anomalies)
    count = np.isfinite(stack).sum(axis=0)
    seasons = sum(
        np.any(np.isfinite(stack[np.array(years) == year]), axis=0) for year in sorted(set(years))
    )
    good = (count >= 4) & (seasons >= 2)
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", "All-NaN slice encountered")
        median = np.nanmedian(stack, axis=0)
    encoded = np.where(good, np.rint(median * 10) + 1000, NODATA)
    return np.stack((encoded, np.where(good, count, NODATA)), axis=2), sorted(
        used, key=lambda x: x["scene"].split("_")[3]
    )


WORLD = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_N42E021_Map.tif"
)


def canopy(cache):
    target = cache / "world.tif"
    if not target.is_file():
        with (
            rio.Env(
                GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                GDAL_HTTP_MAX_RETRY=3,
                GDAL_HTTP_RETRY_DELAY=2,
            ),
            rio.open(WORLD) as src,
        ):
            box = transform_bounds(
                CRS,
                src.crs,
                WEST - 100,
                BOUNDS[1] - 100,
                BOUNDS[2] + 100,
                NORTH + 100,
            )
            win = src.window(*box).round_offsets().round_lengths()
            data = src.read(1, window=win)
            with rio.open(
                target,
                "w",
                driver="GTiff",
                width=data.shape[1],
                height=data.shape[0],
                count=1,
                crs=src.crs,
                transform=src.window_transform(win),
                dtype=data.dtype,
                compress="deflate",
            ) as dst:
                dst.write(data, 1)
    with rio.open(target) as src:
        pixels = src.read(1)
        if (
            sha256(pixels.tobytes()).hexdigest()
            != "8ff8d422ae031864821aef38674a986ea8296304f3fea203f7330b1591851e3b"
        ):
            raise ValueError("WorldCover crop has changed. Check the source edition.")
        grid = sample_grid(pixels, src.transform, src.crs, 5)
    valid = (grid != 0).sum(axis=(1, 3))
    trees = (grid == 10).sum(axis=(1, 3))
    return np.where(valid == 400, np.rint(trees / 4), NODATA)


ATLAS = "https://mapserver.dataspace.copernicus.eu/ogc"
ATLAS_LAYER = "UA_LCU_2021_VECTOR"
GROUPS = {
    1: "Urban fabric and isolated structures",
    2: "Industrial, commercial, public, military and private units",
    3: "Transport",
    4: "Urban green, sport and leisure",
    5: "Forest, natural areas and wetlands",
    6: "Agriculture",
    7: "Water",
    8: "Extraction, construction and unused land",
}


def metadata(used):
    return {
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
        "layers": {
            "canopy": {
                "bands": ["treeClassShare"],
                "units": "%",
                "source": "ESA WorldCover",
                "edition": "2021 v200",
                "url": "https://esa-worldcover.org/en/data-access",
                "download": WORLD,
                "doi": "https://doi.org/10.5281/zenodo.7254221",
                "license": "https://creativecommons.org/licenses/by/4.0/",
                "attribution": "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
                "description": "Class 10 (tree cover) share of the 100 m cell, rounded to whole percent. Cropped and aggregated from nominal 10 m land cover. Does not measure canopy density or public access.",
            },
            "landuse": {
                "bands": ["dominantClass"],
                "units": "category",
                "classes": GROUPS,
                "source": "Copernicus Urban Atlas",
                "edition": "2021",
                "url": "https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2021",
                "download": ATLAS + "?service=WMS&request=GetCapabilities&version=1.3.0",
                "layer": ATLAS_LAYER,
                "doi": "https://doi.org/10.2909/05ae1ee1-e550-4e66-b74d-4926322d981a",
                "license": "https://land.copernicus.eu/en/faq/data-use-terms-and-conditions",
                "attribution": "Generated using European Union's Copernicus Land Monitoring Service information. © European Union, Copernicus Land Monitoring Service, European Environment Agency (EEA).",
                "description": "Dominant grouped land-use class in each 100 m cell. The 2021 product is awaiting validation. Does not indicate planning rights or occupancy.",
            },
            "heat": {
                "bands": ["relativeTemperature", "observations"],
                "units": "°C, dates",
                "decodeC": "(value - 1000) / 10",
                "source": "USGS Landsat 8/9 Collection 2 Level-2",
                "edition": "June–August 2024–2026",
                "url": "https://www.usgs.gov/landsat-missions/landsat-collection-2-surface-temperature",
                "download": PC + "stac/v1/collections/landsat-c2-l2",
                "doi": "https://doi.org/10.5066/P9OGBGM6",
                "license": "https://www.usgs.gov/latest-landsat-newsletter/latest-landsat-november-2025",
                "attribution": "Landsat imagery courtesy of the U.S. Geological Survey. Public domain. Cropped, screened and aggregated.",
                "description": "Median daytime land-surface temperature difference from the same scene's clear-land median within 8 km of 23.321 E, 42.696 N. At least four usable dates covering at least two summers. Air and interior temperatures can differ.",
                "scenes": used,
            },
        },
    }


def publish(grids, info, check):
    files = {}
    for key, values in grids.items():
        spec = info["layers"][key]
        values = values.reshape(HEIGHT, WIDTH, len(spec["bands"]))
        valid = values != NODATA
        if not (np.all((0 <= values) & (values <= NODATA)) and np.all(values == np.rint(values))):
            raise ValueError(f"{key}: invalid grid values")
        if np.mean(valid) < 0.9:
            raise ValueError(f"{key}: inspect incomplete coverage")
        content = values.astype("<u2").tobytes()
        name = f"{key}.bin"
        spec.update(
            file=name,
            validCells=valid.sum(axis=(0, 1)).tolist(),
            sha256=sha256(content).hexdigest(),
        )
        files[name] = content
    files["environment.json"] = (json.dumps(info, indent=2, ensure_ascii=False) + "\n").encode()
    if not check:
        OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        if check:
            if (OUTPUT / name).read_bytes() != content:
                raise ValueError(f"{name} differs from regenerated data")
        else:
            (OUTPUT / name).write_bytes(content)
        print(name, len(content), sha256(content).hexdigest())


# Reviewed Urban Atlas legend fills only. Unrecognised or blended colours are unknown.
COLOURS = {
    1: "800000 bf0000 ff4040 ff8080 ffbfbf cc6666",  # 11100–11300
    2: "cc4df2",  # 12100
    3: "959595 b3b3b3 595959 e6cccc e6cce6",  # 12210–12400
    4: "8cdc00 74b800 5a8f00 afd2a5",  # 14110–14200
    5: "008c00 ccf24d ccffcc a6a6ff",  # 31000–40000
    6: "ffffa8 f2a64d e6e64d ffe64d",  # 21000–24000
    7: "80f2e6",  # 50000
    8: "734d37 b9a56e 874545",  # 13100–13400
}


def dominant(grid):
    rows, cols = grid.shape
    samples = grid.reshape(rows // 20, 20, cols // 20, 20)
    counts = np.stack([(samples == group).sum(axis=(1, 3)) for group in GROUPS], axis=2)
    ties = (counts == counts.max(axis=2, keepdims=True)).sum(axis=2) > 1
    return np.where((counts.sum(axis=2) < 280) | ties, NODATA, counts.argmax(axis=2) + 1)


def landuse(cache):
    # 12 adjacent GetMap requests below the WMS 4096 pixel limit.
    lookup = np.zeros(1 << 24, dtype="uint8")
    for group, colours in COLOURS.items():
        lookup[[int(hex_rgb, 16) for hex_rgb in colours.split()]] = group
    digest = sha256()

    def block(row, col):
        target = cache / f"ua-{row}-{col}.png"
        if not target.is_file():
            west, north = WEST + col * 13000, NORTH - row * 17000
            response = fetch(
                ATLAS,
                service="WMS",
                version="1.1.1",
                request="GetMap",
                layers=ATLAS_LAYER,
                styles="",
                srs=CRS,
                bbox=f"{west},{north - 17000},{west + 13000},{north}",
                width=2600,
                height=3400,
                format="image/png",
                transparent="true",
            )
            if not response.content.startswith(b"\x89PNG"):
                raise ValueError("Check Urban Atlas WMS availability")
            target.write_bytes(response.content)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", rio.errors.NotGeoreferencedWarning)
            with rio.open(target) as src:
                rgba = src.read()
        if rgba.shape != (4, 3400, 2600):
            raise ValueError("Unexpected Urban Atlas response")
        digest.update(rgba.tobytes())
        r, g, b, alpha = rgba.astype("uint32")
        values = lookup[(r << 16) + (g << 8) + b]
        values[alpha != 255] = 0
        return dominant(values)

    output = np.block([[block(r, c) for c in range(4)] for r in range(3)])
    if digest.hexdigest() != "0ddcf5c4915a860a8cbeaaea8ace5323a51848a61b5005db0e30e3728b204e6b":
        raise ValueError("Urban Atlas has changed. Check the legend and source edition.")
    return output


def main(cache, check):
    cache.mkdir(parents=True, exist_ok=True)
    thermal, used = heat(download_thermal(cache))
    grids = {"canopy": canopy(cache), "heat": thermal, "landuse": landuse(cache)}
    publish(grids, metadata(used), check)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="Scratch directory for public source crops")
    parser.add_argument("--check", action="store_true", help="Compare without changing assets")
    args = parser.parse_args()
    main(args.cache, args.check)
