from pm_tutor.analytics import BigQuerySink, WithAnalytics, maybe_wrap
from pm_tutor.store import MemoryStore


class FakeBQ:
    def __init__(self, fail=False):
        self.rows, self.fail = [], fail

    def insert_rows_json(self, table, rows):
        if self.fail:
            raise RuntimeError("down")
        self.rows += [(table, r) for r in rows]
        return []


def test_events_reach_store_and_bigquery_with_hashed_learner():
    bq = FakeBQ()
    s = WithAnalytics(MemoryStore(), BigQuerySink("p.d.t", bq))
    s.add_event("sam@example.com", "s1", "tool_call", {"name": "x"})
    assert s.events[("sam@example.com", "s1")][0]["kind"] == "tool_call"  # passthrough
    table, row = bq.rows[0]
    assert table == "p.d.t" and row["kind"] == "tool_call" and "sam" not in str(row)


def test_bigquery_failure_never_reaches_the_learner():
    s = WithAnalytics(MemoryStore(), BigQuerySink("p.d.t", FakeBQ(fail=True)))
    s.add_event("a", "s", "k", "c")
    assert len(s.events[("a", "s")]) == 1


def test_no_table_means_no_wrapper(monkeypatch):
    monkeypatch.delenv("PM_TUTOR_BQ_TABLE", raising=False)
    st = MemoryStore()
    assert maybe_wrap(st) is st
