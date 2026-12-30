"""Count raw Overture Places records in the project's Sofia POI rectangle.
Use pyarrow, requests, shapely. Overture rotates hosted snapshots.
"""

import tempfile

import pyarrow.parquet as pq
import requests
import shapely

BOUNDS = 23.14, 42.54, 23.61, 42.86
RELEASE = "2026-12-16.0"
BASE = f"https://stac.overturemaps.org/{RELEASE}/places/place/"
session = requests.Session()


def intersects(box):
    a, b, c, d = BOUNDS
    return box[0] <= c and box[1] <= d and box[2] >= a and box[3] >= b


def get(url):
    resp = session.get(url, timeout=45)
    resp.raise_for_status()
    return resp.json()


def read_groups(asset):
    """Use column statistics and HTTP ranges to read only intersecting row groups."""
    size = asset["file:size"]
    with tempfile.TemporaryFile() as f:

        def fill(start, end):
            with session.get(
                asset["href"],
                headers={"Range": f"bytes={start}-{end - 1}"},
                stream=True,
                timeout=60,
            ) as r:
                if (
                    r.status_code != 206
                    or r.headers["Content-Range"] != f"bytes {start}-{end - 1}/{size}"
                ):
                    raise RuntimeError(f"Bad range response from {asset['href']}")
                f.seek(start)
                f.write(r.content)
                assert f.tell() == end

        fill(size - 8, size)
        f.seek(-8, 2)
        footer_size = int.from_bytes(f.read(4), "little")
        fill(size - 8 - footer_size, size - 8)
        f.seek(0)
        f.write(b"PAR1")
        f.flush()
        pf = pq.ParquetFile(f)
        groups = []
        for i in range(pf.num_row_groups):
            rg = pf.metadata.row_group(i)
            columns = [rg.column(j) for j in range(rg.num_columns)]
            bb = {
                c.path_in_schema: c.statistics
                for c in columns
                if c.path_in_schema.startswith("bbox.")
            }
            if intersects(
                (
                    bb["bbox.xmin"].min,
                    bb["bbox.ymin"].min,
                    bb["bbox.xmax"].max,
                    bb["bbox.ymax"].max,
                )
            ):
                offsets = [
                    c.dictionary_page_offset
                    if c.has_dictionary_page
                    else c.data_page_offset
                    for c in columns
                ]
                start = min(offsets)
                end = max(
                    off + c.total_compressed_size for off, c in zip(offsets, columns)
                )
                groups.append((i, start, end))
        print(asset["href"].split("/")[-1], len(groups), "candidate groups", flush=True)
        for i, start, end in groups:
            fill(start, end)
            f.flush()
            t = pf.read_row_group(i)
            geoms = shapely.from_wkb(t["geometry"].to_pylist())
            x, y = shapely.get_x(geoms), shapely.get_y(geoms)
            a, b, c, d = BOUNDS
            yield from t.filter((x > a) & (x < c) & (y > b) & (y < d)).to_pylist()


def stream():
    collection = get(BASE + "collection.json")
    links = [l["href"] for l in collection["links"] if l["rel"] == "item"]
    boxes = collection["extent"]["spatial"]["bbox"][1:]
    assert len(links) == len(boxes)
    for box, link in zip(boxes, links):
        if not intersects(box):
            continue
        item = get(link)
        assert tuple(item["bbox"]) == tuple(box)
        yield from read_groups(item["assets"]["aws"])
