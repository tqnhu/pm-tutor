"""Command-line tutor.

  python -m pm_tutor.main --learner me                 # in-memory store
  python -m pm_tutor.main --learner me --store firestore
"""
import argparse
import os

from .llm import AnthropicLLM
from .loop import Tutor
from .store import FirestoreStore, MemoryStore


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--learner", default="me")
    p.add_argument("--store", choices=["memory", "firestore"], default="memory")
    args = p.parse_args()

    store = (FirestoreStore(os.environ.get("GOOGLE_CLOUD_PROJECT"))
             if args.store == "firestore" else MemoryStore())
    tutor = Tutor(AnthropicLLM(), store, args.learner)
    print("PM tutor. Type 'start' to begin, '/quit' to end the session.\n")
    try:
        while True:
            text = input("you> ").strip()
            if not text:
                continue
            if text == "/quit":
                break
            print("\ntutor>", tutor.turn(text), "\n")
    except (EOFError, KeyboardInterrupt):
        print()
    finally:
        tutor.end()


if __name__ == "__main__":
    main()
