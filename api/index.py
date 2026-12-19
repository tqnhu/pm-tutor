"""Vercel entry point: serves the FastAPI app from backend/ under /api."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from pm_tutor.api import app  # noqa: E402,F401
