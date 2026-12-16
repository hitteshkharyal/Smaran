import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Optional

import httpx

from app.models import OllamaStatus


def find_ollama_executable() -> Optional[str]:
    found = shutil.which("ollama")
    if found:
        return found

    if os.name == "nt":
        local_app = os.environ.get("LOCALAPPDATA", "")
        candidates = [
            Path(local_app) / "Programs" / "Ollama" / "ollama.exe",
            Path("C:/Program Files/Ollama/ollama.exe"),
        ]
        for c in candidates:
            if c.exists():
                return str(c)
    else:
        for p in ("/usr/local/bin/ollama", "/opt/homebrew/bin/ollama", "/usr/bin/ollama"):
            if Path(p).exists():
                return p
    return None


def fetch_ollama_models(base_url: str = "http://localhost:11434") -> tuple[bool, list[str]]:
    url = f"{base_url.rstrip('/')}/api/tags"
    try:
        with httpx.Client(timeout=2.5) as client:
            resp = client.get(url)
            resp.raise_for_status()
            data = resp.json()
            models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
            return True, models
    except Exception:
        return False, []


def get_ollama_status(base_url: str = "http://localhost:11434") -> OllamaStatus:
    exe = find_ollama_executable()
    running, models = fetch_ollama_models(base_url)
    installed = exe is not None or running

    if running:
        msg = (
            f"Ollama is running with {len(models)} model(s)."
            if models
            else "Ollama is running, but no models are pulled yet (run `ollama pull llama3.2`)."
        )
    elif installed:
        msg = "Ollama is installed locally and ready to be started."
    else:
        msg = "Ollama was not found on this machine. Install it from https://ollama.com/download."

    return OllamaStatus(
        installed=installed,
        running=running,
        auto_started=False,
        base_url=base_url,
        models=models,
        message=msg,
    )


def ensure_ollama_running(base_url: str = "http://localhost:11434") -> OllamaStatus:
    running, models = fetch_ollama_models(base_url)
    if running:
        return OllamaStatus(
            installed=True,
            running=True,
            auto_started=False,
            base_url=base_url,
            models=models,
            message=f"Connected to running Ollama ({len(models)} model(s) available).",
        )

    exe = find_ollama_executable()
    if not exe:
        return OllamaStatus(
            installed=False,
            running=False,
            auto_started=False,
            base_url=base_url,
            models=[],
            message="Ollama is not installed locally. Install it from https://ollama.com/download and pull a model (e.g. `ollama pull llama3.2`).",
        )

    # Start `ollama serve` in a detached background process
    try:
        kwargs: dict = {
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
            "stdin": subprocess.DEVNULL,
        }
        if os.name == "nt":
            kwargs["creationflags"] = (
                subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
            )
        else:
            kwargs["start_new_session"] = True

        subprocess.Popen([exe, "serve"], **kwargs)
    except Exception as exc:
        return OllamaStatus(
            installed=True,
            running=False,
            auto_started=False,
            base_url=base_url,
            models=[],
            message=f"Found Ollama at {exe}, but failed to start it automatically: {exc}",
        )

    # Poll for up to 10 seconds for the local server to come up
    for _ in range(20):
        time.sleep(0.5)
        running, models = fetch_ollama_models(base_url)
        if running:
            return OllamaStatus(
                installed=True,
                running=True,
                auto_started=True,
                base_url=base_url,
                models=models,
                message=(
                    f"Ollama started automatically and connected ({len(models)} model(s) ready)."
                    if models
                    else "Ollama started automatically, but no models are installed yet. Run `ollama pull llama3.2`."
                ),
            )

    return OllamaStatus(
        installed=True,
        running=False,
        auto_started=False,
        base_url=base_url,
        models=[],
        message="Started Ollama process, but http://localhost:11434 did not respond in time.",
    )
