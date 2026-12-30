"""OSM demand anchors for Sofia's street model. Weights are relative, not counts."""

from pathlib import Path

import osmium
import shapely as sh
from pyproj import Transformer

# Choose one role per object. Some pharmacies and clinics carry both amenity
# and healthcare tags. Keep the finer category for footprint/point matching.
GROUPS = {
    "amenity": {
        ("transit", 6): "bus_station",
        ("shops", 5): "marketplace",
        ("food", 2): "restaurant cafe fast_food bar pub ice_cream biergarten canteen",
        ("food", 4): "food_court",
        ("services", 1): "atm parcel_locker payment_centre bureau_de_change veterinary",
        (
            "services",
            2,
        ): "bank post_office community_centre place_of_worship social_facility "
        "language_school childcare prep_school dancing_school music_school",
        (
            "services",
            3,
        ): "kindergarten library townhall courthouse public_building faculty",
        ("services", 5): "school college",
        ("services", 9): "university",
        ("attractions", 3): "nightclub arts_centre events_venue casino",
        ("attractions", 5): "theatre cinema concert_hall",
    },
    "healthcare": {
        (
            "services",
            1,
        ): "dentist doctors doctor laboratory physiotherapist psychotherapist "
        "sample_collection optometrist speech_therapist counselling",
        ("services", 2): "pharmacy",
        ("services", 3): "clinic centre rehabilitation blood_donation",
        ("services", 7): "hospital",
    },
    "tourism": {
        ("attractions", 2): "gallery hostel guest_house viewpoint",
        ("attractions", 3): "hotel",
        ("attractions", 5): "museum aquarium",
        ("attractions", 8): "attraction theme_park zoo",
    },
    "leisure": {
        ("attractions", 1): "playground dog_park fitness_station",
        (
            "attractions",
            2,
        ): "fitness_centre dance indoor_play escape_game amusement_arcade",
        ("attractions", 3): "park sports_centre sports_hall ice_rink bowling_alley spa",
        ("attractions", 8): "stadium water_park",
    },
    "shop": {
        ("shops", 2): "convenience bakery greengrocer deli pastry butcher chemist",
        ("shops", 5): "supermarket department_store",
        ("shops", 10): "mall",
        (
            "services",
            1,
        ): "hairdresser barber beauty optician massage tailor shoe_repair "
        "dry_cleaning laundry locksmith copyshop travel_agency pet_grooming",
    },
    "office": {("services", 2): "government administration employment_agency"},
}
ROLES = {
    key: {value: role for role, values in groups.items() for value in values.split()}
    for key, groups in GROUPS.items()
}
ROLES["amenity"].update(ROLES["healthcare"])
INACTIVE = {
    "abandoned",
    "closed",
    "construction",
    "demolished",
    "disused",
    "former",
    "future",
    "planned",
    "proposed",
    "razed",
    "removed",
    "ruins",
    "vacant",
}
VEHICLE = {
    "car",
    "car_repair",
    "car_parts",
    "car_rental",
    "car_wash",
    "motorcycle",
    "motorcycle_repair",
    "motorcycle_parts",
    "tyres",
    "fuel",
    "vehicle_inspection",
    "truck",
    "truck_repair",
    "charging_station",
    "caravan",
}
RESTRICTED = {
    "no",
    "private",
    "restricted",
    "permit",
    "delivery",
    "emergency",
    "residents",
    "employees",
    "students",
}


def classify(tags):
    if tags.get("access") in RESTRICTED or tags.get("foot") in RESTRICTED:
        return None
    if any(tags.get(k) not in (None, "no") for k in INACTIVE):
        return None
    if any(tags.get(k) in INACTIVE for k in (*ROLES, "building", "highway", "railway")):
        return None
    if (
        tags.get("opening_hours") in ("closed", "off")
        or tags.get("attraction") == "animal"
    ):
        return None

    # Sofia maps buses at the kerb, trams on the track, and the metro at
    # individual entrances. Ignore the corresponding extra platforms,
    # stop positions and underground stations. Retain opposite directions.
    railway = tags.get("railway")
    if railway == "subway_entrance":
        return "subway_entrance", "transit", 5
    if railway == "tram_stop":
        return "tram_stop", "transit", 3
    if tags.get("highway") == "bus_stop":
        return "bus_stop", "transit", 2
    if (
        railway in ("station", "halt")
        and tags.get("public_transport") == "station"
        and tags.get("station") != "subway"
        and tags.get("subway") != "yes"
        and tags.get("train") != "no"
    ):
        return railway, "transit", 5 if railway == "station" else 3

    for key, roles in ROLES.items():
        value = tags.get(key)
        if value in roles:
            if value in ("attraction", "aquarium", "zoo") and not tags.get("name"):
                continue
            return value, *roles[value]
    shop = tags.get("shop")
    if shop and shop != "no" and shop not in VEHICLE and ":" not in shop:
        return shop, "shops", 1
    return None


Place = tuple[float, float, str, float]


def load_places(
    path: Path, *, excluded_mall_tenants: list[Place] | None = None
) -> list[Place]:
    """Return WGS84 positions, group and weight. Optionally collect mall POIs separately."""
    reader = osmium.FileProcessor(str(path)).with_locations().with_areas()
    reader = reader.with_filter(osmium.filter.KeyFilter(*ROLES, "highway", "railway"))
    factory = osmium.geom.WKBFactory()
    shapes, metadata, malls = [], [], []
    for item in reader:
        if not (item.is_node() or item.is_area()):
            continue
        tags = dict(item.tags)
        role = classify(tags)
        if not role:
            continue
        if item.is_area():
            geometry = sh.from_wkb(factory.create_multipolygon(item))
            if geometry.is_empty or not geometry.is_valid:
                continue
            # Keep the footprint even when a duplicate OSM point represents
            # the mall. An explicitly open-air shopping area can have street shops.
            if role[0] == "mall" and tags.get("building") != "no":
                malls.append(geometry)
        elif item.location.valid():
            geometry = sh.Point(item.location.lon, item.location.lat)
        else:
            continue
        name = "".join(c for c in tags.get("name", "").casefold() if c.isalnum())
        shapes.append(geometry)
        metadata.append((*role, name))

    return deduplicate(shapes, metadata, malls, excluded_mall_tenants)


def deduplicate(shapes, metadata, malls, excluded_mall_tenants):
    """Prefer mapped points to duplicate footprints before separating mall POIs."""
    if not shapes:
        return []
    project = Transformer.from_crs(4326, 32634, always_xy=True).transform
    metres = sh.transform(shapes, project, interleaved=False)
    index = sh.STRtree(metres)

    def duplicate(i):
        category, _, _, name = metadata[i]
        for j in index.query(metres[i], predicate="dwithin", distance=15):
            other, _, _, label = metadata[j]
            if other != category or (name and label and name != label):
                continue
            if shapes[j].geom_type == "Point":
                if (name and name == label) or metres[i].covers(metres[j]):
                    return True
            elif j < i and name and name == label and metres[i].intersects(metres[j]):
                return True
        return False

    # Exact containment in original coordinates avoids moving points on the
    # exterior wall across it during reprojection. Include no nearby buffers.
    # A polygon extending beyond the mall or a point in a courtyard stays.
    contained = set()
    if malls:
        _, ids = sh.STRtree(shapes).query(malls, predicate="contains")
        contained.update(ids)
    places = []
    for i, shape in enumerate(shapes):
        if shape.geom_type != "Point" and duplicate(i):
            continue
        category, kind, weight, _ = metadata[i]
        point = shape.representative_point()
        record = (point.x, point.y, kind, float(weight))
        if i in contained and category != "mall" and kind != "transit":
            if excluded_mall_tenants is not None:
                excluded_mall_tenants.append(record)
            continue
        places.append(record)
    return places
