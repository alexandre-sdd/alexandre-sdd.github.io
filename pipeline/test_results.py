"""Recount the published numbers from results.json and the raw dates, without the simulation code."""
import csv, datetime as dt, json, unittest
from pathlib import Path

ROOT = Path(__file__).parent.parent
D = json.loads((ROOT / "data" / "results.json").read_text())


class Results(unittest.TestCase):
    def test_reachable_from_dates(self):
        raw = ROOT / "raw"
        if not raw.exists():
            self.skipTest("run fetch.py to check against the raw files")
        kev = {v["cveID"]: v["dateAdded"] for v in json.loads((raw / "kev.json").read_text())["vulnerabilities"]}
        n = reach = same_day = daily = 0
        for r in csv.DictReader(open(raw / "nvd-2026.csv")):
            if r["cve"] not in kev or not "2026-01-01" <= r["published"] < "2027-01-01" or kev[r["cve"]] > "2026-12-31":
                continue
            pub, listed = dt.datetime.fromisoformat(r["published"]), dt.date.fromisoformat(kev[r["cve"]])
            n += 1
            same_day += listed <= pub.date()
            review = pub.replace(hour=13, minute=0, second=0, microsecond=0)
            review += dt.timedelta(review < pub)
            daily += review.date() < listed
            review += dt.timedelta(-review.weekday() % 7)
            reach += review.date() < listed
        self.assertEqual((n, reach, same_day, daily), (D["n"], D["reachable"], D["listed_by_publication_day"], D["reachable_daily"]))

    def test_every_fix_was_possible(self):
        for rule in D["fixed"].values():
            for weeks in rule:
                for item, w in zip(D["items"], weeks):
                    if w >= 0:
                        self.assertIn(w, [v[0] for v in item["weeks"]])

    def test_capacity_is_never_exceeded(self):
        for totals in D["patched_total"].values():
            for k, t in zip(D["capacity"], totals):
                self.assertLessEqual(t, 52 * k)


if __name__ == "__main__":
    unittest.main()
