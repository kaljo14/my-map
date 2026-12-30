"""Generate dated, local map extracts. See docs/layers.md for sources and dependencies."""
import argparse
import json
import hashlib
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("pbf", nargs="?", help="Omit to regenerate just the railway stations")
parser.add_argument("rail")
opts = parser.parse_args()
out = Path(__file__).resolve().parents[1] / "src/data/context"
out.mkdir(parents=True, exist_ok=True)
# The railway crosswalk uses dataset-local IDs. Do not silently join a later
# edition to the December timetable review or relabel an unrelated PBF.
for file, digest in [
    (opts.rail, "48b92c0bbd3c10aa6d3f93a7afa2710ff168e057d7dc809ec587d5adc6481a78"),
    (opts.pbf, "f79d820d40a2bc7cc361dd7fe8f7b0a3bc2565bc398e3891ec90606890f84feb"),
]:
    if file is None:
        continue
    with open(file, "rb") as source:
        h = hashlib.sha256()
        for block in iter(lambda: source.read(1024 * 1024), b""):
            h.update(block)
    if h.hexdigest() != digest:
        raise ValueError(f"{file} changed, refresh the review and release metadata first")

def save(name, features):
    if not features:
        raise ValueError(name)
    (out / (name + ".json")).write_text(json.dumps({"type":"FeatureCollection","features":features},
        ensure_ascii=False,separators=(',',':'))+"\n")
    print(name,len(features))

def feature(geom, coords, **props):
    return {"type":"Feature", "properties":props, "geometry":{"type":geom,"coordinates":coords}}

# Keep only locations with a reviewed BDZ timetable call.
checked = {
    50111:[1,2,6,8], 10267:[3,4,22,23], 20111:[5,11,12,18],
    13203:[7,13,27], 10200:[9,16,25,28], 30111:[10,14,15,17,19,20],
}
# Where dataset 602 has no counts, use the NRIC table in Vision for Sofia,
# Transport, p. 155 (PDF page 156). Pairs are arrivals, departures.
traffic_2016 = {
    1: (9704, 7763),     # Владая
    11: (12091, 8410),   # Кумарица
    12: (22596, 22020),  # Курило
    18: (18355, 17441),  # Илиянци
}

def traffic(p):
    year = 2019
    arrivals, departures = p["2019_prist"], p["2019_zamin"]
    if arrivals is None or departures is None:
        if p["id"] not in traffic_2016:
            return {}
        year = 2016
        arrivals, departures = traffic_2016[p["id"]]
    return dict(passengerYear=year, arrivals=int(arrivals), departures=int(departures),
                passengers=int(arrivals + departures))

rail = []
for f in json.loads(Path(opts.rail).read_text())["features"]:
    p = f["properties"]
    train = next((train for train,ids in checked.items() if p["id"] in ids),None)
    if train:
        rail.append(feature("Point", f["geometry"]["coordinates"][0],
                            name=" ".join(p["tradename"].split()), train=train, **traffic(p)))
save("rail",rail)

if not opts.pbf:
    raise SystemExit

import osmium
from shapely.geometry import LineString, Polygon
from pyproj import Geod

if not osmium.io.Reader(opts.pbf).header().get("osmosis_replication_timestamp").startswith("2026-12-19"):
    raise ValueError("Check extract date and update review metadata")
geod = Geod(ellps="WGS84")
bikes, health = [], []

class Context(osmium.SimpleHandler):
    def facility(self, obj, coords, kind):
        if obj.tags.get("amenity") not in {"pharmacy","clinic","hospital","doctors","dentist"}:
            return
        if not obj.tags.get("name") or obj.tags.get("access") == "private":
            return
        if not inside(*coords):
            return
        health.append(feature("Point",coords, name=obj.tags["name"], kind=obj.tags["amenity"], osm=kind+"/"+str(obj.id)))
    def node(self,n):
        if "amenity" in n.tags:
            self.facility(n,[n.location.lon,n.location.lat],"node")
    def way(self,w):
        t=w.tags
        if t.get("highway")!="cycleway" and not ("amenity" in t and w.is_closed()):
            return
        pts=[[p.lon,p.lat] for p in w.nodes if p.location.valid()]
        if len(pts)!=len(w.nodes) or len(pts)<2 or not all(inside(*p) for p in pts):
            return
        if t.get("highway")=="cycleway":
            if t.get("access") in {"private","no"} or t.get("bicycle") in {"private","no"} or "construction" in t: return
            metres=round(geod.geometry_length(LineString(pts)))
            if metres>0:
                bikes.append(feature("LineString",pts,name=t.get("name",""),direction=t.get("oneway:bicycle",t.get("oneway","")),
                    surface=t.get("surface",""),metres=metres,osm="way/"+str(w.id)))
        elif len(pts)>3:
            p=Polygon(pts).representative_point()
            self.facility(w,[round(p.x,7),round(p.y,7)],"way")

def inside(x,y):
    return 23.14<x<23.61 and 42.54<y<42.86

Context().apply_file(opts.pbf,locations=True)
save("cycleways",bikes)
# Collapse coincident named facilities mapped as both a point and a building.
distinct=[]
for item in health:
    p=item["properties"]
    def key(x):
        return x["properties"]["name"].casefold().strip(),x["properties"]["kind"]
    if not any(key(item)==key(other) and geod.inv(*item["geometry"]["coordinates"], *other["geometry"]["coordinates"])[2]<60 for other in distinct):
        distinct.append(item)
save("health",distinct)
