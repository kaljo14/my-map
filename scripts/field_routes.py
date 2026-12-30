"""Rebuild the OSM walking preview graph and named Sofia metro exits.
Usage: python scripts/field_routes.py /path/to/Sofia.osm.pbf
"""
from collections import defaultdict
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
import osmium

PBF_SHA = '9ade89a9058c0f50d3f73e682bc80fec5cc49bda99c7565bdcc5fc32a089e2bc'
OUT = Path(__file__).resolve().parents[1] / 'public/intelligence'
STREETS = {'residential', 'living_street', 'service', 'tertiary', 'secondary',
           'primary', 'unclassified', 'road'}
PATHS = {'pedestrian', 'footway', 'steps', 'path', 'cycleway'}
ALLOWED = {'designated', 'yes', 'permissive', 'official'}
CROSSING, STEPS, STREET, BARRIER = (1 << n for n in range(28, 32))


def permitted(tags):
    if 'foot:conditional' in tags or 'access:conditional' in tags:
        return False
    if 'foot' in tags:
        return tags['foot'] in ALLOWED
    return tags.get('access', 'yes') in ALLOWED


def eligible(tags):
    highway = tags.get('highway')
    if highway not in STREETS | PATHS or not permitted(tags):
        return False
    if any(tags.get(k) == 'yes' for k in ('motorroad', 'indoor', 'area')):
        return False
    if tags.get('construction') or tags.get('proposed') or tags.get('conveying', 'no') != 'no':
        return False
    if highway == 'service' and tags.get('service') in ('driveway', 'drive-through', 'parking_aisle'):
        return False
    if highway in STREETS and (tags.get('sidewalk') in ('no', 'none', 'separate') or
                               tags.get('sidewalk:both') in ('no', 'none', 'separate')):
        return False
    if highway in {'primary', 'secondary', 'cycleway'} and 'foot' not in tags:
        return any(tags.get(key) in ('yes', 'both', 'left', 'right')
                   for key in ('sidewalk', 'sidewalk:both', 'sidewalk:left', 'sidewalk:right'))
    return True


def build(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != PBF_SHA:
        raise ValueError('Check the extract date and coverage before updating the graph')
    mapping, adjacency, markers = {}, defaultdict(set), {}
    nodes, exits, banned = [], [], set()

    def add(lng, lat):
        # Quantize to ~1 m. Never merge nearby vertices or connect a bridge
        # and a road just because two lines cross on the display.
        x, y = round((lng - 23) * 100000), round((lat - 42.5) * 100000)
        assert 0 <= x < 65536 and 0 <= y < 65536
        nodes.append(y << 16 | x)
        return len(nodes)-1

    def inside(lng, lat):
        return 23.129 <= lng <= 23.525 and 42.557 <= lat <= 42.825

    for item in osmium.FileProcessor(str(path)).with_locations():
        t = item.tags
        if item.is_node():
            if not permitted(t) or t.get('barrier') in ('wall', 'retaining_wall', 'fence', 'hedge', 'block'):
                banned.add(item.id)
                continue
            if t.get('highway') == 'crossing' or t.get('railway') in ('crossing','level_crossing'):
                markers[item.id] = CROSSING
            if t.get('barrier'):
                markers[item.id] = markers.get(item.id, 0) | BARRIER
            if t.get('railway') == 'subway_entrance' and inside(item.location.lon, item.location.lat):
                exits.append(dict(id=item.id, name=t.get('name', ''), en=t.get('name:en', ''),
                                  ref=t.get('ref', ''), lng=item.location.lon, lat=item.location.lat))
            continue
        if not item.is_way() or not eligible(t):
            continue
        flags = STEPS if t['highway'] == 'steps' else STREET if t['highway'] in STREETS else 0
        direction = t.get('oneway:foot', t.get('foot:oneway', 'no'))
        if direction not in ('yes', '1', '-1', 'no', '0'):
            continue
        previous = None
        for n in item.nodes:
            if (n.ref in banned or not n.location.valid() or
                    not inside(n.lon, n.lat)):
                previous = None
                continue
            if n.ref not in mapping:
                mapping[n.ref] = add(n.lon, n.lat)
            b = mapping[n.ref]
            if previous is not None:
                a, lng, lat, origin = previous
                # Additional snap points on long segments belong to this way only.
                steps = max(1, math.ceil(math.hypot((lng-n.lon)*81900, (lat-n.lat)*111200)/22))
                for i in range(1, steps+1):
                    end = b if i == steps else add(lng+(n.lon-lng)*i/steps, lat+(n.lat-lat)*i/steps)
                    if direction != '-1':
                        adjacency[a].add(end | flags | (markers.get(n.ref, 0) if i == steps else 0))
                    if direction not in ('yes','1'):
                        adjacency[end].add(a | flags | (markers.get(origin, 0) if i == 1 else 0))
                    a = end
            previous = b, n.lon, n.lat, n.ref

    offsets, edges = [0], []
    for i in range(len(nodes)):
        edges.extend(sorted(adjacency.get(i, [])))
        offsets.append(len(edges))

    def packed(values):
        return struct.pack('<%dI' % len(values), *values)

    raw = b'LFR1' + packed([len(nodes)]) + packed(nodes) + packed(offsets) + packed(edges)
    (OUT / 'field-routes.bin').write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    (OUT / 'field-exits.json').write_text(json.dumps(exits, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'{len(nodes)} vertices, {len(edges)} directed links, {len(exits)} metro entrances')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
