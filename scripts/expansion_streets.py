"""Sample the local street tiles for searching. Run from my-map, see docs/expansion.md."""

import argparse
import hashlib
import json
from pathlib import Path

import mapbox_vector_tile as mvt
import osmium
from pyproj import Transformer
import shapely as sh

PBF_SHA = '9ade89a9058c0f50d3f73e682bc80fec5cc49bda99c7565bdcc5fc32a089e2bc'
TILE_SHA = 'f0f1b6d73cc865b7a3a78d07bdcef0be49995aaa39d11a6ec4a9a7b040044f79'
PUBLIC = Path('public/intelligence')
FACTORS = ['shops', 'food', 'services', 'attractions', 'transit', 'people']


def district_lookup(pbf):
    # Use the same OSM release as the street sections. The pin validation
    # polygons are buffered and cannot identify the district for a new site.
    names, shapes = [], []
    factory = osmium.geom.WKBFactory()
    categories = osmium.filter.TagFilter(*[
        ('place', kind) for kind in ('suburb', 'neighbourhood', 'quarter')
    ])
    for a in osmium.FileProcessor(pbf).with_areas().with_filter(
        osmium.filter.EntityFilter(osmium.osm.AREA)
    ).with_filter(categories):
        if not a.tags.get('name') or not a.num_rings()[0]:
            continue
        shape = sh.from_wkb(factory.create_multipolygon(a))
        if not shape.is_empty and shape.is_valid:
            names.append(a.tags['name'])
            shapes.append(shape)
    index = sh.STRtree(shapes)

    def label(lng, lat):
        hits = index.query(sh.Point(lng, lat), predicate='within')
        return names[hits[0]] if len(hits) == 1 else ''

    return label


def sections(directory):
    # Tiles have 120 m buffers and contain whole features. Choose one copy.
    seen = set()
    limit = 20037508.342789244
    width = 2 * limit / 4096
    project = Transformer.from_crs(3857, 32634, always_xy=True).transform
    paths = sorted(directory.glob('*.pbf'))
    if len(paths) != 36 or hashlib.sha256(b''.join(p.read_bytes() for p in paths)).hexdigest() != TILE_SHA:
        raise ValueError('Expected the 31 Dec 2026 street tiles with local and city ratings')
    for f in paths:
        x, y = map(int, f.stem.split('-'))
        layer = mvt.decode(f.read_bytes())['streets']
        unit = width / layer['extent']
        for feature in layer['features']:
            fid = feature['id']
            if fid in seen:
                continue
            seen.add(fid)
            p = feature['properties']
            if not p.get('name') or not sum(p[key] for key in FACTORS[:4]):
                continue
            # mvt.decode's default coordinates start in the lower left.
            line = sh.LineString(feature['geometry']['coordinates'])
            point = line.interpolate(0.5, normalized=True)
            east, north = project(x * width - limit + point.x * unit,
                                  limit - (y + 1) * width + point.y * unit)
            yield east, north, fid, p
    if len(seen) != 63550:
        raise ValueError(f'Unexpected tile collection ({len(seen)} sections)')


def build(directory, pbf):
    if hashlib.sha256(pbf.read_bytes()).hexdigest() != PBF_SHA:
        raise ValueError('Expected the 26 Dec 2026 Sofia extract')
    label = district_lookup(pbf)
    inverse = Transformer.from_crs(32634, 4326, always_xy=True).transform
    samples = {}
    # Use one section per 150 m square. Prefer proximity to the centre, never
    # the busiest section, to retain less busy streets for comparable searches.
    for x, y, fid, props in sections(directory):
        cell = int(x // 150), int(y // 150)
        offset = (x % 150 - 75) ** 2 + (y % 150 - 75) ** 2
        if cell in samples and samples[cell][:2] <= (offset, fid):
            continue
        lng, lat = inverse(x, y)
        if 23.15 <= lng <= 23.6 and 42.55 <= lat <= 42.85:
            samples[cell] = (offset, fid, lng, lat, props)
    names, rows = {}, []
    for _, fid, lng, lat, p in sorted(samples.values(), key=lambda s: s[1]):
        name = names.setdefault(p['name'], len(names))
        district = names.setdefault(label(lng, lat), len(names))
        rows.append([fid, name, district, round(lng * 1e6), round(lat * 1e6),
                     *[p[key] for key in FACTORS], p['near'], p['indoor']])
    return {'version': 1, 'source': '© OpenStreetMap contributors, ODbL 1.0, 2026-12-26. '
            'Residents © EU 2026, census 2021 & WorldPop Global2 R2025A, CC BY 4.0. '
            'See docs/expansion.md and /intelligence/grids.json.',
            'names': list(names), 'rows': rows}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('--tiles', type=Path, default=PUBLIC / 'footfall')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    result = build(args.tiles, args.pbf)
    output = PUBLIC / 'expansion.json'
    data = json.dumps(result, ensure_ascii=False, separators=(',', ':')).encode() + b'\n'
    if args.check:
        if data != output.read_bytes():
            raise SystemExit('Expansion index differs')
    else:
        output.write_bytes(data)
    print(f'{len(result["rows"])} sections, {len(data)} bytes')
