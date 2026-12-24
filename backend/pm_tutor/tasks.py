"""Queue pool top-ups in Cloud Tasks, so the next case is written before a learner asks for it.

Off unless PM_TUTOR_TASKS_QUEUE (projects/P/locations/R/queues/Q), PM_TUTOR_TASKS_URL (this service's
https address) and PM_TUTOR_TASKS_SA (the service account the queue signs its requests as) are all set.
"""
import json
import logging
import os
import time

log = logging.getLogger("pm_tutor.tasks")

PATH = "/api/tasks/pool"
TARGET = 10       # verified cases wanted per type and difficulty
CAP = 30          # never top a bucket up past this, however many cases a learner has seen
DEDUP_SECONDS = 600


class CloudTasks:
    def __init__(self, queue: str, url: str, service_account: str, client=None):
        self.queue, self.url, self.service_account = queue, url.rstrip("/"), service_account
        self._client = client

    def client(self):
        if self._client is None:
            from google.cloud import tasks_v2  # lazy: tests need no GCP libraries
            self._client = tasks_v2.CloudTasksClient()
        return self._client

    def enqueue(self, kind: str, difficulty: str, have: int) -> None:
        """Ask for one more case. The name makes repeat requests within a few minutes one task."""
        name = f"{self.queue}/tasks/{kind}-{difficulty}-{have}-{int(time.time()) // DEDUP_SECONDS}"
        task = {"name": name, "http_request": {
            "http_method": "POST", "url": self.url + PATH,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({"kind": kind, "difficulty": difficulty, "have": have}).encode(),
            "oidc_token": {"service_account_email": self.service_account, "audience": self.url}}}
        self.client().create_task(request={"parent": self.queue, "task": task}, timeout=5)

    def verify(self, token: str) -> None:
        """Raise unless this is an identity token the queue's service account signed for this service."""
        from google.auth.transport import requests as greq
        from google.oauth2 import id_token
        claims = id_token.verify_oauth2_token(token, greq.Request(), audience=self.url)
        if claims.get("email") != self.service_account or not claims.get("email_verified"):
            raise ValueError("token is for another account")


def make_queue():
    values = [os.environ.get(k) for k in ("PM_TUTOR_TASKS_QUEUE", "PM_TUTOR_TASKS_URL", "PM_TUTOR_TASKS_SA")]
    return CloudTasks(*values) if all(values) else None


def request_top_up(queue, store, lid: str, kind: str, difficulty: str) -> None:
    """After a case is handed out: queue one more if the bucket is short or this learner has used it up.
    Never raises, because the learner already has their case."""
    try:
        have = store.pool_count(kind, difficulty)
        if have < CAP and (have < TARGET or not store.pool_has_unseen(lid, kind, difficulty)):
            queue.enqueue(kind, difficulty, have)
    except Exception as e:
        if type(e).__name__ != "AlreadyExists":  # the same top-up is already queued
            log.warning("could not queue a pool top-up", exc_info=True)
