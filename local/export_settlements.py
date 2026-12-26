"""Export NSI settlement references, never individual property coordinates.

Download and unpack SU_BG_NSI_NM_2025_1.7z from
https://www.nsi.bg/nrnm/spatial-data-files, then run
python3 local/export_settlements.py /path/to/SU_BG_NSI_NM_2025_1.gpkg
"""
import json
from pathlib import Path
import sqlite3
import sys

# The register has duplicate short names for villages and railway settlements.
stations = {"14461": "Бов", "14475": "Лакатник", "18490": "Елин Пелин"}
db = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True)
rows = []
for code, bg, en, kind, lng, lat in db.execute("""
        SELECT Identifier, Name, NameLatin, Type, xcoord, ycoord FROM Naseleni_mesta
        WHERE DistrCode='SFO' OR (DistrCode='SOF' AND Name NOT IN ('София','Клисура'))
        ORDER BY Identifier"""):
    if code in stations:
        bg, en = "Гара " + stations[code], "Gara " + en.split(" (")[0]
    if not (22.4 < lng < 24.5 and 42 < lat < 43.3):
        raise ValueError(f"Outside regional coverage: {code}")
    rows.append([bg, en, kind, round(lng, 5), round(lat, 5)])
if len(rows) != 320:
    raise ValueError("Check changes to the NSI register before replacing settlement data")
output = Path(__file__).resolve().parents[1] / "src/api/sofiaSettlements.json"
output.write_text("[\n" + ",\n".join("  " + json.dumps(row, ensure_ascii=False) for row in rows) + "\n]\n")
