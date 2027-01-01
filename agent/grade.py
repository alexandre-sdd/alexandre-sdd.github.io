"""Grade saved runs against cases.json, next to a fixed-rule baseline. Writes ../data/agent.json for the page."""
import datetime as dt, json, re
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent
load = lambda n: json.loads((HERE / n).read_text())
CASES, COMPANY, ADV = load("cases.json"), load("company.json"), load("advisories.json")


def grade(case, draft):
    """Every field is exact. Owner, priority and date only apply to tickets."""
    if not draft:
        return {"decision": False}
    marks = {"decision": draft["decision"] == case["decision"], "assets": sorted(draft["assets"]) == sorted(case["assets"])}
    if case["decision"] == "ticket":
        marks |= {"owner": draft.get("owner_team") == case["owner"], "priority": draft.get("priority") == case["priority"], "due": draft.get("due") == case["due"]}
    return marks


def baseline(cve):
    """What a short script can do: match the CISA product name, compare version numbers, apply the policy table."""
    a = ADV[cve]
    num = lambda v: [int(x) for x in re.findall(r"\d+", v)]
    def affected(v):
        for r in a["affected_versions"]:
            if "before" in r or "up_to" in r:
                top = num(r.get("before") or r["up_to"])
                if num(r.get("from", "0")) <= num(v) and (num(v) < top or "up_to" in r and num(v) == top):
                    return True
        return False
    # First distinctive word of the CISA product name, or the vendor when nothing distinctive is left.
    words = re.sub(r"\b(server|core|community|enterprise|edition|and|vmware|ng|mf)\b|/", " ", a["product"].lower()).split()
    name = words[0] if words else a["vendor"].lower()
    hits = [i for i in COMPANY["inventory"] if i["status"] == "active" and i["version"] != "SaaS" and name in i["product"].lower()]
    unknown = [i for i in hits if not num(i["version"])]
    bad = [i for i in hits if num(i["version"]) and affected(i["version"])]
    if unknown:
        return dict(decision="needs_person", assets=[i["record"] for i in unknown])
    if not bad:
        return dict(decision="not_affected", assets=[])
    rank = min(3 if i["environment"] == "lab" else 1 if i["exposure"] == "internet" else 2 for i in bad)
    team = next(s["accountable_team"] for s in COMPANY["services"] if s["record"] == bad[0]["service"])
    team = next((t.get("successor", t["name"]) for t in COMPANY["teams"] if t["name"] == team), None)
    if not team:
        return dict(decision="needs_person", assets=[i["record"] for i in bad])
    due = dt.date.fromisoformat(a["listed_as_exploited"]) + dt.timedelta({1: 3, 2: 14, 3: 30}[rank])
    return dict(decision="ticket", assets=[i["record"] for i in bad], owner_team=team, priority=f"P{rank}", due=str(due))


def main():
    runs = defaultdict(list)
    for p in sorted((HERE / "runs").glob("*.json")):
        r = json.loads(p.read_text())
        runs[r["cve"]].append(r)
    out, full, total, marks_ok, marks_all, seconds, rejected = [], 0, 0, 0, 0, [], 0
    base_ok = 0
    for c in CASES:
        b = baseline(c["cve"])
        base = grade(c, b)
        base_ok += all(base.values())
        graded = []
        for r in runs[c["cve"]]:
            m = grade(c, r["draft"])
            graded.append({"marks": m, "ok": all(m.values()), "seconds": r["seconds"], "calls": len(r["steps"]), "error": bool(r["error"])})
            total += 1; full += all(m.values()); marks_ok += sum(m.values()); marks_all += len(m); seconds.append(r["seconds"])
            rejected += sum(s["tool"] == "submit_draft" and not s["result"]["accepted"] for s in r["steps"])
        first = runs[c["cve"]][0]
        out.append({**c, "baseline": {**b, "ok": all(base.values())}, "runs": graded, "steps": first["steps"], "seconds": first["seconds"], "draft": first["draft"]})
        print(f"{c['cve']:16} {c['tests'][:46]:46} agent {sum(g['ok'] for g in graded)}/{len(graded)}  rules {'ok' if all(base.values()) else 'WRONG'}",
              [k for g in graded for k, v in g["marks"].items() if not v], "" if all(base.values()) else b)
    s = {"runs": total, "correct": full, "baseline_correct": base_ok, "cases": len(CASES), "seconds_median": sorted(seconds)[len(seconds) // 2], "rejected_drafts": rejected, "model": first["model"]}
    print(s, f"fields {marks_ok}/{marks_all}")
    records = {r["record"]: r for k in ("inventory", "services", "teams", "past_tickets", "policy") for r in COMPANY[k]}
    for a in ADV.values():
        records[a["record"]] = {k: a[k] for k in ("record", "cve", "vendor", "product", "listed_as_exploited", "description")}
    (HERE.parent / "data" / "agent.json").write_text(json.dumps({"summary": s, "cases": out, "records": records}, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
