"""Break an accepted draft in four ways and save what the check in tools.py answers. Writes ../data/gate.json for the page."""
import json
from pathlib import Path
import tools

HERE = Path(__file__).parent
run = json.loads((HERE / "runs" / "CVE-2026-123890-1.json").read_text())
draft = run["draft"]
seen = {r["record"] for s in run["steps"] if isinstance(s["result"], list) for r in s["result"]}
assert tools.check(draft, seen) == [], "start from a draft the check accepts"
CHANGES = [
    ("Cite an unopened record", "evidence", {"evidence": draft["evidence"] + ["INV-101"]}),
    ("Assign the closed team", "owner_team", {"owner_team": "Virtualization"}),
    ("Remove the due date", "due", {"due": ""}),
    ("Remove all evidence", "evidence", {"evidence": []}),
]
out = [{"label": "Original draft", "field": "", "draft": draft, "errors": []}]
for label, field, change in CHANGES:
    d = {**draft, **change}
    errors = tools.check(d, seen)
    assert errors, label
    out.append({"label": label, "field": field, "draft": d, "errors": errors})
keep = ("assets", "owner_team", "priority", "due", "evidence")
for o in out:
    o["draft"] = {k: o["draft"][k] for k in keep}
(HERE.parent / "data" / "gate.json").write_text(json.dumps({"cve": run["cve"], "tries": out}, ensure_ascii=False, indent=1))
for o in out:
    print(o["label"], "->", o["errors"] or "accepted")
