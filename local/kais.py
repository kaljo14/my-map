"""Convert KAIS BGS2005 building and independent object ZIPs to staging CSV."""
import csv
import json
import re
import sys
import zipfile

import shapefile
from pyproj import CRS, Transformer

BUILDING = ['cadnum', 'immaddr', 'flrcount', 'functype']
UNIT = ['cadnum', 'immaddr', 'appcode', 'apptype', 'entrance', 'flrnum', 'addrflr', 'appnum', 'apparea']


def convert(path, writer):
    with zipfile.ZipFile(path) as archive:
        prj, = [name for name in archive.namelist() if name.endswith('.prj')]
        crs = CRS.from_wkt(archive.read(prj).decode())
        check = Transformer.from_crs(crs, 7801, always_xy=True)
        if not crs.is_projected or any(
            abs(a-b) > 0.01 for point in [(320000,4730000), (600000,4800000)]
            for a,b in zip(point, check.transform(*point, errcheck=True))
        ):
            raise ValueError(f'Unexpected projection in {path}')
    # DBF text columns can end in a truncated UTF-8 character.
    with shapefile.Reader(path, encodingErrors='ignore') as data:
        unit = 'apparea' in [field[0] for field in data.fields]
        for row in data.iterShapeRecords(fields=UNIT if unit else BUILDING):
            r = row.record
            if not re.fullmatch(r'[0-9]+(?:\.[0-9]+){%d}' % (4 if unit else 3), r.cadnum):
                raise ValueError(r.cadnum)
            fields = ([r.appcode, r.apptype, r.entrance, r.flrnum or r.addrflr, r.appnum,
                       r.apparea if r.apparea and r.apparea > 0 else None, None] if unit else
                      [None, r.functype, None, None, None, None, r.flrcount])
            writer.writerow([r.cadnum, r.immaddr, *fields, json.dumps(row.shape.__geo_interface__, separators=(',', ':'))])


if __name__ == '__main__':
    writer = csv.writer(sys.stdout)
    for path in sys.argv[1:]:
        convert(path, writer)
