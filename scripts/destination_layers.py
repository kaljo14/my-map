"""Reproduce the dated map layers from local archives. See docs/location-intelligence.md."""

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

import osmium
import shapely as sh
from pyproj import Transformer

OUT = Path(__file__).resolve().parents[1] / "public/intelligence"
BOUNDS = sh.box(23.14, 42.54, 23.61, 42.86)
TAGS = {
    "amenity": {
        "school",
        "kindergarten",
        "university",
        "college",
        "hospital",
        "marketplace",
    },
    "shop": {"mall", "supermarket", "convenience", "department_store"},
}
HIDDEN = {
    "no",
    "vacant",
    "abandoned",
    "closed",
    "construction",
    "disused",
    "proposed",
    "demolished",
}
OSM = "© OpenStreetMap contributors · 2026-12-26 · ODbL 1.0 · https://www.openstreetmap.org/copyright"


def verify(path, expected):
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(
            f"Check the source date, terms and coverage of {path} before publishing a different edition."
        )


def feature(geom, **props):
    if geom.is_empty or not geom.is_valid:
        raise ValueError("Invalid geometry")
    return {
        "type": "Feature",
        "properties": props,
        "geometry": json.loads(sh.to_geojson(geom)),
    }


def packed(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def save(filename, rows, source):
    print(filename, len(rows), Counter(r["properties"].get("kind") for r in rows))
    if not rows:
        raise ValueError("Refusing to publish an empty extract")
    (OUT / (filename + ".json")).write_text(
        packed({"type": "FeatureCollection", "attribution": source, "features": rows})
        + "\n"
    )


def extract(path):
    verify(path, "9ade89a9058c0f50d3f73e682bc80fec5cc49bda99c7565bdcc5fc32a089e2bc")
    records = defaultdict(list)
    factory = osmium.geom.WKBFactory()
    for item in osmium.FileProcessor(str(path)).with_locations().with_areas():
        if not (item.is_node() or item.is_area()):
            continue
        t = item.tags
        kind = next((t.get(k) for k, v in TAGS.items() if t.get(k) in v), None)
        crossing = t.get("highway") == "crossing"
        entry = t.get("entrance") in {"yes", "main", "shop"}
        if not (kind or crossing or entry):
            continue
        if (
            t.get("access") in ("no", "private")
            or any(t.get(k) == "yes" for k in HIDDEN)
            or any(
                t.get(k) in HIDDEN for k in ("amenity", "shop", "tourism", "leisure")
            )
        ):
            continue
        if item.is_area():
            if not kind:
                continue
            geom = sh.from_wkb(factory.create_multipolygon(item))
            if (
                not geom.is_valid
                or geom.is_empty
                or not BOUNDS.contains(geom.representative_point())
            ):
                continue
            osm = ("way/" if item.from_way() else "relation/") + str(item.orig_id())
        else:
            if not item.location.valid():
                continue
            geom = sh.Point(item.location.lon, item.location.lat)
            if not BOUNDS.contains(geom):
                continue
            osm = "node/" + str(item.id)
        name = " ".join(t.get("name", "").split())
        if kind:
            records["destinations"].append(feature(geom, kind=kind, name=name, osm=osm))
        if item.is_node() and crossing:
            records["crossings"].append(
                feature(geom, kind="crossing", osm=osm, detail=t.get("crossing", ""))
            )
        if item.is_node() and entry:
            records["entrances"].append(
                feature(
                    geom,
                    kind=t.get("entrance"),
                    osm=osm,
                    name=name,
                    access=t.get("access", ""),
                    level=t.get("level", ""),
                )
            )
    for key, rows in records.items():
        save(key, rows, OSM)
    return [
        f for f in records["destinations"] if f["geometry"]["type"] == "MultiPolygon"
    ]


def site_table(areas, path):
    rows = packed(areas)
    if "$osm$" in rows:
        raise ValueError("Invalid delimiter")
    with path.open("x") as out:
        out.write(f"""-- Generated with my-map/scripts/destination_layers.py. {OSM}
-- Mapped areas only. No verified business counts are derived from these polygons.
CREATE TABLE sofia_destinations_20261226 (
 osm text PRIMARY KEY, kind text NOT NULL, name text NOT NULL,
 geom geometry(MultiPolygon,4326) NOT NULL CHECK (ST_IsValid(geom) AND NOT ST_IsEmpty(geom))
);
INSERT INTO sofia_destinations_20261226
SELECT p->>'osm',p->>'kind',p->>'name',ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'),4326)
FROM jsonb_array_elements($osm$\n{rows}\n$osm$::jsonb) AS items(f)
CROSS JOIN LATERAL (SELECT f->'properties' AS p) props;
CREATE INDEX sofia_destinations_20261226_geom ON sofia_destinations_20261226 USING gist(geom);
""")


def historic(path):
    verify(path, "96db302f4082e232360239d2aae04c7666abaa96cf05cc8f3e836dd4bd985230")
    rows = []
    for f in json.loads(path.read_text())["features"]:
        geom = sh.from_geojson(packed(f["geometry"]))
        if not geom.is_valid:
            geom = sh.make_valid(geom)
        text = f["properties"]["leg"]
        kind = "4a" if "4а" in text else "4b" if "4б" in text else "green"
        rows.append(feature(geom, kind=kind, record=f["properties"]["id"]))
    save(
        "heritage-zones",
        rows,
        "ОП Софияплан · 25.03.2009 · https://api.sofiaplan.bg/datasets/582",
    )


def collisions(path):
    verify(path, "48c6bddbb4e7c283fcdc0974f99ed574133c64e99fe2345edeac6610cf79d51b")
    project = Transformer.from_crs(4326, 3035, always_xy=True).transform
    restore = Transformer.from_crs(3035, 4326, always_xy=True).transform
    counts = defaultdict(Counter)
    skipped = 0
    with path.open() as stream:
        for r in csv.DictReader(stream, delimiter="\t"):
            if r["municipality"] != "СТОЛИЧНА" or r["crashdate"][:4] not in (
                "2024",
                "2025",
            ):
                continue
            try:
                lng, lat = float(r["longitude"]), float(r["latitude"])
            except ValueError:
                skipped += 1
                continue
            if not BOUNDS.contains(sh.Point(lng, lat)):
                skipped += 1
                continue
            x, y = project(lng, lat)
            c = counts[int(x // 100) * 100, int(y // 100) * 100]
            c["total"] += 1
            if r["crashtype"] == "1357":
                c["pedestrian"] += 1
            if r["crashtype"] == "1358":
                c["bike"] += 1
            if r["ismajor"] == "1":
                c["major"] += 1
    print(
        "Collisions",
        sum(c["total"] for c in counts.values()),
        "missing or outside crop",
        skipped,
    )
    rows = []
    for (x, y), c in sorted(counts.items()):
        geom = sh.transform(sh.box(x, y, x + 100, y + 100), restore, interleaved=False)
        rows.append(
            feature(
                sh.set_precision(geom, 1e-7),
                total=c["total"],
                pedestrian=c["pedestrian"],
                bike=c["bike"],
                major=c["major"],
            )
        )
    save(
        "collisions",
        rows,
        "МВР · 2024–2025 · aggregated records via https://opendata.yurukov.net/mvr/data/",
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    for key in ("osm", "interior", "sofiaplan"):
        cli.add_argument(key, type=Path)
    cli.add_argument("--migration", type=Path)
    args = cli.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    historic(args.sofiaplan)
    collisions(args.interior)
    areas = extract(args.osm)
    if args.migration:
        site_table(areas, args.migration)
