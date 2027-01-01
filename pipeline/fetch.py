"""Download the public inputs into ../raw (about 700 MB of traffic, about 40 minutes).

NVD asks for at most 5 requests per 30 seconds without a key, which sets the pace.
"""
import csv, datetime as dt, gzip, io, json, lzma, threading, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import pandas as pd

RAW = Path(__file__).parent.parent / "raw"
KEV = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
NVD = "https://github.com/fkie-cad/nvd-json-data-feeds/releases/latest/download/CVE-2026.json.xz"
EPSS = "https://epss.empiricalsecurity.com/epss_scores-{}.csv.gz"
HISTORY = ("https://services.nvd.nist.gov/rest/json/cvehistory/2.0?changeStartDate={}T00:00:00.000Z"
           "&changeEndDate={}T00:00:00.000Z&resultsPerPage=5000&startIndex={}")
WINDOWS = [("2026-01-01", "2026-04-30"), ("2026-04-30", "2026-08-28"), ("2026-08-28", "2026-12-26"), ("2026-12-26", "2027-01-01")]


def get(url, tries=5):
    for n in range(tries):
        try:
            return urllib.request.urlopen(url, timeout=120).read()
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(10)


def epss():
    mondays = [dt.date(2026, 1, 5) + dt.timedelta(7 * i) for i in range(52)]
    def one(day):
        s = pd.read_csv(io.BytesIO(gzip.decompress(get(EPSS.format(day)))), comment="#", index_col=0).epss
        return s[s.index.str.startswith("CVE-2026")]
    with ThreadPoolExecutor(4) as pool:
        columns = dict(zip(map(pd.Timestamp, mondays), pool.map(one, mondays)))
    pd.DataFrame(columns).to_pickle(RAW / "epss.pkl")


def nvd():
    with open(RAW / "nvd-2026.csv", "w") as f:
        w = csv.writer(f)
        w.writerow(["cve", "published", "status"])
        for x in json.loads(lzma.decompress(get(NVD)))["cve_items"]:
            w.writerow([x["id"], x["published"], x["vulnStatus"]])


def history():
    """Every CVSS score added, changed or removed during 2026, with its timestamp.

    Pages are saved one by one in raw/history, so an interrupted run picks up where it stopped.
    Requests start 6.1 seconds apart. Two may overlap when NVD answers slowly.
    """
    pages = RAW / "history"
    pages.mkdir(exist_ok=True)
    clock, last = threading.Lock(), [0.0]

    def page(start, end, i):
        path = pages / f"{start}-{i:07d}.json"
        if path.exists():
            return json.loads(path.read_text())["total"]
        for n in range(8):
            with clock:
                time.sleep(max(0, 6.1 - (time.time() - last[0])))
                last[0] = time.time()
            try:
                got = json.loads(urllib.request.urlopen(HISTORY.format(start, end, i), timeout=90).read())
                break
            except Exception as e:
                print("retry", start, i, e, flush=True)
                time.sleep(6 * (n + 1))
        else:
            raise RuntimeError(f"NVD history page {start} {i} failed")
        rows = [[c["cveId"], c["created"], c["eventName"], c["sourceIdentifier"], d["action"], d["type"], d.get("oldValue", ""), d.get("newValue", "")]
                for c in (x["change"] for x in got["cveChanges"]) if c["cveId"].startswith("CVE-2026")
                for d in c.get("details", []) if d.get("type", "").startswith("CVSS V")]
        path.write_text(json.dumps({"total": got["totalResults"], "count": len(got["cveChanges"]), "rows": rows}))
        return got["totalResults"]

    for start, end in WINDOWS:
        total = page(start, end, 0)
        with ThreadPoolExecutor(2) as pool:
            list(pool.map(lambda i: page(start, end, i), range(5000, total, 5000)))
        saved = sum(json.loads(p.read_text())["count"] for p in pages.glob(f"{start}-*.json"))
        assert saved == total, (start, saved, total)
        print("window complete", start, total, flush=True)
    with open(RAW / "cvss-history.csv", "w") as f:
        w = csv.writer(f)
        w.writerow(["cve", "at", "event", "source", "action", "type", "old", "new"])
        for p in sorted(pages.glob("*.json")):
            w.writerows(json.loads(p.read_text())["rows"])


if __name__ == "__main__":
    RAW.mkdir(exist_ok=True)
    (RAW / "kev.json").write_bytes(get(KEV))
    nvd(); epss(); history()
