"""Generate the Sofia trading hours snapshot. See docs/trading-hours.md."""

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

import osmium

OUT = Path(__file__).resolve().parents[1] / "public/intelligence/trading-hours-20261226.json"
DIGEST = "9ade89a9058c0f50d3f73e682bc80fec5cc49bda99c7565bdcc5fc32a089e2bc"
# Inside the BBBike extract and the study rectangle. Keep in sync with tradingHours.ts.
BOUNDS = (23.14, 42.557, 23.525, 42.825)
# First matching tag wins for multi-tagged points. Each node ID appears once.
TAGS = {
    ("amenity", "cafe"): "cafe",
    ("shop", "bakery"): "bakery",
    ("shop", "convenience"): "convenience",
    ("shop", "supermarket"): "supermarket",
    ("shop", "hairdresser"): "salon",
    ("leisure", "fitness_centre"): "gym",
    ("amenity", "restaurant"): "restaurant",
    ("amenity", "fast_food"): "fast_food",
    ("amenity", "pharmacy"): "pharmacy",
    ("shop", "clothes"): "clothes",
    ("amenity", "school"): "school",
    ("railway", "subway_entrance"): "subway",
}


def snapshot(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the archived BBBike Sofia PBF of 26 December 2026")
    nodes = osmium.FileProcessor(str(path), osmium.osm.NODE)
    nodes.with_filter(osmium.filter.TagFilter(*TAGS))
    west, south, east, north = BOUNDS
    rows = []
    for node in nodes:
        tags = node.tags
        if not node.location.valid() or tags.get("access") in ("private", "no", "permit"):
            continue
        if tags.get("foot") in ("no", "private") or any(
            tags.get(k) == "yes" for k in ("disused", "abandoned", "demolished", "construction")
        ):
            continue
        lon, lat = node.location.lon, node.location.lat
        if not (west <= lon <= east and south <= lat <= north):
            continue
        category = next(label for (key, value), label in TAGS.items() if tags.get(key) == value)
        name = tags.get("name") or tags.get("name:bg") or tags.get("brand") or ""
        hours = (tags.get("opening_hours") or "").strip()
        rows.append([node.id, lon, lat, category, " ".join(name.split()), hours])
    if len(set(r[0] for r in rows)) != len(rows) or set(r[3] for r in rows) != set(TAGS.values()):
        raise ValueError("Check OSM identity and category coverage")
    print("Selected points", len(rows), Counter(r[3] for r in rows))
    print("With hours", sum(bool(r[5]) for r in rows), Counter(r[3] for r in rows if r[5]))
    return {
        "source": "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright",
        "date": "2026-12-26",
        "bounds": BOUNDS,
        "fields": ["node", "longitude", "latitude", "category", "name", "opening_hours"],
        "rows": sorted(rows),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--check", action="store_true", help="Compare without writing")
    args = parser.parse_args()
    encoded = json.dumps(snapshot(args.pbf), ensure_ascii=False, separators=(",", ":")) + "\n"
    if args.check:
        if OUT.read_text(encoding="utf-8") != encoded:
            raise SystemExit("Trading hours snapshot differs")
    else:
        OUT.write_text(encoded, encoding="utf-8")
