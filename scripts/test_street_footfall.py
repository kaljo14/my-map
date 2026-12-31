"""Offline street model checks. Run python -m unittest discover -s scripts."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import mapbox_vector_tile as mvt
import numpy as np
from destination_layers import OUT
from footfall_places import classify, load_places
from street_footfall import (
    area_density,
    assign_routes,
    city_rating,
    corridor_strength,
    eligible,
    main_streets,
    nearby,
    network,
    percentiles,
)


class OsmFixture(unittest.TestCase):
    def osm(self, xml):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        path = Path(folder.name) / "fixture.osm"
        path.write_text(f'<osm version="0.6">{xml}</osm>', encoding="utf-8")
        return path


class PlaceTests(OsmFixture):
    def test_demand_weights(self):
        for tags, group, weight in [
            ({"shop": "clothes"}, "shops", 1),
            ({"amenity": "cafe"}, "food", 2),
            ({"shop": "supermarket"}, "shops", 5),
            ({"amenity": "university"}, "services", 9),
            ({"leisure": "stadium"}, "attractions", 8),
            ({"shop": "mall"}, "shops", 10),
            ({"amenity": "pharmacy", "healthcare": "pharmacy"}, "services", 2),
            ({"highway": "bus_stop", "public_transport": "platform"}, "transit", 2),
            ({"railway": "tram_stop"}, "transit", 3),
            ({"railway": "subway_entrance"}, "transit", 5),
        ]:
            with self.subTest(tags=tags):
                self.assertEqual(classify(tags)[1:], (group, weight))

    def test_exclude_inactive_restricted_and_secondary_stop_objects(self):
        for tags in [
            {"shop": "vacant"},
            {"shop": "hairdresser", "access": "private"},
            {"shop": "mall", "building": "construction"},
            {"amenity": "cafe", "disused": "yes"},
            {"amenity": "school", "foot": "no"},
            {"shop": "car_repair"},
            {"amenity": "parking"},
            {"public_transport": "stop_position", "bus": "yes"},
            {"public_transport": "platform", "railway": "platform", "tram": "yes"},
            {"public_transport": "station", "railway": "station", "station": "subway"},
        ]:
            with self.subTest(tags=tags):
                self.assertIsNone(classify(tags))

    def test_same_cafe_is_counted_once_and_mall_tenant_is_separate(self):
        path = self.osm("""
          <node id="1" lon="23.32" lat="42.69"/>
          <node id="2" lon="23.3203" lat="42.69"/>
          <node id="3" lon="23.3203" lat="42.6903"/>
          <node id="4" lon="23.32" lat="42.6903"/>
          <node id="5" lon="23.3204" lat="42.6901">
            <tag k="amenity" v="cafe"/><tag k="name" v="ЛИПА"/>
          </node>
          <node id="6" lon="23.3202" lat="42.6902">
            <tag k="amenity" v="cafe"/><tag k="name" v="Роза"/>
          </node>
          <way id="7">
            <nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
            <tag k="amenity" v="cafe"/><tag k="name" v="Липа"/>
          </way>
          <way id="8">
            <nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
            <tag k="shop" v="mall"/>
          </way>
        """)
        excluded = []
        places = load_places(path, excluded_mall_tenants=excluded)
        self.assertEqual(len(places), 2)
        self.assertIn((23.3204, 42.6901, "food", 2.0), places)
        self.assertEqual(excluded, [(23.3202, 42.6902, "food", 2.0)])
        self.assertIn(("shops", 10.0), [row[2:] for row in places])


class WalkabilityTests(unittest.TestCase):
    def test_exclusions(self):
        for tags in [
            {"highway": "residential", "access": "private"},
            {"highway": "footway", "foot": "no"},
            {"highway": "motorway", "sidewalk": "both"},
            {"highway": "trunk"},
            {"highway": "primary", "motorroad": "yes"},
            {"highway": "secondary", "sidewalk": "no"},
            {"highway": "tertiary", "sidewalk:left": "no", "sidewalk:right": "no"},
            {"highway": "service", "service": "parking_aisle"},
            {"highway": "cycleway"},
            {"highway": "pedestrian", "area": "yes"},
            {"highway": "primary", "maxspeed": "70"},
            {"highway": "secondary", "maxspeed": "90"},
        ]:
            with self.subTest(tags=tags):
                self.assertFalse(eligible(tags))

    def test_walkable_links_and_explicit_pedestrian_access(self):
        for tags in [
            {"highway": "pedestrian"},
            {"highway": "residential"},
            {"highway": "footway", "footway": "sidewalk"},
            {"highway": "cycleway", "foot": "designated"},
            {"highway": "primary", "maxspeed": "50"},
            {"highway": "primary", "maxspeed": "70", "sidewalk": "both"},
            {"highway": "secondary", "maxspeed": "80", "foot": "yes"},
        ]:
            with self.subTest(tags=tags):
                self.assertTrue(eligible(tags))


class RouteTests(OsmFixture):
    def test_attractiveness_splits_walking_demand_along_shortest_paths(self):
        # A common approach forks into two equally long branches. The last
        # edge is a longer bypass to the same destination.
        edges = [(1, 2, 100), (2, 3, 80), (2, 4, 80), (1, 4, 250)]
        for homes, stops in [({1: 100}, {}), ({}, {1: 2})]:
            with self.subTest(homes=homes, stops=stops):
                trunk, small, large, bypass = assign_routes(
                    edges, homes, stops, {3: 1, 4: 5}
                )
                self.assertGreater(small, 0)
                self.assertAlmostEqual(large, 5 * small)
                self.assertAlmostEqual(trunk, small + large)
                self.assertEqual(bypass, 0)

    def test_route_cost_cutoff_is_cumulative_and_inclusive(self):
        edges = [(1, 2, 500), (2, 3, 450), (3, 4, 1)]
        first, second, beyond = assign_routes(edges, {1: 100}, {}, {3: 1, 4: 10})
        self.assertGreater(first, 0)
        self.assertEqual(first, second)
        self.assertEqual(beyond, 0)

    def test_crossing_links_need_a_shared_node_even_at_identical_coordinates(self):
        for junction, connected in [(5, False), (2, True)]:
            with self.subTest(junction=junction):
                path = self.osm(f"""
                  <node id="1" lon="23.3198" lat="42.69"/>
                  <node id="2" lon="23.32" lat="42.69"/>
                  <node id="3" lon="23.3202" lat="42.69"/>
                  <node id="4" lon="23.32" lat="42.6898"/>
                  <node id="5" lon="23.32" lat="42.69"/>
                  <node id="6" lon="23.32" lat="42.6902"/>
                  <way id="7">
                    <nd ref="1"/><nd ref="2"/><nd ref="3"/>
                    <tag k="highway" v="residential"/>
                  </way>
                  <way id="8">
                    <nd ref="4"/><nd ref="{junction}"/><nd ref="6"/>
                    <tag k="highway" v="footway"/>
                  </way>
                """)
                _, edges, _, _ = network(path)
                self.assertTrue(edges)
                flow = assign_routes(edges, {1: 100}, {}, {6: 5})
                self.assertEqual(
                    sum(value > 0 for value in flow), 2 if connected else 0
                )


class IndexTests(unittest.TestCase):
    def test_wider_density_fades_to_zero_and_cannot_create_activity(self):
        points = np.array([[0, 0], [500, 0], [1000, 0], [1500, 0]])
        density = area_density(points, np.array([[0, 0]]))
        self.assertEqual(density[0], 100)
        self.assertAlmostEqual(density[1], 50, delta=1)
        np.testing.assert_array_equal(density[2:], [0, 0])
        np.testing.assert_array_equal(area_density(points, np.empty((0, 2))), 0)
        # Equally active streets separate, but a quiet central street cannot
        # overtake a strong neighbourhood street on area density alone.
        activity = np.array([80, 80, 48, 0])
        ratings = city_rating(activity, np.array([100, 0, 100, 100]), np.zeros(4))
        np.testing.assert_array_equal(ratings, [100, 80, 60, 0])

    def test_city_rating_preserves_magnitude_and_excludes_missing_sections(self):
        # Adding quiet sections must not push the second strongest street to 100.
        activity = np.r_[80, 80, 0, np.ones(1000)]
        density = np.full(activity.size, 100)
        corridor = np.zeros_like(activity)
        corridor[:3] = [100, 10, 100]
        ratings = city_rating(activity, density, corridor)
        np.testing.assert_array_equal(ratings[:3], [100, 70, 0])
        self.assertEqual(sum(ratings == 100), 1)
        np.testing.assert_array_equal(city_rating(activity * 0, density, corridor), 0)

    def test_corridor_respects_name_distance_and_end_of_pedestrian_zone(self):
        # A nearby parallel street, a motor section and a distant namesake
        # must not inherit the pedestrian corridor's flow.
        points = np.array([[0, 0], [100, 0], [0, 15], [0, 20], [500, 0], [5, 0]])
        result = corridor_strength(
            points,
            np.full(6, 100),
            ["Main", "Main", "Side", "Main", "Main", ""],
            np.array([True, True, True, False, True, True]),
            np.array([10, 0, 0, 10, 0, 100]),
            np.full(6, 100),
        )
        np.testing.assert_allclose(result, [100, 75, 0, 50, 0, 0])

    def test_main_streets_follow_sustained_activity_in_each_area(self):
        # A stronger isolated section and an unnamed path do not displace
        # several busy blocks. A quieter area has its own leading street.
        blocks = [(x, 0) for x in range(-200, 201, 100)]
        points = np.array(
            blocks + [(0, 40), (0, 30), (0, 20)] + [(x + 1500, y) for x, y in blocks]
        )
        names = np.array(["High"] * 5 + ["Side", "", "High"] + ["Low"] * 5)
        pedestrian = np.arange(len(points)) == 7
        score = np.array([60] * 5 + [95, 98, 75] + [35] * 5)
        supported = np.ones(len(points), dtype=bool)
        lengths = np.full(len(points), 100)
        main = main_streets(points, lengths, names, pedestrian, score, supported)
        np.testing.assert_array_equal(main, [1, 1, 2, 1, 1, 0, 0, 0, 1, 1, 2, 1, 1])
        supported[8:] = False
        main = main_streets(points, lengths, names, pedestrian, score, supported)
        np.testing.assert_array_equal(main[8:], 0)

    def test_distance_weighting_counts_and_percentile_ties(self):
        points = np.array([[0, 0], [1000, 0]])
        anchors = np.array([[0, 0], [100, 0], [200, 0], [201, 0]])
        impact, count = nearby(points, anchors, np.array([1.0, 6.0, 3.0, 9.0]), 200)
        np.testing.assert_array_equal(count, [3, 0])
        np.testing.assert_array_equal(impact, [4, 0])
        ranks = percentiles(np.array([0, 7, 7, 9]))
        np.testing.assert_array_equal(ranks, [0, 50, 50, 100])

    def test_dated_vector_tiles_cover_the_published_bounds(self):
        street_dir = OUT / "footfall"
        tiles = {f"{x}-{y}.pbf" for x in range(2311, 2317) for y in range(1507, 1513)}
        self.assertEqual(tiles, {p.name for p in street_dir.glob("*.pbf")})
        segments = {}
        for file in tiles:
            layer = mvt.decode((street_dir / file).read_bytes())["streets"]
            self.assertEqual(layer["extent"], 16384)
            for feature in layer["features"]:
                p = feature["properties"]
                self.assertEqual(feature["geometry"]["type"], "LineString")
                self.assertGreaterEqual(len(feature["geometry"]["coordinates"]), 2)
                for key in (
                    "routes",
                    "places",
                    "residents",
                    "stops",
                    "local",
                    "density",
                    "corridor",
                    "score",
                ):
                    self.assertIn(p[key], range(101))
                self.assertEqual(bool(p["local"]), bool(p["score"]))
                self.assertIn(p["main"], (0, 1, 2))
                if p["main"]:
                    self.assertTrue(p.get("name") and p["score"])
                if p["main"] == 2:
                    self.assertEqual(p["risk"], 0)
                    self.assertGreaterEqual(p["local"], 50)
                    self.assertGreaterEqual(
                        p["shops"] + p["food"] + p["services"] + p["attractions"], 3
                    )
                for key in (
                    "shops",
                    "food",
                    "services",
                    "attractions",
                    "transit",
                    "people",
                    "indoor",
                    "near",
                ):
                    self.assertGreaterEqual(p[key], 0)
                self.assertIn(p["risk"], range(7))
                self.assertIn(p["road"], range(3))
                self.assertTrue(0 <= p["low"] <= p["score"] <= p["high"] <= 100)
                self.assertLessEqual(
                    p["near"], p["shops"] + p["food"] + p["services"] + p["attractions"]
                )
                self.assertEqual(segments.setdefault(feature["id"], p), p)
        self.assertEqual(len(segments), 63550)
        self.assertEqual(sum(p["indoor"] > 0 for p in segments.values()), 1538)
        # Compare a mall approach with a pedestrian section of Vitosha.
        for key, expected in [
            (28765, (89, 50, 45, 52, 2, 2, 0, 32, 299)),
            (29461, (97, 96, 94, 99, 0, 1, 30, 391, 0)),
        ]:
            p = segments[key]
            total = sum(p[k] for k in ("shops", "food", "services", "attractions"))
            fields = ("local", "score", "low", "high", "risk", "road", "near")
            self.assertEqual(
                tuple(p[k] for k in fields) + (total, p["indoor"]), expected
            )
        self.assertEqual(sum(p["score"] == 0 for p in segments.values()), 2320)
        # Saborna and Nehru Blvd in Lyulin were equally busy on the original map.
        centre, lyulin = segments[59967], segments[51392]
        self.assertEqual((centre["local"], lyulin["local"]), (96, 96))
        self.assertGreater(centre["score"], lyulin["score"])
        self.assertEqual(centre["main"], 0)
        self.assertEqual(lyulin["main"], 1)
        labels = {p["name"] for p in segments.values() if p["main"] == 2}
        expected_labels = {
            "бул. Джавахарлал Неру",
            "бул. Андрей Сахаров",
            "бул. Ломско шосе",
            "Александър Стамболийски",
        }
        self.assertTrue(expected_labels <= labels)
        self.assertEqual(sum(p["main"] == 2 for p in segments.values()), 125)
        self.assertTrue(all(p["main"] for p in segments.values() if p["score"] >= 90))
        self.assertLess(lyulin["score"], 95)
        self.assertEqual(sum(p["local"] >= 95 for p in segments.values()), 3674)
        self.assertEqual(
            len({p["name"] for p in segments.values() if "name" in p}), 4602
        )
        # The scale has no fixed quota for the top band. Vitosha's pedestrian
        # section should clearly outrank nearby streets and its own vehicle lanes.
        vitosha = [
            p["score"]
            for p in segments.values()
            if p.get("name") == "бул. Витоша" and p["road"] == 1
        ]
        others = [
            p["score"]
            for p in segments.values()
            if p.get("name") != "бул. Витоша" or p["road"] != 1
        ]
        self.assertEqual(vitosha.count(100), 1)
        self.assertGreaterEqual(np.median(vitosha), 90)
        self.assertLess(max(others), 90)
        self.assertGreater(segments[29461]["score"] - centre["score"], 20)


if __name__ == "__main__":
    unittest.main()
