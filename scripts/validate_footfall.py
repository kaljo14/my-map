"""Small-area ranking check. Reads only counter observations and rendered street tiles.

From my-map, use the same Python environment as scripts/street_footfall.py.
No files or tables need to be written. Omit --sql when piping previously
exported CSV on stdin. The JSON report contains no sensor identifiers.

python scripts/validate_footfall.py --sql | \
    docker exec -i lonctus-local-database-1 psql -Xq -v ON_ERROR_STOP=1 -U postgres -d geopulse | \
    python scripts/validate_footfall.py
"""

import argparse
import csv
import json
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime
from itertools import combinations
from pathlib import Path

import mapbox_vector_tile as mvt
import numpy as np
import shapely as sh
from pyproj import Transformer

# Stored timestamps are timestamptz. Some readings drift across nominal slot
# boundaries. Compare the same clock bins, not aligned ten-minute exposures.
SQL = """BEGIN READ ONLY;
COPY (
    SELECT r.device_id, s.lng, s.lat,
           r.recorded_at AT TIME ZONE 'Europe/Sofia' AS local_time,
           r.count_left + r.count_right AS observed
    FROM pedestrian_readings r JOIN pedestrian_sensors s USING (device_id)
    WHERE r.recorded_at >= TIMESTAMPTZ '2024-06-01 00:00 Europe/Sofia'
      AND r.recorded_at < TIMESTAMPTZ '2024-07-01 00:00 Europe/Sofia'
    ORDER BY r.device_id, r.recorded_at
) TO STDOUT WITH CSV HEADER;
ROLLBACK;"""
SLOTS = 30 * 12 * 6
WEEKDAYS = np.repeat([date(2024, 6, d).weekday() < 5 for d in range(1, 31)], 72)
TILES = Path(__file__).resolve().parents[1] / "public/intelligence/footfall"


def observations(source):
    """Keep actual reported zeroes and drop ambiguous device-slot collisions."""
    samples, coords, duplicates = {}, {}, set()
    for row in csv.DictReader(source):
        when = datetime.fromisoformat(row["local_time"])
        if (when.year, when.month) != (2024, 6) or not 8 <= when.hour < 20:
            continue
        key = row["device_id"]
        xy = (float(row["lng"]), float(row["lat"]))
        if coords.setdefault(key, xy) != xy:
            raise ValueError("A sensor changed position during the study")
        slot = (when.day - 1) * 72 + (when.hour - 8) * 6 + when.minute // 10
        value = int(row["observed"])
        if value < 0:
            raise ValueError("Negative counter observation")
        if key not in samples:
            samples[key] = np.full(SLOTS, np.nan)
        if np.isfinite(samples[key][slot]):
            duplicates.add((key, slot))
        samples[key][slot] = value
    if not samples:
        raise ValueError("No daytime observations in June 2024")
    for key, slot in duplicates:
        samples[key][slot] = np.nan
    return list(coords.values()), np.stack(list(samples.values())), len(duplicates)


@dataclass
class Site:
    segment: int
    distance: float
    scores: dict
    near_tie: bool = False
    risk: int | None = None
    low: int | None = None
    high: int | None = None
    road: int | None = None


def match(coords, directory):
    """Nearest displayed line in UTM, independent of its score or sensor count."""
    streets = {}
    # XYZ zoom 12 with buffered duplicate segment IDs. Keep one geometry per ID.
    width = 40075016.68557849 / 4096
    for tile in sorted(directory.glob("*.pbf")):
        x, y = map(int, tile.stem.split("-"))
        layer = mvt.decode(tile.read_bytes())["streets"]
        for feature in layer["features"]:
            segment = feature["id"]
            if segment in streets:
                continue
            u, v = np.array(feature["geometry"]["coordinates"]).T / layer["extent"]
            xy = np.column_stack((x - 2048 + u, 2048 - y - 1 + v)) * width
            streets[segment] = (sh.LineString(xy), feature["properties"])
    if not streets:
        raise ValueError("Street vector tiles missing")
    ids = list(streets)
    lines = sh.transform(
        [streets[i][0] for i in ids],
        Transformer.from_crs(3857, 32634, always_xy=True).transform,
        interleaved=False,
    )
    locations = sh.transform(
        sh.points(coords),
        Transformer.from_crs(4326, 32634, always_xy=True).transform,
        interleaved=False,
    )
    tree = sh.STRtree(lines)
    sites = []
    for point in locations:
        # Tie-break at intersections by ID, never by the observation.
        hits, distances = tree.query_nearest(point, return_distance=True)
        segment = min(ids[h] for h in hits)
        props = streets[segment][1]
        scores = {
            k: props[k] for k in ("score", "places", "routes", "residents", "stops")
        }
        if "local" in props:
            scores["local"] = props["local"]
        scores["poi_count"] = sum(
            props[k] for k in ("shops", "food", "services", "attractions")
        )
        if "near" in props:
            scores["poi_count_50m"] = props["near"]
        # One additional sensitivity run with nearby intersections removed.
        metres = float(distances.min())
        alternatives = tree.query(point, predicate="dwithin", distance=metres + 2)
        sites.append(
            Site(
                segment,
                metres,
                scores,
                len(alternatives) > 1,
                props.get("risk"),
                props.get("low"),
                props.get("high"),
                props.get("road"),
            )
        )
    return sites


def decisive(a, b):
    """Mirror compareStreets in streetFootfall.ts on scored, distinct sections."""
    higher, lower = sorted((a, b), key=lambda s: s.scores["score"], reverse=True)
    return (
        higher.risk == lower.risk == 0
        and higher.scores["score"] - lower.scores["score"] >= 20
        and higher.low is not None
        and lower.high is not None
        and higher.low > lower.high
        and higher.road in (0, 1)
        and lower.road in (0, 1)
        and higher.scores["poi_count"] > lower.scores["poi_count"]
    )


def pairs(sites, readings, selected):
    """One comparison per pair using only clock slots observed by both devices."""
    for i, j in combinations(selected, 2):
        a, b = sites[i], sites[j]
        if a.segment == b.segment:
            continue
        common = np.isfinite(readings[i]) & np.isfinite(readings[j])
        if not common.any():
            continue
        delta = (readings[i, common] - readings[j, common]).sum()
        if delta:
            yield (
                int(common.sum()),
                int(np.sign(delta)),
                {k: a.scores[k] - b.scores[k] for k in a.scores},
            )


def agreement(rows, key):
    """Use the same denominator for all methods, giving ties half credit."""
    wins = sum(d[key] * direction > 0 for _, direction, d in rows)
    ties = sum(d[key] == 0 for _, _, d in rows)
    return {
        "correct": wins,
        "predicted_ties": ties,
        "pairs": len(rows),
        "agreement": round((wins + ties / 2) / len(rows), 4) if rows else None,
    }


def drop_one(sites, readings, valid):
    """Descriptive sensitivity to one device, not a confidence interval."""
    results = []
    for omit in valid:
        rows = list(pairs(sites, readings, [i for i in valid if i != omit]))
        if rows:
            results.append(
                {k: agreement(rows, k)["agreement"] for k in sites[0].scores}
            )
    if not results:
        return None
    return {
        "runs": len(results),
        "agreement_min_max": {
            k: [min(r[k] for r in results), max(r[k] for r in results)]
            for k in results[0]
        },
        "score_beats_200m_count": sum(r["score"] > r["poi_count"] for r in results),
        "score_ties_200m_count": sum(r["score"] == r["poi_count"] for r in results),
    }


def evaluate(
    sites,
    readings,
    distance=20,
    closest=False,
    slots=None,
    clear_only=False,
    check_influence=False,
):
    valid = [
        i
        for i, s in enumerate(sites)
        if s.distance <= distance
        and not (clear_only and s.near_tie)
        and s.scores["score"] > 0
        and np.isfinite(readings[i]).mean() >= 0.6
    ]
    if closest:
        chosen = {}
        for i in sorted(valid, key=lambda j: sites[j].distance):
            chosen.setdefault(sites[i].segment, i)
        valid = list(chosen.values())
    if slots is not None:
        readings = readings[:, slots]
    rows = list(pairs(sites, readings, valid))
    unequal = [r for r in rows if r[2]["score"]]
    separated = [r for r in unequal if abs(r[2]["score"]) >= 20]
    # Report reuse directly. Many successful comparisons may all depend on
    # a single high-count or low-count sensor in this small geographic sample.
    strict, uses = [], Counter()
    for i, j in combinations(valid, 2):
        if decisive(sites[i], sites[j]):
            for row in pairs(sites, readings, (i, j)):
                strict.append(row)
                uses.update((i, j))
    return {
        **(
            {"drop_one_counter": drop_one(sites, readings, valid)}
            if check_influence
            else {}
        ),
        "counters": len(valid),
        "segments": len({sites[i].segment for i in valid}),
        "competing_line_within_2m_of_nearest": sum(sites[i].near_tie for i in valid),
        "shared_slots_min_median_max": np.percentile(
            [r[0] for r in rows], [0, 50, 100]
        ).tolist()
        if rows
        else [],
        "all_methods_same_pairs": {
            key: agreement(rows, key) for key in sites[0].scores
        },
        "model_different_scores": agreement(unequal, "score"),
        "model_gap_1_to_19": agreement(
            [r for r in unequal if abs(r[2]["score"]) < 20], "score"
        ),
        "model_gap_20_plus": agreement(separated, "score"),
        "raw_poi_same_gap_20_plus_pairs": agreement(separated, "poi_count"),
        "conservative": {
            "no_flag_counters": sum(sites[i].risk == 0 for i in valid),
            "abstentions": len(rows) - len(strict),
            "distinct_counters_in_decisions": len(uses),
            "max_decisions_using_one_counter": max(uses.values(), default=0),
            "model": agreement(strict, "score"),
            "raw_poi_same_pairs": agreement(strict, "poi_count"),
        }
        if any(s.road is not None for s in sites)
        else None,
    }


def report(source, directory):
    coords, readings, duplicates = observations(source)
    sites = match(coords, directory)
    return {
        "period": "June 2024, 08:00 to 20:00 Europe/Sofia, ten-minute clock bins",
        "scope": "Clustered local counters. Reused counters make pairs dependent. This does not measure citywide accuracy or hourly traffic.",
        "comparison": "Distinct segments, non-tied observed totals on each pair's shared bins. Model ties get half credit in the common comparison and are excluded from the gap breakdown.",
        "criteria": "Nearest segment within 20 m with nonzero score, at least 60% of 2160 daytime bins. Weekday and weekend checks keep the same cohort.",
        "conservative_rule": "App comparison. Require risk zero, neither street a major road, score gap at least 20, strictly separate sensitivity ranges and agreement with the 200 m place count. Null for older tiles.",
        "all_counters": len(coords),
        "ambiguous_counter_bins_dropped": duplicates,
        "primary": evaluate(sites, readings, check_influence=True),
        "within_10m": evaluate(sites, readings, distance=10),
        "closest_per_segment": evaluate(sites, readings, closest=True),
        "clear_nearest_by_2m": evaluate(sites, readings, clear_only=True),
        "weekdays": evaluate(sites, readings, slots=WEEKDAYS),
        "weekends": evaluate(sites, readings, slots=~WEEKDAYS),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--sql", action="store_true", help="Print a read-only CSV export query"
    )
    parser.add_argument("--tiles", type=Path, default=TILES)
    args = parser.parse_args()
    if args.sql:
        print(SQL)
    else:
        print(json.dumps(report(sys.stdin, args.tiles), indent=2, allow_nan=False))
