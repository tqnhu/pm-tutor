"""The stores a test should run against. Firestore, the main store, needs its emulator:
FIRESTORE_EMULATOR_HOST=127.0.0.1:8799 (see the README)."""
import os
import urllib.request

from pm_tutor.store import FirestoreStore, MemoryStore, RedisStore

EMULATOR = os.environ.get("FIRESTORE_EMULATOR_HOST")
KINDS = ["memory", "redis"] + (["firestore"] if EMULATOR else [])


def make(kind):
    if kind == "memory":
        return MemoryStore()
    if kind == "redis":
        from tests.test_store import FakeRedis
        return RedisStore(FakeRedis())
    # the emulator keeps data between tests, so start each one empty
    urllib.request.urlopen(urllib.request.Request(
        f"http://{EMULATOR}/emulator/v1/projects/demo-test/databases/(default)/documents", method="DELETE"), timeout=10)
    return FirestoreStore("demo-test")
