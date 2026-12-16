"""Prepare a small, public-field-only Bulgarian building dataset for MapLibre."""
import argparse
import csv
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile


def read_buildings(args):
    if args.input.suffix.lower() == '.shp':
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / 'footprints.geojson'
            command = ['ogr2ogr', '-f', 'GeoJSON', '-t_srs', 'EPSG:4326',
                       '-lco', 'RFC7946=YES', '-dim', 'XY']
            if args.source_crs:
                command.extend(['-s_srs', args.source_crs])
            if args.encoding:
                command.extend(['-oo', 'ENCODING=' + args.encoding])
            subprocess.run([*command, str(target), str(args.input.resolve())], check=True)
            return json.loads(target.read_text(encoding='utf-8-sig'))
    if args.source_crs or args.encoding:
        raise ValueError('--source-crs and --encoding apply only to shapefiles')
    return json.loads(args.input.read_text(encoding='utf-8-sig'))


def validate_geometry(geometry):
    if not isinstance(geometry, dict) or geometry.get('type') not in ('Polygon', 'MultiPolygon'):
        raise ValueError('expected Polygon or MultiPolygon')
    polygons = geometry.get('coordinates')
    if geometry['type'] == 'Polygon':
        polygons = [polygons]
    if not isinstance(polygons, list) or not polygons:
        raise ValueError('missing polygons')
    for polygon in polygons:
        if not isinstance(polygon, list) or not polygon:
            raise ValueError('missing rings')
        for ring in polygon:
            if not isinstance(ring, list) or len(ring) < 4 or ring[0] != ring[-1]:
                raise ValueError('expected closed linear rings')
            for xy in ring:
                if not (isinstance(xy, list) and len(xy) == 2
                        and all(type(n) in (float, int) for n in xy)
                        and 22 <= xy[0] <= 29 and 41 <= xy[1] <= 45):
                    raise ValueError('expected Bulgarian longitude, latitude in WGS84')
            if len(set(map(tuple, ring))) < 3:
                raise ValueError('ring has fewer than three distinct vertices')


def field(row, key):
    value = row.get(key)
    if value is None:
        return ''
    if type(value) not in (str, int):
        raise ValueError(f'expected text in {key}')
    return str(value).strip()


def add_units(args, buildings):
    kinds = {args.apartment_value: 'apartment', args.retail_value: 'retail'}
    if len(kinds) != 2 or '' in kinds:
        raise ValueError('supply two distinct, nonempty unit use values')
    seen = set()
    with args.units.open(encoding='utf-8-sig', newline='') as stream:
        rows = csv.DictReader(stream, delimiter=args.delimiter, strict=True)
        headers = rows.fieldnames or []
        if len(set(headers)) != len(headers) or not {args.unit_id, args.kind} <= set(headers):
            raise ValueError('missing unit ID or kind column, or duplicate headers')
        for row in rows:
            uid = field(row, args.unit_id)
            parent = uid.rpartition('.')[0]
            if None in row or not re.fullmatch(r'[0-9]+(?:\.[0-9]+){4}', uid):
                raise ValueError(f'invalid unit row at line {rows.line_num}')
            if uid in seen or parent not in buildings:
                raise ValueError(f'duplicate unit or missing building for {uid}')
            seen.add(uid)
            kind = kinds.get(field(row, args.kind))
            if not kind:
                raise ValueError(f'unmapped use for {uid}, filter the input or map the values')
            unit = {'id': uid, 'kind': kind}
            for key in ('entrance', 'floor', 'number'):
                value = field(row, getattr(args, key))
                if value:
                    unit[key] = value
            area = field(row, args.area)
            if area:
                size = float(area.replace(',', '.'))
                if not math.isfinite(size) or size <= 0:
                    raise ValueError(f'invalid area for {uid}')
                unit['area'] = size
            buildings[parent]['properties']['units'].append(unit)


def convert(args):
    data = read_buildings(args)
    if (not isinstance(data, dict) or data.get('type') != 'FeatureCollection'
            or not isinstance(data.get('features'), list) or not data['features']):
        raise ValueError('expected a nonempty FeatureCollection')
    buildings = {}
    for index, feature in enumerate(data['features'], 1):
        if not isinstance(feature, dict) or feature.get('type') != 'Feature' or not isinstance(feature.get('properties'), dict):
            raise ValueError(f'invalid feature {index}')
        props = feature['properties']
        bid = field(props, args.building_id)
        if not re.fullmatch(r'[0-9]+(?:\.[0-9]+){3}', bid) or bid in buildings:
            raise ValueError(f'invalid or duplicate building ID at feature {index}')
        geometry = feature.get('geometry')
        validate_geometry(geometry)
        public = {'building_id': bid, 'units': []}
        address = field(props, args.address)
        if address:
            public['address'] = address
        buildings[bid] = {
            'type': 'Feature',
            'geometry': {'type': geometry['type'], 'coordinates': geometry['coordinates']},
            'properties': public,
        }
    if args.units:
        add_units(args, buildings)
    return {'type': 'FeatureCollection', 'features': list(buildings.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--units', type=Path)
    parser.add_argument('--source-crs')
    parser.add_argument('--encoding')
    parser.add_argument('--delimiter', choices=[',', ';', '\t'], default=',')
    parser.add_argument('--apartment-value', default='apartment')
    parser.add_argument('--retail-value', default='retail')
    for key in ('building_id', 'address', 'kind', 'entrance', 'floor', 'number', 'area'):
        parser.add_argument('--' + key.replace('_', '-'), default=key, help=f'input column (default {key})')
    parser.add_argument('--unit-id', default='id')
    args = parser.parse_args()
    try:
        data = convert(args)
        with args.output.open('x', encoding='utf-8') as stream:
            json.dump(data, stream, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
        print(f"Wrote {len(data['features'])} buildings to {args.output}")
    except (OSError, ValueError, csv.Error, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
