"""Regenerate the portal pin validation snapshot from local SofiaPlan dataset 297.

Run `python3 local/export_pin_areas.py` from the frontend root with the local
database running. The 1 km tolerance accommodates approximate portal pins near
district borders. Buffer in UTM 34N, simplify by 12 m and retain holes. These
expanded outlines are only for rejecting outliers, never for rendering areas.
"""
import json
from pathlib import Path
import subprocess
import sys

SQL = """SELECT json_agg(json_build_array(properties->>'kvname',
    ST_AsGeoJSON(ST_Transform(ST_SimplifyPreserveTopology(
        ST_Buffer(ST_Transform(geom,32634),1000),12),4326),5)::json) ORDER BY id)
    FROM sofiaplan_neighborhoods WHERE geom IS NOT NULL AND NOT ST_IsEmpty(geom)"""

raw = (sys.stdin.read() if sys.argv[1:] == ['--stdin'] else subprocess.check_output(
    ['docker', 'exec', 'lonctus-local-database-1', 'psql', '-U', 'postgres',
     '-d', 'geopulse', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', SQL], text=True))
rows = []
for name, geometry in json.loads(raw):
    if not name or name == '---':
        continue
    if geometry['type'] != 'Polygon':
        raise ValueError(f'Unexpected shape for {name}')
    rows.append(json.dumps([name, geometry['coordinates']], ensure_ascii=False, separators=(',', ':')))
if not rows:
    raise ValueError('Missing SofiaPlan neighborhoods')
Path('src/api/pinAreas.json').write_text('[\n' + ',\n'.join(rows) + '\n]\n', encoding='utf-8')
