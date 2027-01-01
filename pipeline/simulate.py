"""The weekly patch queue, with no data loading. Everything here is covered by test_simulate.py."""
import numpy as np


def simulate(scores, published, listed, cuts, capacity, tie):
    """Fix the `capacity` highest-scoring open CVEs at every cut.

    scores     (n CVEs, n cuts) score known at that cut, NaN when there was none
    published  (n,) datetime64, when the CVE record appeared
    listed     (n,) datetime64[D], day CISA listed it as exploited, NaT if never
    cuts       (n cuts,) datetime64, the weekly decision times
    tie        (n,) fixed order for equal scores, lower goes first

    Returns the cut index at which each CVE was fixed, -1 if it never was.
    A CVE listed on the day of a cut counts as already listed.
    """
    fixed = np.full(len(published), -1)
    for j, cut in enumerate(cuts):
        already_listed = ~np.isnat(listed) & (listed <= cut.astype("datetime64[D]"))
        open_ = np.flatnonzero((published <= cut) & (fixed < 0) & ~already_listed)
        value = np.nan_to_num(scores[open_, j], nan=-1.0)
        order = np.lexsort((tie[open_], -value))
        fixed[open_[order[:capacity]]] = j
    return fixed


def chances(published, listed, cuts):
    """How many weekly reviews each CVE was visible in before it was listed."""
    days = cuts.astype("datetime64[D]")
    seen = published[:, None] <= cuts[None, :]
    return (seen & (days[None, :] < listed[:, None])).sum(axis=1)
