import unittest
import numpy as np
from simulate import simulate, chances

D = lambda *s: np.array(s, dtype="datetime64[s]")
L = lambda *s: np.array(s, dtype="datetime64[D]")
CUTS = D("2026-01-05T13:00", "2026-01-12T13:00", "2026-01-19T13:00")


class Queue(unittest.TestCase):
    def run_one(self, scores, pub, listed, k, tie=None):
        s = np.array(scores, float)
        return simulate(s, pub, listed, CUTS, k, np.arange(len(pub)) if tie is None else np.array(tie)).tolist()

    def test_highest_first_then_the_rest_next_week(self):
        self.assertEqual(self.run_one([[9]*3, [5]*3, [7]*3], D(*["2026-01-02"]*3), L("NaT", "NaT", "NaT"), 1), [0, 2, 1])

    def test_unpublished_is_invisible(self):
        self.assertEqual(self.run_one([[9]*3, [1]*3], D("2026-01-05T13:01", "2026-01-02"), L("NaT", "NaT"), 1), [1, 0])

    def test_listed_the_same_day_is_too_late(self):
        self.assertEqual(self.run_one([[9]*3], D("2026-01-02"), L("2026-01-05"), 5), [-1])

    def test_listed_the_next_day_can_be_fixed(self):
        self.assertEqual(self.run_one([[9]*3], D("2026-01-02"), L("2026-01-06"), 5), [0])

    def test_later_score_is_not_used_early(self):
        nan = float("nan")
        self.assertEqual(self.run_one([[nan, 9.9, 9.9], [3, 3, 3]], D("2026-01-02", "2026-01-02"), L("NaT", "NaT"), 1), [1, 0])

    def test_ties_follow_the_given_order(self):
        self.assertEqual(self.run_one([[9]*3, [9]*3], D("2026-01-02", "2026-01-02"), L("NaT", "NaT"), 1, [1, 0]), [1, 0])

    def test_chances(self):
        pub = D("2026-01-02", "2026-01-06", "2026-01-02")
        self.assertEqual(chances(pub, L("2026-01-13", "2026-01-09", "2026-01-05"), CUTS).tolist(), [2, 0, 0])


if __name__ == "__main__":
    unittest.main()
