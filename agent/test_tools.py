import unittest
import tools

OK = dict(decision="ticket", assets=["INV-101"], evidence=["ADV-58644"], reason="r", action="patch", owner_team="Network Edge", priority="P1", due="2026-07-19")
SEEN = {"INV-101", "ADV-58644"}


class Gate(unittest.TestCase):
    def bad(self, text, seen=SEEN, **change):
        self.assertTrue(any(text in e for e in tools.check({**OK, **change}, seen)), tools.check({**OK, **change}, seen))

    def test_valid(self): self.assertEqual(tools.check(OK, SEEN), [])
    def test_unread_evidence(self): self.bad("Not returned", evidence=["POL-2"])
    def test_unread_asset(self): self.bad("Not returned", assets=["INV-999"])
    def test_closed_team(self): self.bad("not an active team", owner_team="Virtualization")
    def test_missing_due(self): self.bad("due is required", due="")
    def test_bad_date(self): self.bad("YYYY-MM-DD", due="July 19")
    def test_question_needed(self): self.bad("requires the asset", decision="needs_person", action="")
    def test_no_send_tool(self):
        import asyncio
        names = {t.name for t in asyncio.run(tools.server.list_tools())}
        self.assertEqual(names, {"get_advisory", "search_inventory", "get_service", "search_tickets", "get_policy", "submit_draft"})


if __name__ == "__main__":
    unittest.main()
