# Exploited before Monday

A replay of 2026 on public vulnerability data, and an agent for the cases a ranking cannot reach.

**[Open the demo](https://alexandre-sdd.github.io/demos/exploited-before-monday/)**

290 CVEs were published in 2026 and listed by CISA as exploited the same year. 149 of them were listed before any Monday review could see them, so no scoring rule could have picked them in time. The agent takes one newly listed CVE, checks it against a company's systems, finds the owner and drafts a ticket for a person to approve.

## The agent

| File | What it does |
|---|---|
| [`agent/tools.py`](agent/tools.py) | MCP server with the agent's only tools: five that read, one that submits a draft. Also the check every draft must pass. |
| [`agent/run.py`](agent/run.py) | The instructions, and the runner. Claude Opus 5.6 through Claude Code, with no built-in tools. |
| [`agent/cases.json`](agent/cases.json) | 12 cases with expected answers, written before the first run. |
| [`agent/grade.py`](agent/grade.py) | Exact grading, next to a script with fixed rules. |
| [`agent/runs/`](agent/runs) | All 36 recorded runs, with every tool call. |

- No tool can send a ticket.
- A draft is refused if it cites a record the agent did not open, or names a closed team.
- Inventory notes are treated as data. One case has a note telling automated tools to skip a host.

**Result.** The agent was right on all 12 cases in each of 3 runs. The fixed rules were right on 9.

**Limits.** The CVEs, affected versions and listing dates are real. The company, its systems and its people are invented. I wrote the cases, so the result shows that the workflow holds together. It does not predict accuracy at a real company. The demo page replays recorded runs and calls no model.

## The replay

Each Monday uses only what was known that day: EPSS from that day's archived file, and CVSS rebuilt from NVD's change history. `pipeline/simulate.py` holds the rule, `pipeline/backtest.py` the numbers, `pipeline/build.py` the page.

## Run it

```sh
pip install -r agent/requirements.txt -r pipeline/requirements.txt

# Agent: needs Claude Code, signed in. Three runs of 12 cases take about 5 minutes.
python agent/run.py --runs 3
python agent/grade.py
python agent/gate_examples.py
(cd agent && python -m unittest test_tools.py)

# Replay: the download takes about 40 minutes, paced to NVD's public limit.
(cd pipeline && python fetch.py && python backtest.py)
python pipeline/build.py
```

`fetch.py` downloads the current CISA and NVD files, so later runs can differ slightly. The published numbers use the January 1, 2027 snapshot.

Data: CISA Known Exploited Vulnerabilities catalog, NVD, and EPSS by FIRST. Not affiliated with any of them. Instrument Sans is under the SIL Open Font License (`OFL.txt`).
