"""
Combined entry point for Hugging Face Spaces deployment.

Mounts the mock server at /mock and serves the built React frontend as static
files at /. No database or AWS credentials required.

Run locally to test before pushing:
    uvicorn backend.hf_app:app --host 0.0.0.0 --port 7860

HF Spaces Dockerfile CMD:
    uvicorn backend.hf_app:app --host 0.0.0.0 --port 7860
"""
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from backend.mock_server import app as mock_app

app = FastAPI(title="DriftWatch")

# Mock API — all /mock/* calls go to the standalone mock server
app.mount("/mock", mock_app)

# React SPA — anything else is served from the built frontend
# html=True enables SPA fallback: unknown paths return index.html
app.mount("/", StaticFiles(directory="frontend/dist", html=True), name="static")
