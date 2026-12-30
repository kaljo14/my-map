"""Rebuild SofiaPlan's historical park entrances. Requires Shapely >= 2.1 and pyproj.

Run python scripts/park_gates.py to generate or add --check to reproduce and
verify the checked-in layer. Use --inputs DIR to read cached 70.json and 235.json.
"""

import argparse
import json
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

import shapely
from pyproj import Transformer
from shapely.geometry import shape

OUT = Path(__file__).resolve().parents[1] / "public/intelligence/park-gates.json"
API = "https://api.sofiaplan.bg/datasets/"
DIGESTS = {
    70: "64696b5205fae85024465017316c12018e9843156a03de21a90730bf79bd65cf",
    235: "6e130241b669dfbd5126a5512764c2d0e853729586c43302bf0e9143fdb1bf8d",
}
NEAR_METRES = 25
project = Transformer.from_crs(4326, 32634, always_xy=True).transform


def load(number, inputs):
    if inputs:
        body = (inputs / f"{number}.json").read_bytes()
    else:
        with urlopen(API + str(number), timeout=30) as response:
            body = response.read()
    if sha256(body).hexdigest() != DIGESTS[number]:
        raise ValueError(
            f"Dataset {number} changed. Review its vintage, rights and geometry."
        )
    return json.loads(body)["features"]


def build(entrances, parks):
    # The source contains singleton MultiPoints. Only identical coordinates merge.
    # Do not publish free text, infer names or assign a park by proximity.
    grouped = defaultdict(list)
    for feature in entrances:
        geometry = feature["geometry"]
        if geometry["type"] != "MultiPoint" or len(geometry["coordinates"]) != 1:
            raise ValueError("Unexpected park entrance geometry")
        xy = tuple(geometry["coordinates"][0])
        grouped[xy].append(feature["properties"]["id"])
    coordinates = list(grouped)
    points = shapely.transform(shapely.points(coordinates), project, interleaved=False)
    polygons = shapely.transform(
        [shape(f["geometry"]) for f in parks], project, interleaved=False
    )
    if (
        len(polygons) != 929
        or not shapely.is_valid(polygons).all()
        or shapely.is_empty(polygons).any()
    ):
        raise ValueError("Recheck SofiaPlan polygon coverage")
    # Searching polygon interiors would give 0 m everywhere inside a park.
    index = shapely.STRtree(shapely.boundary(polygons))
    pairs, distances = index.query_nearest(
        points, return_distance=True, all_matches=True
    )
    matches = defaultdict(list)
    for (point, polygon), distance in zip(pairs.T, distances, strict=True):
        props = parks[polygon]["properties"]
        matches[point].append((props["object_id"], props["id"], float(distance)))

    features = []
    for i, xy in enumerate(coordinates):
        records = sorted(grouped[xy])
        # Five points have equally close polygons. Preserve all tied source IDs.
        nearest = sorted(matches[i])
        metres = nearest[0][2]
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": list(xy)},
                "properties": {
                    "id": records[0],
                    "records": ", ".join(map(str, records)),
                    "boundaryM": round(metres, 1),
                    "near": int(metres <= NEAR_METRES),
                    "parkIds": ", ".join(str(match[0]) for match in nearest),
                    "parkGuids": ", ".join(match[1] for match in nearest),
                },
            }
        )

    return {
        "type": "FeatureCollection",
        "attribution": "Общинско предприятие Софияплан · 70 / 235 · 14.09.2020",
        "rights": "https://sofiaplan.bg/права-за-ползване-на-материали/",
        "catalogue": API.rstrip("/"),
        "edition": "2020-09-14",
        "retrieved": "2026-12-30",
        "sources": [
            {"url": API + str(number), "sha256": digest, "records": count}
            for (number, digest), count in zip(
                DIGESTS.items(), [len(entrances), len(parks)], strict=True
            )
        ],
        "method": "Coincident entrance coordinates grouped with all dataset 70 IDs in records. boundaryM is the distance in metres to the closest dataset 235 polygon boundary in EPSG:32634. parkIds and parkGuids preserve all tied object_id and id values in the same order.",
        "nearThresholdMetres": NEAR_METRES,
        "limitations": "The proximity flag is a geometry check. Park identity, physical gates, current opening and public access are unverified.",
        "features": features,
    }


def verify(data, entrances):
    """Regression checks for the reviewed edition, including ambiguity and outliers."""
    by_id = {}
    near = ties = 0
    for f in data["features"]:
        props = f["properties"]
        ids = [int(n) for n in props["records"].split(", ")]
        if props["id"] != ids[0] or props["boundaryM"] < 0:
            raise ValueError("Invalid entrance ID or distance")
        near += props["near"]
        ties += "," in props["parkIds"]
        for n in ids:
            if n in by_id:
                raise ValueError("Duplicate entrance ID")
            by_id[n] = f
    if (len(data["features"]), len(by_id), near, ties) != (1638, 1641, 1414, 5):
        raise ValueError("Unexpected coverage or boundary match counts")
    for entry in entrances:
        copy = by_id[entry["properties"]["id"]]
        if copy["geometry"]["coordinates"] != entry["geometry"]["coordinates"][0]:
            raise ValueError("Entrance position changed")
    if by_id[84] != by_id[328] or by_id[1]["properties"]["parkIds"] != "85":
        raise ValueError("Coincident records or nearest object IDs changed")
    for record, expected in [(1, 9.0), (574, 952.4)]:
        if by_id[record]["properties"]["boundaryM"] != expected:
            raise ValueError("Unexpected projected boundary distance")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--inputs", type=Path)
    args = parser.parse_args()
    entrances = load(70, args.inputs)
    data = build(entrances, load(235, args.inputs))
    verify(data, entrances)
    body = (
        json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + "\n"
    ).encode()
    if args.check:
        if OUT.read_bytes() != body:
            raise ValueError("Rebuild differs from published park entrances")
    else:
        OUT.parent.mkdir(exist_ok=True, parents=True)
        OUT.write_bytes(body)
    print(OUT.name, len(data["features"]), sha256(body).hexdigest())


if __name__ == "__main__":
    main()
