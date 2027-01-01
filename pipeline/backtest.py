"""Replay 2026 week by week and write data/results.json. Run fetch.py first."""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import hashlib
import numpy as np
import pandas as pd
from cvss import CVSS3, CVSS4
from simulate import simulate, chances

RAW = Path(__file__).parent.parent / "raw"
OUT = Path(__file__).parent.parent / "data" / "results.json"
CAPACITY = [10, 25, 50, 100, 150, 250, 400, 600, 1000]
SEEDS = 20


def base_score(kind, vector, cache={}):
    key = (kind, vector)
    if key not in cache:
        try:
            if kind == "CVSS V4.0":
                cache[key] = float(CVSS4("CVSS:4.0/" + vector.removeprefix("CVSS:4.0/")).base_score)
            else:
                v = kind[-3:]
                cache[key] = float(CVSS3(f"CVSS:{v}/" + vector.removeprefix(f"CVSS:{v}/")).scores()[0])
        except Exception:
            cache[key] = np.nan
    return cache[key]


def cvss_as_of(history, index, cuts):
    """CVSS known at each cut: NVD's v3 score if it had one, else the vendor's v3, else v4."""
    out = np.full((len(index), len(cuts)), np.nan)
    at = {c: i for i, c in enumerate(index)}
    h = history[history.type.isin(["CVSS V3.1", "CVSS V3.0", "CVSS V4.0"])].sort_values("at", kind="stable")
    for cve, g in h.groupby("cve", sort=False):
        if cve not in at:
            continue
        live, steps = {}, []
        for t, source, action, kind, new in zip(g["at"].values, g.source, g.action, g.type, g.new):
            slot = (kind, source)
            if action == "Removed":
                live.pop(slot, None)
            elif isinstance(new, str) and new:
                live[slot] = base_score(kind, new)
            best = min(live, key=lambda s: (s[0] == "CVSS V4.0", s[1] != "nvd@nist.gov", s), default=None)
            steps.append((t, live[best] if best else np.nan))
        times = np.array([s[0] for s in steps])
        pos = np.searchsorted(times, cuts, side="right") - 1
        vals = np.array([s[1] for s in steps])
        out[at[cve]] = np.where(pos >= 0, vals[np.maximum(pos, 0)], np.nan)
    return out


def load():
    nvd = pd.read_csv(RAW / "nvd-2026.csv")
    nvd["published"] = pd.to_datetime(nvd.published, format="ISO8601")
    nvd = nvd[(nvd.published >= "2026-01-01") & (nvd.published < "2027-01-01")].set_index("cve")
    kev = pd.DataFrame(json.loads((RAW / "kev.json").read_text())["vulnerabilities"]).set_index("cveID")
    kev = kev[kev.dateAdded <= "2026-12-31"]
    # Rejected records leave the queue, as they would in practice, unless CISA listed them.
    nvd = nvd[(nvd.status != "Rejected") | nvd.index.isin(kev.index)]
    epss = pd.read_pickle(RAW / "epss.pkl")
    cuts = np.array([np.datetime64(d, "s") + np.timedelta64(13, "h") for d in epss.columns.values.astype("datetime64[D]")])
    hist = pd.read_csv(RAW / "cvss-history.csv", dtype=str)
    hist["at"] = pd.to_datetime(hist["at"], format="ISO8601")
    return nvd, kev, epss.reindex(nvd.index).values, cvss_as_of(hist, nvd.index, cuts.astype("datetime64[ns]")), cuts


def run_rule(scores, pub, listed, cuts, tie, hit):
    """Every capacity once in the fixed tie order, then 20 random tie orders at three capacities."""
    fixed, totals, spread = [], [], []
    for k in CAPACITY:
        f = simulate(scores, pub, listed, cuts, k, tie)
        fixed.append(f[hit].tolist())
        totals.append(int((f >= 0).sum()))
        runs = []
        if k in (100, 250, 1000):
            for seed in range(SEEDS):
                order = np.random.default_rng(seed).permutation(len(pub))
                runs.append(int((simulate(scores, pub, listed, cuts, k, order)[hit] >= 0).sum()))
        spread.append([min(runs), max(runs)] if runs else None)
    return fixed, totals, spread


def main():
    nvd, kev, epss, cvss, cuts = load()
    pub = nvd.published.values.astype("datetime64[s]")
    listed = kev.dateAdded.reindex(nvd.index).values
    listed = pd.to_datetime(listed).values.astype("datetime64[D]")
    hit = np.flatnonzero(~np.isnat(listed))
    seen = chances(pub[hit], listed[hit], cuts)
    lag = (listed[hit] - pub[hit].astype("datetime64[D]")).astype(int)
    # Equal scores are common in CVSS. A hash gives an arbitrary order that never changes between runs.
    tie = np.array([int(hashlib.sha256(c.encode()).hexdigest()[:12], 16) for c in nvd.index])
    # "hindsight" gives every week the CVSS known at the end of the year. It only measures how much that mistake flatters CVSS.
    rules = {"cvss": cvss, "epss": epss, "both": cvss * epss, "hindsight": np.repeat(cvss[:, -1:], len(cuts), axis=1)}
    with ProcessPoolExecutor(4) as pool:
        jobs = {name: pool.submit(run_rule, r, pub, listed, cuts, tie, hit) for name, r in rules.items()}
        done = {name: j.result() for name, j in jobs.items()}
    fixed, totals, spread = ({name: d[i] for name, d in done.items()} for i in range(3))
    daily = np.arange(np.datetime64("2026-01-01T13:00:00"), np.datetime64("2027-01-01T13:00:00"), np.timedelta64(1, "D"))
    daily_seen = int((chances(pub[hit], listed[hit], daily) > 0).sum())
    def num(x, d):
        return None if np.isnan(x) else round(float(x), d)
    items = []
    for n, i in enumerate(hit):
        c = nvd.index[i]; r = kev.loc[c]
        vis = [j for j in range(len(cuts)) if pub[i] <= cuts[j] and cuts[j].astype("datetime64[D]") < listed[i]]
        review = pub[i].astype("datetime64[D]") + np.timedelta64(13, "h")
        review += np.timedelta64(1, "D") * int(review < pub[i])
        while review.astype("datetime64[D]").astype(object).weekday():
            review += np.timedelta64(1, "D")
        items.append({"id": c, "first": str(review.astype("datetime64[D]")), "vendor": r.vendorProject, "product": r["product"], "name": r.vulnerabilityName,
                      "pub": str(pub[i].astype("datetime64[D]")), "listed": str(listed[i]), "due": r.dueDate, "lag": int(lag[n]),
                      "weeks": [[j, num(cvss[i, j], 1), num(epss[i, j], 4)] for j in vis]})
    res = {"cuts": [str(c.astype("datetime64[D]")) for c in cuts], "capacity": CAPACITY, "population": len(nvd),
           "kev_2026_total": int((kev.dateAdded >= "2026-01-01").sum()), "n": len(hit), "reachable": int((seen > 0).sum()),
           "reachable_daily": daily_seen, "listed_by_publication_day": int((lag <= 0).sum()), "fixed": fixed, "patched_total": totals, "tie_range": spread, "items": items}
    OUT.write_text(json.dumps(res, separators=(",", ":")))
    print({k: res[k] for k in ("population", "kev_2026_total", "n", "reachable", "reachable_daily", "listed_by_publication_day")})
    for name in rules:
        print(name, [(k, sum(x >= 0 for x in f), r) for k, f, r in zip(CAPACITY, fixed[name], spread[name])], totals[name])
    print("median lag", np.median(lag), "no CVSS at any visible cut", sum(all(w[1] is None for w in x["weeks"]) for x in items if x["weeks"]))


if __name__ == "__main__":
    main()
