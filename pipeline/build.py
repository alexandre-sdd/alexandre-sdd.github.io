"""Put data/results.json and the wording into one offline HTML file."""
import json
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent
D = json.loads((ROOT / "data" / "results.json").read_text())
A = json.loads((ROOT / "data" / "agent.json").read_text())
Q = A["summary"]
n, reach, cap = D["n"], D["reachable"], D["capacity"]
never = n - reach
hits = {r: [sum(v >= 0 for v in f) for f in fs] for r, fs in D["fixed"].items()}
at = lambda r, k: hits[r][cap.index(k)]
pct = lambda a, b: f"{100 * a / b:.0f}%"
between = never - D["listed_by_publication_day"]
# The wording below states these findings. Stop if new data changes them.
assert 0.49 < never / n < 0.53
assert at("both", 100) > at("epss", 100) > at("cvss", 100) and at("cvss", 400) > at("both", 400) > at("epss", 400)
START = "CVE-2026-58644"  # opens on a CVE listed between two Mondays
lo, hi = D["tie_range"]["cvss"][cap.index(100)]

assert Q["baseline_correct"] == 9 and [c["cve"][-5:] for c in A["cases"] if not c["baseline"]["ok"]] == ["88771", "23890", "94127"], "rewrite the score text"
solid = sum(len(c["runs"]) == 3 and all(r["ok"] for r in c["runs"]) for c in A["cases"])
MODEL = "Claude Opus 5.6"
assert Q["model"] == "claude-opus-5-6"
SCORETEXT = f"""<p>The rules fail on a renamed product, an unusual version number and a condition written in the advisory text. Two of those failures wrongly report “not affected”.</p>
<p>So I would run the rules first and give the agent what they cannot settle. I wrote these {Q['cases']} cases, so they show that the workflow holds together. They do not predict accuracy at a real company.</p>"""
assert solid == Q["cases"] and sum(k.startswith("INV") for k in A["records"]) == 19, "rewrite the agent headings"

text = {
    "H1": "Half of 2026’s exploited CVEs were listed before a Monday review could see them",
    "INTRO": f"I replayed 2026 one Monday at a time, using only the scores known that day. {n} CVEs were published and listed as exploited by CISA during the year. For {never} of them, the listing came first.",
    "H2CURVE": "No score wins at every capacity, and none breaks the ceiling",
    "PCURVE": f"At 100 fixes a week, EPSS reaches {at('epss', 100)} exploited CVEs in time, CVSS {at('cvss', 100)} and the two multiplied {at('both', 100)}. At 400, CVSS leads with {at('cvss', 400)}. The choice of score should follow the team’s capacity. No ranking gets past {reach}, because the other {never} were listed before their first Monday.",
    "AGENTINTRO": f"{Q['cases']} real CVEs from the red group, checked against an invented company. Replay a recorded run, open any record the agent used, then approve its draft or send it back.",
    "SCORES": f"<div><b>{solid}/{Q['cases']}</b><span>agent, in every run</span></div><div><b>{Q['baseline_correct']}/{Q['cases']}</b><span>script with fixed rules</span></div>",
    "SCORETEXT": SCORETEXT,
    "LIMITS": "".join(f"<dt>{a}</dt><dd>{b}</dd>" for a, b in [
        ("A daily review reaches more", f"Checking every day would raise the ceiling from {reach} to {D['reachable_daily']}. {D['listed_by_publication_day']} CVEs were listed on or before the day their NVD record appeared, so no review of published CVEs could come first."),
        ("The listing date is late", "CISA lists a CVE after exploitation is known. Attackers may have started earlier, so these counts favor the queue."),
        ("This is every CVE, not one company’s", f"The replay ranks {D['population']:,} CVEs. A real team owns a fraction of them and groups many into one patch. Read the weekly number as a share of the whole."),
        ("A fix is assumed to exist", "Some CVEs had no patch on the Monday they were picked. The replay still counts them as fixed."),
        ("The agent runs are recorded", f"The page replays saved runs of {MODEL} from January 1, 2027, and calls no model. The agent’s tools can read and draft. None of them can send a ticket, and a draft is refused if it cites a record the agent did not open. I wrote the expected answers before the first run."),
        ("Older CVEs are left out", f"CISA listed {D['kev_2026_total']} CVEs in 2026. The {D['kev_2026_total'] - n} that are missing here have an older ID or an earlier publication date."),
    ]),
    "METHOD": f"""<p>Every Monday at 13:00 UTC, the replay takes all CVE-2026 records published so far, removes those already fixed or listed, ranks the rest and fixes the top of the list. A CVE listed that same Monday counts as too late.</p>
<p>EPSS comes from the archived file of each Monday. Its model changed in June 2026, and the replay uses whichever version was live. CVSS is rebuilt from NVD’s change history, so a score added after a CVE was exploited never helps the earlier weeks. With year-end scores applied to every week, CVSS at 250 a week would appear to reach {at('hindsight', 250)} instead of {at('cvss', 250)}. NVD’s own v3 score comes first, then the vendor’s v3, then v4. A CVE with no score goes to the bottom.</p>
<p>Many CVEs share a CVSS score. Ties follow a fixed arbitrary order. Across 20 random orders, CVSS at 100 a week reaches between {lo} and {hi}, so its gap to EPSS at that capacity is small.</p>
<p>Records rejected by the end of the year are left out from the start, which slightly flatters every rule. Rule settings were not tuned on the results.</p>""",
}
D["start"] = START
G = json.loads((ROOT / "data" / "gate.json").read_text())
html = (HERE / "template.html").read_text().replace("/*FONT*/", (HERE / "font.css").read_text())
for k, v in text.items():
    html = html.replace(f"/*{k}*/", v)
html = html.replace("/*AGENT*/", json.dumps(A, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/"))
html = html.replace("/*GATE*/", json.dumps(G, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/"))
html = html.replace("/*DATA*/", json.dumps(D, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/"))
(ROOT / "index.html").write_text(html)
print(f"{len(html) / 1000:.0f} KB", {r: dict(zip(cap, h)) for r, h in hits.items()})
