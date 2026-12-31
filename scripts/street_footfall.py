"""Build the dated Sofia pedestrian activity index. See docs/street-footfall.md."""

import argparse
import json
from collections import Counter, defaultdict
from heapq import heappop, heappush
from math import exp, hypot
from pathlib import Path

import mapbox_vector_tile as mvt
import numpy as np
import osmium
import shapely as sh
from destination_layers import OUT, verify
from footfall_places import load_places
from pyproj import Transformer
from scipy.spatial import cKDTree
from scipy.stats import rankdata

PBF_SHA = "9ade89a9058c0f50d3f73e682bc80fec5cc49bda99c7565bdcc5fc32a089e2bc"
PROJECT = Transformer.from_crs(4326, 32634, always_xy=True)
# Display streets, not all the individual pavement and crossing links used for routing.
STREETS = {
    "primary",
    "secondary",
    "tertiary",
    "unclassified",
    "residential",
    "living_street",
    "pedestrian",
    "road",
}
LINKS = {"service", "footway", "path", "steps", "cycleway"}
FOOT_OK = {"yes", "designated", "permissive", "official"}
BLOCKED = {
    "private",
    "no",
    "customers",
    "permit",
    "agricultural",
    "forestry",
    "delivery",
}
KINDS = ["shops", "food", "services", "attractions", "transit"]


def restricted(tags):
    foot = tags.get("foot")
    return foot in BLOCKED or (foot not in FOOT_OK and tags.get("access") in BLOCKED)


def eligible(tags):
    kind = tags.get("highway")
    if kind not in STREETS and kind not in LINKS:
        return False
    if restricted(tags) or tags.get("area") == "yes" or tags.get("motorroad") == "yes":
        return False
    if tags.get("indoor") == "yes" or tags.get("construction") or tags.get("proposed"):
        return False
    if kind == "service" and tags.get("service") in {
        "parking_aisle",
        "driveway",
        "drive-through",
    }:
        return False
    if tags.get("foot") not in FOOT_OK:
        if kind == "cycleway" or tags.get("sidewalk") in {"no", "none"}:
            return False
        speed = tags.get("maxspeed", "")
        if (
            speed.isdecimal()
            and int(speed) >= 70
            and not any(
                tags.get(k) in {"yes", "both", "left", "right", "separate"}
                for k in ("sidewalk", "sidewalk:left", "sidewalk:right")
            )
        ):
            return False
        if tags.get("sidewalk:left") == tags.get("sidewalk:right") == "no":
            return False
    return True


def network(path, street_types=None):
    # Shared IDs are the only junctions. A geometric intersection can be a bridge.
    banned, ways, uses = set(), [], Counter()
    xy = {}
    for item in osmium.FileProcessor(str(path)).with_locations():
        t = item.tags
        if item.is_node():
            if restricted(t) or t.get("barrier") in {"wall", "fence", "retaining_wall"}:
                banned.add(item.id)
            continue
        if not item.is_way() or not eligible(t):
            continue
        refs = []
        for n in item.nodes:
            if not n.location.valid() or n.ref in banned:
                refs.append(None)
                continue
            if n.ref not in xy:
                xy[n.ref] = PROJECT.transform(n.lon, n.lat)
            refs.append(n.ref)
            uses[n.ref] += 1
        kind = t["highway"]
        name = " ".join(t.get("name", "").split())
        show = kind in STREETS or (name and kind != "cycleway")
        # Prefer dedicated paths over vehicle streets when both are mapped.
        factor = {
            "steps": 1.5,
            "primary": 1.3,
            "secondary": 1.2,
            "tertiary": 1.1,
            "residential": 1.05,
            "service": 1.15,
        }.get(kind, 1)
        if t.get("sidewalk") == "separate":
            factor = 1.5
        ways.append((refs, name, show, factor, kind))

    nodes, edges, lines, shown = {}, [], [], {}
    for refs, name, show, factor, kind in ways:
        points = []
        start = None
        length = 0
        for i, nid in enumerate(refs):
            if nid is None:
                points = []
                continue
            point = xy[nid]
            if not points:
                start, length = nid, 0
            else:
                x, y = points[-1]
                gap = hypot(point[0] - x, point[1] - y)
                # Synthetic nodes subdivide long uninterrupted sections, but never
                # connect unrelated ways, even where their coordinates coincide.
                while length + gap > 110:
                    offset = (90 - length) / gap
                    split = x + offset * (point[0] - x), y + offset * (point[1] - y)
                    end = -(len(edges) + 1)
                    if show:
                        shown[len(edges)] = name
                        if street_types is not None:
                            street_types.append(kind)
                    edges.append((start, end, 90 * factor))
                    lines.append(points + [split])
                    nodes[start], nodes[end] = points[0], split
                    start, points, length = end, [split], 0
                    x, y = split
                    gap = hypot(point[0] - x, point[1] - y)
                length += gap
            points.append(point)
            if len(points) > 1 and (
                uses[nid] > 1
                or length >= 85
                or i + 1 == len(refs)
                or refs[i + 1] is None
            ):
                if length > 0.6:
                    if show:
                        shown[len(edges)] = name
                        if street_types is not None:
                            street_types.append(kind)
                    edges.append((start, nid, length * factor))
                    lines.append(points)
                    nodes[start], nodes[nid] = points[0], point
                points, start, length = [point], nid, 0
    return (
        nodes,
        edges,
        sh.from_ragged_array(
            sh.GeometryType.LINESTRING,
            np.array([point for line in lines for point in line]),
            (np.cumsum([0] + list(map(len, lines))),),
        ),
        shown,
    )


def residents():
    meta = json.loads((OUT / "grids.json").read_text())
    path = OUT / "population.bin"
    verify(path, meta["layers"]["population"]["sha256"])
    grid = np.fromfile(path, dtype="<u2").reshape((meta["height"], meta["width"]))
    y, x = np.where((grid != meta["nodata"]) & (grid > 0))
    transform = Transformer.from_crs(meta["crs"], 32634, always_xy=True)
    return np.column_stack(
        transform.transform(
            meta["west"] + (x + 0.5) * meta["cellSize"],
            meta["north"] - (y + 0.5) * meta["cellSize"],
        )
    ), grid[y, x].astype(float)


def snap(nodes, places, anchors, homes, pop):
    vertex = cKDTree(list(nodes.values()))
    ids = list(nodes)

    def nearest(points, maximum):
        distance, indices = vertex.query(points)
        for i, (d, idx) in enumerate(zip(distance, indices)):
            if d <= maximum:
                yield i, ids[idx]

    origins, stops, targets = defaultdict(float), defaultdict(float), defaultdict(float)
    for i, node in nearest(homes, 110):
        origins[node] += pop[i]
    for i, node in nearest(anchors, 80):
        _, _, kind, weight = places[i]
        (stops if kind == "transit" else targets)[node] += weight
    return origins, stops, targets


def assign_routes(edges, origins, stops, targets):
    """Gravity-weighted trip potential on shortest paths, with no person/hour scale."""
    adjacency = defaultdict(list)
    for i, (a, b, cost) in enumerate(edges):
        adjacency[a].append((b, cost, i))
        adjacency[b].append((a, cost, i))
    flow = np.zeros(len(edges))
    for root in sorted(origins.keys() | stops.keys()):
        queue = [(0.0, root)]
        distance, parent, order = {root: 0.0}, {}, []
        shops, transit = {}, {}
        while queue:
            cost, a = heappop(queue)
            if cost > distance[a]:
                continue
            order.append(a)
            if a in targets or a in stops:
                decay = exp(-cost / 350)
                if a in targets:
                    shops[a] = targets[a] * decay
                if a in stops:
                    transit[a] = stops[a] * decay
            for b, step, idx in adjacency[a]:
                alt = cost + step
                if alt <= 950 and alt < distance.get(b, 951):
                    distance[b] = alt
                    parent[b] = (a, idx)
                    heappush(queue, (alt, b))
        # A soft denominator leaves demand unassigned in sparse surroundings.
        attraction = sum(shops.values())
        resident = origins.get(root, 0) / (10 + attraction + sum(transit.values()))
        station = 60 * stops.get(root, 0) / (10 + attraction)
        demand = defaultdict(float)
        for a, w in shops.items():
            demand[a] += (resident + station) * w
        for a, w in transit.items():
            demand[a] += resident * w
        for a in reversed(order[1:]):
            if a in demand:
                previous, idx = parent[a]
                flow[idx] += demand[a]
                demand[previous] += demand[a]
    return flow


def nearby(points, targets, weights, radius):
    matrix = cKDTree(points).sparse_distance_matrix(
        cKDTree(targets), radius, output_type="coo_matrix"
    )
    matrix.data = 1 - matrix.data / radius
    return matrix @ weights, np.bincount(matrix.row, minlength=len(points))


def street_flow(lines, selected, flow):
    """Include activity on parallel sidewalks when represented separately in OSM."""
    starts = sh.get_coordinates(sh.get_point(lines, 0))
    direction = sh.get_coordinates(sh.get_point(lines, -1)) - starts
    direction /= np.maximum(0.01, np.linalg.norm(direction, axis=1)[:, None])
    result = flow[selected].copy()
    paths = np.setdiff1d(np.flatnonzero(flow), selected)
    path_mid = sh.line_interpolate_point(lines[paths], 0.5, normalized=True)
    a, b = sh.STRtree(lines[selected]).query(path_mid, predicate="dwithin", distance=18)
    parallel = (
        np.abs(np.sum(direction[paths[a]] * direction[selected[b]], axis=1)) > 0.90
    )
    a, b = a[parallel], b[parallel]
    distance = sh.distance(path_mid[a], lines[selected[b]])
    order = np.argsort(distance, kind="stable")
    _, first = np.unique(a[order], return_index=True)
    best = order[first]
    # At most the strongest adjacent path contribution per section. Many short
    # links along one pavement should not multiply the influence of a trip.
    pavement = np.zeros_like(result)
    np.maximum.at(pavement, b[best], flow[paths[a[best]]])
    return result + pavement


def percentiles(values):
    """Zero means no local signal. Equal nonzero inputs always get equal ranks."""
    valid = values > 0
    ranks = np.zeros_like(values, dtype=float)
    if np.any(valid):
        ranks[valid] = rankdata(values[valid]) / valid.sum() * 100
    return ranks


def signals(midpoints, places, anchors, homes, pop, radius):
    counts = {}
    poi = np.zeros(len(midpoints))
    for group in KINDS:
        mask = [i for i, p in enumerate(places) if p[2] == group]
        weights = np.array([places[i][3] for i in mask])
        strength, counts[group] = nearby(midpoints, anchors[mask], weights, radius)
        if group == "transit":
            transit = strength
        else:
            poi += strength
    population, _ = nearby(midpoints, homes, pop, radius)
    return (percentiles(poi), percentiles(population), percentiles(transit)), counts


def local_activity(routes, context, route_weight=0.40, place_weight=0.35):
    places, population, stops = context
    return (
        route_weight * routes + place_weight * places + 0.15 * population + 0.10 * stops
    )


def relative_to_peak(values):
    """Keep the gaps between very busy streets instead of rounding the top 1% up."""
    peak = np.max(values, initial=0)
    return 100 * values / peak if peak > 0 else np.zeros_like(values, dtype=float)


def area_density(midpoints, destinations):
    """Scale distance-weighted destination counts to 0–100 without ranking them."""
    # A full 1 km distance matrix is large. Sum in blocks using the same
    # linear decay as the local signals, with one vote per destination.
    weights = np.ones(len(destinations))
    mass = np.zeros(len(midpoints))
    for start in range(0, len(midpoints), 2048):
        block = slice(start, start + 2048)
        mass[block], _ = nearby(midpoints[block], destinations, weights, 1000)
    return relative_to_peak(mass)


def street_averages(midpoints, lengths, names, pedestrian, values):
    """Return the sustained signal and the mean along the available street."""
    groups = defaultdict(list)
    for i, name in enumerate(names):
        if name:
            groups[name, pedestrian[i]].append(i)

    radius = 400
    sustained = np.zeros(len(midpoints))
    mean = np.zeros(len(midpoints))
    # Length weighting keeps several short OSM pieces from outweighing one
    # long block. A triangular kernel along a straight street spans 400
    # effective metres. Short stubs get only their share of that exposure.
    weights = np.column_stack((lengths * values, lengths))
    for group in groups.values():
        points = midpoints[group]
        totals, _ = nearby(points, points, weights[group], radius)
        sustained[group] = totals[:, 0] / np.maximum(radius, totals[:, 1])
        mean[group] = totals[:, 0] / totals[:, 1]
    return sustained, mean


def corridor_strength(midpoints, lengths, names, pedestrian, flow, density):
    """Sustained walking demand on a street in a destination-rich area."""
    result, _ = street_averages(midpoints, lengths, names, pedestrian, flow)
    # Give pedestrian streets twice the corridor weight of mixed traffic.
    return relative_to_peak(result * density * np.where(pedestrian, 1, 0.5))


def city_rating(activity, density, corridor):
    value = activity * (1 + 0.25 * density / 100) + 0.5 * corridor
    scaled = relative_to_peak(np.where(activity > 0, value, 0))
    # Reserve zero for sections without any local evidence.
    return np.where(activity > 0, np.maximum(1, np.rint(scaled)), 0)


def main_streets(midpoints, lengths, names, pedestrian, score, supported):
    """Mark sustained local maxima for display without changing either rating."""
    strength, mean = street_averages(midpoints, lengths, names, pedestrian, score)
    candidates = (strength > 0) & supported
    tree = cKDTree(midpoints)
    main = np.zeros(len(score), dtype=int)
    # Compare against every eligible neighbour, including those outside the
    # map viewport. Stable order provides a single label for a flat peak.
    for i in np.argsort(-strength, kind="stable"):
        if not candidates[i]:
            continue
        ids = np.asarray(tree.query_ball_point(midpoints[i], 500))
        if np.any(main[ids] == 2) or np.any(
            candidates[ids] & (strength[ids] > strength[i])
        ):
            continue
        # Follow a strong street to its ends. There can be less than 400 m
        # of street near an endpoint even when the last blocks are busy.
        stretch = ids[
            (names[ids] == names[i])
            & (pedestrian[ids] == pedestrian[i])
            & (score[ids] > 0)
            & (mean[ids] >= 0.85 * mean[i])
        ]
        if lengths[stretch].sum() >= 200:
            main[stretch] = 1
            main[i] = 2  # One name label per highlighted stretch.
    return main


def projected(places):
    if not places:
        return np.empty((0, 2))
    return np.column_stack(
        PROJECT.transform(*zip(*[(lon, lat) for lon, lat, *_ in places]))
    )


def score_segments(lines, shown, flow, places, anchors, homes, pop, excluded, pedestrian):
    indices = np.array(list(shown))
    midpoints = sh.get_coordinates(
        sh.line_interpolate_point(lines[indices], 0.5, normalized=True)
    )

    def context(radius):
        return signals(midpoints, places, anchors, homes, pop, radius)

    local, counts = context(200)
    # Display the unweighted total of the cell centres in the same circle.
    cells = cKDTree(midpoints).sparse_distance_matrix(
        cKDTree(homes), 200, output_type="coo_matrix"
    )
    cells.data[:] = 1
    counts["people"] = cells @ pop
    counts["indoor"] = cKDTree(projected(excluded)).query_ball_point(
        midpoints, 200, return_length=True
    )
    raw = street_flow(lines, indices, flow)
    total = sum(counts[k] for k in KINDS if k != "transit")
    # A dense area can have few destinations near the chosen street section.
    destinations = anchors[[p[2] != "transit" for p in places]]
    counts["near"] = cKDTree(destinations).query_ball_point(
        midpoints, 50, return_length=True
    )
    routes = percentiles(raw)
    counts.update(routes=routes, places=local[0], residents=local[1], stops=local[2])
    activity = local_activity(routes, local)
    counts["local"] = np.ceil(percentiles(activity))
    density = area_density(midpoints, destinations)
    counts["density"] = density
    lengths = sh.length(lines[indices])
    names = np.array(list(shown.values()))
    corridor = corridor_strength(midpoints, lengths, names, pedestrian, raw, density)
    counts["corridor"] = corridor
    score = city_rating(activity, density, corridor)
    # Stress-test the ordering, never interpret this envelope as a confidence interval.
    variants = np.stack(
        [
            score,
            city_rating(local_activity(routes, local, 0.60, 0.15), density, corridor),
            city_rating(local_activity(routes, local, 0.20, 0.55), density, corridor),
            city_rating(local_activity(routes, context(100)[0]), density, corridor),
            city_rating(local_activity(routes, context(300)[0]), density, corridor),
        ]
    )
    counts["score"] = score
    counts["low"] = np.min(variants, axis=0)
    counts["high"] = np.max(variants, axis=0)
    counts["high"][score == 0] = 0
    # The dated PBF header rectangle bounds the network. A route within the
    # 950 m search radius may leave the extract near its edges.
    lon, lat = PROJECT.transform(*midpoints.T, direction="INVERSE")
    edge = (lon < 23.141) | (lon > 23.513) | (lat < 42.566) | (lat > 42.816)
    # One main reason for caution in the UI. Counts remain independently visible.
    counts["risk"] = np.select(
        [
            edge,
            (counts["indoor"] >= 10) & (counts["indoor"] >= total),
            raw == 0,
            total == 0,
            lengths < 10,
            counts["high"] - counts["low"] >= 20,
        ],
        [1, 2, 3, 4, 5, 6],
        default=0,
    )
    # Avoid promoting an isolated road solely because its surroundings are quiet.
    supported = (counts["local"] >= 50) & (total >= 3) & (counts["risk"] == 0)
    counts["main"] = main_streets(midpoints, lengths, names, pedestrian, score, supported)
    return {k: np.rint(v).astype(int) for k, v in counts.items()}


def tiles(directory, lines, shown, data):
    # One level of buffered Web Mercator vector tiles. Higher zooms reuse these.
    n, extent = 2**12, 16384
    limit = 20037508.342789244
    size = 2 * limit / n
    project = Transformer.from_crs(32634, 3857, always_xy=True).transform
    geometry = sh.transform(
        sh.simplify(lines[list(shown)], 0.45), project, interleaved=False
    )
    xmin, ymin, xmax, ymax = sh.total_bounds(geometry)
    index = sh.STRtree(geometry)
    names = list(shown.values())
    directory.mkdir(exist_ok=True, parents=True)
    print(
        "WGS84 bounds",
        Transformer.from_crs(3857, 4326, always_xy=True).transform_bounds(
            xmin, ymin, xmax, ymax
        ),
    )
    for x in range(int((xmin + limit) / size), int((xmax + limit) / size) + 1):
        for y in range(int((limit - ymax) / size), int((limit - ymin) / size) + 1):
            left, top = x * size - limit, limit - y * size
            bounds = (left, top - size, left + size, top)
            # Never split an observation at tile boundaries. Segments are < 111 m.
            buffer = sh.box(left - 120, top - size - 120, left + size + 120, top + 120)
            features = []
            for i in sorted(index.query(buffer)):
                props = {k: int(v[i]) for k, v in data.items()}
                if names[i]:
                    props["name"] = names[i]
                features.append(
                    {"geometry": geometry[i], "id": int(i + 1), "properties": props}
                )
            payload = mvt.encode(
                {"name": "streets", "features": features},
                default_options={"quantize_bounds": bounds, "extents": extent},
            )
            (directory / f"{x}-{y}.pbf").write_bytes(payload)


def build(path, directory):
    verify(path, PBF_SHA)
    street_types = []
    nodes, edges, lines, shown = network(path, street_types)
    print(
        len(nodes),
        "junctions and endpoints,",
        len(lines),
        "links,",
        len(shown),
        "street sections",
    )
    homes, pop = residents()
    excluded = []
    places = load_places(path, excluded_mall_tenants=excluded)
    print(len(excluded), "destinations inside malls excluded")
    print("Anchors", Counter(p[2] for p in places))
    anchors = projected(places)
    origins, stops, targets = snap(nodes, places, anchors, homes, pop)
    print(
        "Assigned",
        len(origins),
        "home vertices,",
        len(stops),
        "transit vertices,",
        len(targets),
        "destination vertices",
    )
    flow = assign_routes(edges, origins, stops, targets)
    pedestrian = np.array(street_types) == "pedestrian"
    data = score_segments(
        lines, shown, flow, places, anchors, homes, pop, excluded, pedestrian
    )
    # Describe the mapped street type without assuming a pavement exists or
    # that a frontage on either side gets the same traffic.
    data["road"] = np.array(
        [
            1 if k == "pedestrian" else 2 if k in {"primary", "secondary"} else 0
            for k in street_types
        ]
    )
    print("Caution flags", Counter(data["risk"].tolist()))
    print(
        "Mapped",
        len(shown),
        "sections,",
        int(sum(data["score"] == 0)),
        "insufficient,",
        len(set(shown.values()) - {""}),
        "different names",
    )
    tiles(directory, lines, shown, data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("--output", type=Path, default=OUT / "footfall")
    args = parser.parse_args()
    build(args.pbf, args.output)
