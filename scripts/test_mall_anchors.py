"""Small OSM fixtures for the street activity model's mall handling."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from footfall_places import load_places


def point(n, x, y, tags=""):
    return f'<node id="{n}" lon="23.{x}" lat="42.{y}">{tags}</node>'


def polygon(n, refs, tags):
    ring = "".join(f'<nd ref="{r}"/>' for r in [*refs, refs[0]])
    return f'<way id="{n}">{ring}{tags}</way>'


MALL = '<tag k="shop" v="mall"/><tag k="name" v="One"/>'
SHOP = '<tag k="shop" v="shoes"/><tag k="name" v="Two"/>'
CINEMA = '<tag k="amenity" v="cinema"/>'
CORNERS = (
    point(1, 320, 690) + point(2, 322, 690) + point(3, 322, 692) + point(4, 320, 692)
)


class MallTests(unittest.TestCase):
    def read(self, nodes, ways="", mall=MALL):
        with TemporaryDirectory() as tmp:
            file = Path(tmp) / "mall.osm"
            boundary = polygon(100, [1, 2, 3, 4], mall) if mall else ""
            file.write_text(
                f'<osm version="0.6">{CORNERS}{nodes}{boundary}{ways}</osm>',
                encoding="utf-8",
            )
            excluded = []
            retained = load_places(file, excluded_mall_tenants=excluded)
            self.assertEqual(retained, load_places(file))
            return retained, excluded

    def test_one_mall_instead_of_tenants_even_if_mall_has_a_point(self):
        nodes = (
            point(5, 321, 691, MALL)
            + point(6, 3211, 691, SHOP)
            + point(7, 3212, 691, CINEMA)
            + point(8, 3213, 691, '<tag k="railway" v="subway_entrance"/>')
            + point(9, 322, 691, SHOP)  # On the outer wall.
            + point(10, 32201, 691, SHOP)  # Outside, within 1 m.
        )
        kept, tenants = self.read(nodes)
        self.assertCountEqual(
            kept,
            [
                (23.321, 42.691, "shops", 10),
                (23.3213, 42.691, "transit", 5),
                (23.322, 42.691, "shops", 1),
                (23.32201, 42.691, "shops", 1),
            ],
        )
        self.assertCountEqual(
            tenants,
            [(23.3211, 42.691, "shops", 1), (23.3212, 42.691, "attractions", 5)],
        )

    def test_deduplicate_point_and_area_before_recording_tenants(self):
        nodes = (
            point(5, 3201, 6901)
            + point(6, 3208, 6901)
            + point(7, 3208, 6908)
            + point(8, 3201, 6908)
            + point(9, 3204, 6904, SHOP)
            + point(10, 3213, 6901)
            + point(11, 3213, 6908)
        )
        ways = polygon(101, [5, 6, 7, 8], SHOP) + polygon(102, [6, 10, 11, 7], CINEMA)
        kept, tenants = self.read(nodes, ways)
        self.assertEqual([p[2:] for p in kept], [("shops", 10)])
        self.assertCountEqual(
            [p[2:] for p in tenants], [("shops", 1), ("attractions", 5)]
        )

    def test_partial_overlap_and_open_air_retail_do_not_hide_shops(self):
        nodes = point(5, 321, 6901) + point(6, 3222, 6901) + point(7, 321, 691)
        kept, tenants = self.read(nodes, polygon(101, [5, 6, 7], SHOP))
        self.assertEqual(len(kept), 2)
        self.assertFalse(tenants)
        for mall in (MALL + '<tag k="building" v="no"/>', ""):
            with self.subTest(mall=mall):
                kept, tenants = self.read(point(5, 321, 691, SHOP), mall=mall)
                self.assertIn((23.321, 42.691, "shops", 1), kept)
                self.assertFalse(tenants)


if __name__ == "__main__":
    unittest.main()
