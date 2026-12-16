"""Read only the known April COPY layout. Never execute SQL or connect to a DB."""
import html
import json
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[2]
scraper = root / 'neofyis-geopulse/scraper'
dump = root / 'backups/geopulse_20260401_142648.sql'


def offers(filename):
    path = scraper / filename
    if not path.exists():
        raise SystemExit(f'Missing {path}. Check out neofyis-geopulse beside my-map.')
    with path.open(encoding='utf8') as stream:
        rows = [json.loads(line) for line in stream if line.strip()]
    # The current map popups use HTML strings. Restrict links and escape their text.
    prefix = 'https://address.bg/' if filename == 'listings.jsonl' else 'https://www.bulgarianproperties.com/'
    for row in rows:
        if not row['url'].startswith(prefix):
            raise ValueError(f'Unexpected offer URL in {filename}')
        for key, value in row.items():
            if isinstance(value, str):
                row[key] = html.escape(value)
    return rows


def located(row):
    return 42.5 < (row['lat'] or 0) < 42.9 and 23 < (row['lng'] or 0) < 23.7


address = offers('listings.jsonl')
bg = offers('bgproperties_listings.jsonl')
addresses = [r for r in address if located(r)]
retail = [dict(id=str(r['property_id']), title='BulgarianProperties · ' + r['title'],
               address=r['neighborhood'], listing_url=r['url'], is_exact=False,
               lat=r['lat'], lng=r['lng'], size_sqm=r['area_sqm'], price_eur=r['price_eur'])
          for r in bg if located(r)]

def copy_rows(stream):
    for line in stream:
        if line == b'\\.\n':
            return
        yield line
    raise ValueError('Incomplete SQL backup')


roads = []
places = []
if dump.exists():
    with dump.open('rb') as stream:
        for header in stream:
            if header.startswith(b'COPY public.osm_edges '):
                for line in copy_rows(stream):
                    fields = line.split(b'\t')
                    if fields[3] not in (b'primary', b'secondary', b'tertiary', b'residential', b'trunk'):
                        continue
                    # Little-endian EWKB LineString with SRID 4326.
                    geom = bytes.fromhex(fields[4].decode())
                    if geom.startswith(bytes.fromhex('0102000020e6100000')):
                        roads.append([[round(x, 5), round(y, 5)]
                                      for x, y in struct.iter_unpack('<dd', geom[13:])])
            if header.startswith(b'COPY public.places '):
                for line in copy_rows(stream):
                    f = line.decode().split('\t')
                    places.append(dict(place_id=f[0], name=f[1], lat=float(f[3]), lng=float(f[4]),
                                       rating=None if f[5] == r'\N' else float(f[5]), category=f[28]))
                break

print(json.dumps(dict(addresses=addresses, retail=retail, roads=roads, places=places,
                      omitted=len(address)+len(bg)-len(addresses)-len(retail)), allow_nan=False))
