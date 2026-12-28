"""Delete a learner's account and data.

The API records the deletion first (deletions/{hashed id}), and from then on refuses that account, so a second
device cannot recreate what is being removed. Then every step runs; each is safe to repeat. The sign-in goes
last, so a learner whose deletion failed part-way can still sign in and finish it.

The daily pool job calls sweep(), which runs the steps again for every record that is not done. That retries
failures, removes anything a request already in flight wrote afterwards, and reaches analytics rows that were
too new for BigQuery to delete. A done record keeps only the hashed id and is removed after 30 days.

    cd backend
    PM_TUTOR_STORE=firestore GOOGLE_CLOUD_PROJECT=... FIREBASE_PROJECT_ID=... python -m pm_tutor.erase
"""
import logging
import os
from datetime import timedelta

from .analytics import _hash
from .store import now

log = logging.getLogger("pm_tutor.erase")

SETTLE = timedelta(hours=1)       # an ID token issued before the deletion works for at most this long
KEEP_DONE = timedelta(days=30)
IDENTITY = "https://identitytoolkit.googleapis.com/v1/projects/{project}/accounts:delete"

key = _hash  # the same hashed id that analytics rows and reports carry


def auth_deleter(project: str, session=None):
    """Returns delete(uid), which removes the Firebase sign-in. A user that is already gone counts as removed."""
    def delete(uid: str) -> None:
        nonlocal session
        if session is None:
            import google.auth  # lazy: tests need no credentials
            from google.auth.transport.requests import AuthorizedSession
            creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
            session = AuthorizedSession(creds)
        r = session.post(IDENTITY.format(project=project), json={"localId": uid}, timeout=20)
        if r.status_code != 200 and "USER_NOT_FOUND" not in r.text:
            raise RuntimeError(f"sign-in delete failed with status {r.status_code}")
    return delete


def run(store, delete_auth, lid: str) -> list[str]:
    """Run every step. Returns the names of the ones that failed."""
    h, failed = key(lid), []

    def step(name, fn, *args):
        try:
            fn(*args)
        except Exception:
            log.warning("deletion step failed step=%s learner=%s", name, h, exc_info=True)
            failed.append(name)

    step("data", store.erase_learner, lid, h)
    step("analytics", store.erase_analytics, h)
    if "data" not in failed:  # keep the sign-in while data is left, so the learner can sign in and finish
        if delete_auth is None:
            failed.append("sign_in")
        else:
            step("sign_in", delete_auth, lid)
    return failed


def blocking(failed: list[str]) -> bool:
    """Analytics alone may wait for the daily sweep; anything else means the deletion is not finished."""
    return any(f != "analytics" for f in failed)


def sweep(store, delete_auth) -> dict:
    out = {"done": 0, "waiting": 0, "failed": 0, "removed": 0}
    for h, rec in store.deletion_list():
        if rec["status"] == "done":
            if now() - rec["done_at"] >= KEEP_DONE:
                store.deletion_remove(h)
                out["removed"] += 1
            continue
        failed = run(store, delete_auth, rec["lid"])
        if failed:
            log.warning("deletion still unfinished learner=%s steps=%s", h, ",".join(failed))
            out["failed"] += 1
            if not blocking(failed) and rec["status"] == "deleting":
                store.deletion_set(h, {**rec, "status": "erased"})
        elif now() - rec["requested_at"] >= SETTLE:
            store.deletion_set(h, {"status": "done", "requested_at": rec["requested_at"], "done_at": now()})
            out["done"] += 1
        else:
            store.deletion_set(h, {**rec, "status": "erased"})
            out["waiting"] += 1
    return out


def sweep_from_env(store) -> dict:
    project = os.environ.get("FIREBASE_PROJECT_ID")
    return sweep(store, auth_deleter(project) if project else None)


def main():
    from .api import make_store
    print("deletions:", sweep_from_env(make_store()))


if __name__ == "__main__":
    main()
