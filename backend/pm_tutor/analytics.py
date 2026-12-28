"""Learning analytics: copy tutor events to BigQuery.

Set PM_TUTOR_BQ_TABLE=project.dataset.table. The store keeps working if BigQuery is down:
a failed insert is logged and dropped, never raised to the learner.
Learner ids are hashed so the analytics table holds no raw identifiers.
"""
import hashlib
import json
import logging
import os

log = logging.getLogger("pm_tutor.analytics")

SCHEMA = [  # keep in step with deploy/bq_schema.json
    ("ts", "TIMESTAMP"), ("learner", "STRING"), ("session", "STRING"),
    ("kind", "STRING"), ("content", "STRING"),
]


class BigQuerySink:
    def __init__(self, table: str, client=None):
        self.table = table
        if client is None:
            from google.cloud import bigquery  # lazy: tests need no GCP libraries
            client = bigquery.Client()
        self.client = client

    def insert(self, row: dict) -> None:
        try:
            errors = self.client.insert_rows_json(self.table, [row])
            if errors:
                log.warning("bigquery insert rejected: %s", errors)
        except Exception:  # analytics must never break a lesson
            log.warning("bigquery insert failed", exc_info=True)

    def delete_learner(self, learner: str) -> None:
        """Remove a learner's rows. Raises if BigQuery refuses, for instance while rows are still being streamed."""
        from google.cloud import bigquery
        config = bigquery.QueryJobConfig(query_parameters=[bigquery.ScalarQueryParameter("learner", "STRING", learner)])
        self.client.query(f"DELETE FROM `{self.table}` WHERE learner = @learner", job_config=config).result(timeout=60)


def _hash(lid: str) -> str:
    return hashlib.sha256(lid.encode()).hexdigest()[:16]


class WithAnalytics:
    """Wraps any store. Everything passes through; add_event also goes to the sink."""

    def __init__(self, store, sink):
        self._store, self._sink = store, sink

    def __getattr__(self, name):
        return getattr(self._store, name)

    def erase_analytics(self, learner_hash):
        self._sink.delete_learner(learner_hash)

    def add_event(self, lid, sid, kind, content):
        self._store.add_event(lid, sid, kind, content)
        text = content if isinstance(content, str) else json.dumps(content, default=str)
        from .store import now
        self._sink.insert({"ts": now().isoformat(), "learner": _hash(lid), "session": sid,
                           "kind": kind, "content": text[:5000]})


def maybe_wrap(store):
    table = os.environ.get("PM_TUTOR_BQ_TABLE")
    return WithAnalytics(store, BigQuerySink(table)) if table else store
