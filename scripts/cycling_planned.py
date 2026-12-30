"""Reproduce the 17 February 2020 SofiaPlan cycling proposals with pyproj.

The catalog at https://api.sofiaplan.bg/datasets lists the edition as
mobilnost.velo_predvideni_25_sofpr_20200217. Keep these plans separate
from the mapped cycleways in context.py. Current status is unknown.

    curl -fsSL https://api.sofiaplan.bg/datasets/146 -o 146.geojson
    python3 scripts/cycling_planned.py 146.geojson
"""

import argparse
import hashlib
import json
from pathlib import Path

from pyproj import Geod

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("plans", type=Path)
raw = parser.parse_args().plans.read_bytes()
if hashlib.sha256(raw).hexdigest() != "2f6b7b55194aee817ab84f3a1f1c094faeba4993e0c56dfc2d26b14cd01d1a32":
    raise ValueError("SofiaPlan 146 changed. Review the data and update the edition first.")

data = json.loads(raw)
geod = Geod(ellps="WGS84")
for feature in data["features"]:
    parts = feature["geometry"]["coordinates"]
    # Measure each part separately to avoid connecting disjoint lines.
    metres = round(sum(geod.line_length(*zip(*part)) for part in parts))
    p = feature["properties"]
    # SofiaPlan does not define the numeric priority and project codes.
    feature["properties"] = {"id": p["id"], "name": p["name"] or "", "metres": metres}
    if p["note"]:
        feature["properties"]["note"] = p["note"]

out = Path(__file__).resolve().parents[1] / "src/data/context/cycling-planned.json"
out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(out.name, len(data["features"]))
