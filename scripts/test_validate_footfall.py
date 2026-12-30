"""Offline checks for the street ranking audit using synthetic counters."""

import unittest
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

import mapbox_vector_tile as mvt
import numpy as np
from shapely import LineString
from validate_footfall import (
    SLOTS,
    WEEKDAYS,
    Site,
    agreement,
    decisive,
    evaluate,
    match,
    observations,
    pairs,
)


def site(segment, score, distance=1, count=1, **kwargs):
    return Site(segment, distance, {"score": score, "poi_count": count}, **kwargs)


class CounterChecks(unittest.TestCase):
    def test_daytime_bins_preserve_zeros_drop_collisions_and_never_fill_gaps(self):
        src = StringIO("""device_id,lng,lat,local_time,observed
A,23,42,2024-06-01 07:59:59,999
A,23,42,2024-06-01 08:00:00,0
A,23,42,2024-06-01 08:19:00,5
A,23,42,2024-06-01 08:19:50,5
A,23,42,2024-06-01 08:30:01,3
A,23,42,2024-06-01 20:00:00,999
A,23,42,2024-06-30 19:59:59,4
A,23,42,2024-07-01 08:00:00,999
""")
        coords, values, duplicates = observations(src)
        self.assertEqual(coords, [(23.0, 42.0)])
        self.assertEqual(duplicates, 1)
        self.assertEqual(values.shape, (1, 2160))
        self.assertEqual(np.isfinite(values).sum(), 3)
        np.testing.assert_array_equal(values[0, [0, 3, -1]], [0, 3, 4])
        self.assertEqual(WEEKDAYS.sum(), 20 * 72)

    def test_comparisons_only_use_shared_times(self):
        # The unmatched reading would reverse the ranking if pooled.
        readings = np.array([[999.0, 0.0, np.nan], [np.nan, 2.0, np.nan]])
        rows = list(pairs([site(1, 10), site(2, 30)], readings, [0, 1]))
        self.assertEqual(rows, [(1, -1, {"score": -20, "poi_count": 0})])
        self.assertEqual(agreement(rows, "score")["agreement"], 1.0)
        self.assertEqual(agreement(rows, "poi_count")["agreement"], 0.5)
        self.assertIsNone(agreement([], "score")["agreement"])

    def test_exclude_shared_street_no_overlap_and_ties_in_observed_counts(self):
        for sites, values in [
            ([site(1, 2), site(1, 3)], [[1], [2]]),
            ([site(1, 2), site(2, 3)], [[1], [np.nan]]),
            ([site(1, 2), site(2, 3)], [[1], [1]]),
        ]:
            self.assertEqual(list(pairs(sites, np.array(values), [0, 1])), [])

    def test_coverage_nearest_distance_score_and_gap_limits(self):
        sites = [
            site(1, 10, 20),
            site(2, 29),
            site(3, 30),
            site(4, 0),
            site(5, 70, 21),
            site(6, 80),
        ]
        readings = np.repeat(np.arange(6, dtype=float)[:, None], SLOTS, axis=1)
        readings[0, 1296:] = np.nan
        readings[5, 1295:] = np.nan
        result = evaluate(sites, readings)
        self.assertEqual(result["counters"], 3)
        self.assertEqual(result["model_gap_1_to_19"]["correct"], 2)
        self.assertEqual(result["model_gap_20_plus"]["correct"], 1)
        self.assertEqual(result["raw_poi_same_gap_20_plus_pairs"]["predicted_ties"], 1)

    def test_drop_one_removes_every_comparison_using_that_counter(self):
        sites = [site(1, 10), site(2, 20), site(3, 30)]
        readings = np.array([[1.0], [3.0], [2.0]])
        checks = evaluate(sites, readings, check_influence=True)["drop_one_counter"]
        self.assertEqual(checks["runs"], 3)
        self.assertEqual(checks["agreement_min_max"]["score"], [0, 1])
        self.assertEqual(checks["agreement_min_max"]["poi_count"], [0.5, 0.5])
        self.assertEqual(checks["score_beats_200m_count"], 2)

    def test_closest_per_segment_is_chosen_without_using_counts(self):
        sites = [site(1, 20, 10), site(1, 20, 8), site(2, 40, 4, near_tie=True)]
        readings = np.array([[3.0, 3.0], [1.0, 1.0], [2.0, 2.0]])
        result = evaluate(sites, readings, closest=True)
        self.assertEqual(result["counters"], 2)
        self.assertEqual(result["model_gap_20_plus"]["correct"], 1)
        self.assertEqual(evaluate(sites, readings, clear_only=True)["counters"], 2)

    def test_conservative_abstention_uses_both_flags_and_disjoint_ranges(self):
        low = site(1, 30, risk=0, low=28, high=40, road=1)
        high = site(2, 50, risk=0, low=41, high=51, count=2, road=0)
        self.assertTrue(decisive(low, high))
        self.assertTrue(decisive(high, low))
        for other in [
            site(2, 50, risk=0, low=40, high=51, count=2, road=0),
            site(2, 50, risk=0, low=41, high=51, count=1, road=0),
            site(2, 50, risk=0, low=41, high=51, count=0, road=0),
            site(2, 50, risk=0, low=41, high=51, count=2, road=2),
            site(2, 50, risk=2, low=41, high=51, count=2, road=0),
            site(2, 49, risk=0, low=41, high=51, count=2, road=0),
            site(2, 50),
        ]:
            self.assertFalse(decisive(low, other))
            self.assertFalse(decisive(other, low))
        flagged = site(3, 10, risk=1, low=9, high=11)
        readings = np.array([[2.0, 2.0], [3.0, 3.0], [1.0, 1.0]])
        strict = evaluate([low, high, flagged], readings)["conservative"]
        self.assertEqual(strict["abstentions"], 2)
        self.assertEqual(strict["distinct_counters_in_decisions"], 2)
        self.assertEqual(strict["max_decisions_using_one_counter"], 1)
        self.assertEqual(strict["model"]["correct"], 1)
        self.assertEqual(strict["raw_poi_same_pairs"]["predicted_ties"], 0)

    def test_tile_matching_prefers_nearest_line_even_when_unscored(self):
        with TemporaryDirectory() as testdir:
            directory = Path(testdir)
            rows = []
            for segment, offset, score in [(2, 1, 93), (1, 0, 0)]:
                props = dict.fromkeys(
                    [
                        "shops",
                        "food",
                        "services",
                        "attractions",
                        "places",
                        "routes",
                        "residents",
                        "stops",
                    ],
                    0,
                )
                props["score"] = score
                rows.append(
                    {
                        "id": segment,
                        "properties": props,
                        "geometry": LineString(
                            [(0, 4096 - offset), (10, 4096 - offset)]
                        ),
                    }
                )
            (directory / "2048-2048.pbf").write_bytes(
                mvt.encode({"name": "streets", "features": rows})
            )
            sample = match([(0, 0)], directory)[0]
            self.assertEqual(sample.segment, 1)
            self.assertAlmostEqual(sample.distance, 0)
            self.assertEqual(sample.scores["score"], 0)
