"""Generate dated Overture extracts with minimal, inspectable provenance.
Uses the GeoParquet range reader in scripts/overture_places.py. Rebuild under a new
edition after release rotation. See public/intelligence/credits.txt for licences.
"""

import json
from collections import Counter, defaultdict
from pathlib import Path

import shapely
from overture_places import RELEASE, stream


def candidates():
    for r in stream():
        point = shapely.from_wkb(r["geometry"])
        tax = r["taxonomy"] or {}
        yield [
            round(point.x, 6),
            round(point.y, 6),
            r["id"],
            (r["names"] or {}).get("primary"),
            r.get("basic_category"),
            tax.get("primary"),
            tax.get("hierarchy"),
            r["operating_status"],
            sorted({s["dataset"] for s in r["sources"]}),
            sorted({s["license"] for s in r["sources"]}),
        ]


def save(source):
    out = Path(__file__).resolve().parents[1] / "public/intelligence"
    groups = defaultdict(list)
    counts = Counter()
    for x, y, uid, name, basic, tag, path, status, providers, licenses in source:
        counts[status] += 1
        if status not in (None, "open") or not name or not path:
            continue
        if not set(licenses) <= {"CDLA-Permissive-2.0", "Apache-2.0", "CC0-1.0"}:
            raise ValueError(licenses)
        if basic in ("food_and_beverage_store", "convenience_store"):
            group = "groceries"
        elif basic in ("coffee_shop", "cafe", "bar"):
            group = "cafes"
        elif basic in ("fitness_studio", "gym", "sport_or_fitness_facility"):
            group = "fitness"
        elif basic in (
            "automotive_service",
            "gas_station",
            "vehicle_parts_store",
            "auto_dealer",
        ):
            group = "cars"
        elif basic in (
            "pharmacy_and_drug_store",
            "personal_care_and_beauty_store",
            "personal_or_beauty_service",
        ):
            group = "personal"
        elif path[0] == "food_and_drink":
            group = "food"
        elif path[0] == "shopping":
            group = "shopping"
        else:
            continue
        groups[group].append(
            [
                x,
                y,
                uid,
                name,
                tag or basic,
                status,
                ", ".join(providers),
                ", ".join(licenses),
            ]
        )
    if sum(counts.values()) != 55428 or len(groups) != 7:
        raise ValueError("Check Overture source, bbox and taxonomy")
    for key, rows in groups.items():
        print(key, len(rows))
        (out / ("candidates-" + key + ".json")).write_text(
            json.dumps(
                {"release": RELEASE, "records": rows},
                ensure_ascii=False,
                separators=(",", ":"),
            )
            + "\n"
        )


if __name__ == "__main__":
    save(candidates())
