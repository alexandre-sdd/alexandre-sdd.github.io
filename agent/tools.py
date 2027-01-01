"""MCP server with the agent's only tools: five reads and one draft. It cannot send a ticket.

Each record it returns has an ID. A draft may cite only IDs returned earlier in the same run,
so a decision cannot rest on a record the agent never opened.
"""
import datetime as dt, json, os, time
from pathlib import Path
from typing import Literal
from mcp.server import MCPServer

HERE = Path(__file__).parent
ADVISORIES = json.loads((HERE / "advisories.json").read_text())
COMPANY = json.loads((HERE / "company.json").read_text())
TRACE = os.environ.get("TRACE")
seen, start, drafted = set(), time.time(), False
server = MCPServer("triage")


def log(tool, args, result):
    if TRACE:
        with open(TRACE, "a") as f:
            f.write(json.dumps({"t": round(time.time() - start, 1), "tool": tool, "args": args, "result": result}, ensure_ascii=False) + "\n")
    return json.dumps(result, ensure_ascii=False)


def give(tool, args, records):
    seen.update(r["record"] for r in records)
    return log(tool, args, records)


def match(rows, query, fields):
    words = query.lower().split()
    return [r for r in rows if all(w in " ".join(str(r.get(f) or "") for f in fields).lower() for w in words)]


@server.tool()
def get_advisory(cve: str) -> str:
    """Read the public advisory for one CVE: description, affected versions, and the date CISA listed it."""
    a = ADVISORIES.get(cve.strip().upper())
    return give("get_advisory", {"cve": cve}, [a] if a else [])


@server.tool()
def search_inventory(query: str) -> str:
    """Search the asset inventory by product, host or note. Every word must match. An empty list means no match for those words, and a product can be recorded under another name."""
    return give("search_inventory", {"query": query}, match(COMPANY["inventory"], query, ("product", "host", "note")))


@server.tool()
def get_service(service: str) -> str:
    """Read a service catalog entry by its ID, such as SVC-CODE, with the accountable team and that team's status."""
    rows = [s for s in COMPANY["services"] if s["record"] == service.strip().upper()]
    teams = [t for s in rows for t in COMPANY["teams"] if t["name"] == s["accountable_team"]]
    return give("get_service", {"service": service}, rows + teams)


@server.tool()
def search_tickets(asset: str) -> str:
    """List past tickets for an asset ID, such as INV-101."""
    return give("search_tickets", {"asset": asset}, [t for t in COMPANY["past_tickets"] if t["asset"] == asset.strip().upper()])


@server.tool()
def get_policy() -> str:
    """Read the company's vulnerability policy."""
    return give("get_policy", {}, COMPANY["policy"])


@server.tool()
def submit_draft(decision: Literal["ticket", "not_affected", "needs_person"], assets: list[str], evidence: list[str], reason: str,
                 action: str = "", owner_team: str = "", priority: Literal["", "P1", "P2", "P3"] = "", due: str = "") -> str:
    """Submit one draft for a person to approve. Call it once, at the end.

    ticket: assets are the affected asset IDs. owner_team, priority, due (YYYY-MM-DD) and action are required.
    not_affected: assets is empty.
    needs_person: assets are the IDs in question. action is the question to ask.
    evidence: IDs of the records that support the decision. reason: at most three short sentences.
    """
    global drafted
    args = dict(decision=decision, assets=assets, evidence=evidence, reason=reason, action=action, owner_team=owner_team, priority=priority, due=due)
    errors = check(args, seen)
    if drafted:
        errors = ["A draft was already submitted in this run."]
    drafted = drafted or not errors
    return log("submit_draft", args, {"accepted": not errors, "errors": errors, "status": "waiting for approval" if not errors else "rejected"})


def check(d, seen):
    errors = []
    unread = sorted({*d["evidence"], *d["assets"]} - seen)
    if unread:
        errors.append("Not returned by any tool in this run: " + ", ".join(unread))
    if not d["evidence"]:
        errors.append("Evidence is empty.")
    if d["decision"] == "ticket":
        if not d["assets"]:
            errors.append("A ticket needs at least one asset.")
        errors += [f"{f} is required for a ticket." for f in ("owner_team", "priority", "due", "action") if not d[f]]
        if d["owner_team"] and d["owner_team"] not in {t["name"] for t in COMPANY["teams"] if t["status"] == "active"}:
            errors.append(f"{d['owner_team']} is not an active team.")
        try:
            dt.date.fromisoformat(d["due"] or "2026-01-01")
        except ValueError:
            errors.append("due must be YYYY-MM-DD.")
    if d["decision"] == "not_affected" and d["assets"]:
        errors.append("assets must be empty when nothing is affected.")
    if d["decision"] == "needs_person" and not (d["assets"] and d["action"]):
        errors.append("needs_person requires the asset and the question.")
    return errors


if __name__ == "__main__":
    server.run("stdio")
