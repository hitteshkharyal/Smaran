import json
from typing import Any, Optional
import httpx

from app.config import settings


def resolve_provider(user_cfg: Optional[dict[str, Any]] = None) -> str:
    if user_cfg:
        pref = (user_cfg.get("llm_provider") or "fallback").lower()
        if pref == "ollama":
            return "ollama"
        if pref == "openai" and user_cfg.get("openai_api_key"):
            return "openai"
        if pref == "gemini" and user_cfg.get("gemini_api_key"):
            return "gemini"
        if pref == "auto":
            if user_cfg.get("openai_api_key"):
                return "openai"
            if user_cfg.get("gemini_api_key"):
                return "gemini"
        return "fallback"

    pref = (settings.llm_provider or "auto").lower()
    if pref == "fallback":
        return "fallback"
    if pref == "openai" and settings.openai_api_key:
        return "openai"
    if pref == "gemini" and settings.gemini_api_key:
        return "gemini"
    if pref == "auto":
        if settings.openai_api_key:
            return "openai"
        if settings.gemini_api_key:
            return "gemini"
    return "fallback"


def complete_json(
    system_prompt: str, user_prompt: str, user_cfg: Optional[dict[str, Any]] = None
) -> Optional[dict[str, Any]]:
    provider = resolve_provider(user_cfg)

    if provider == "ollama":
        try:
            base_url = (user_cfg or {}).get("ollama_base_url") or "http://localhost:11434"
            model = (user_cfg or {}).get("ollama_model") or "llama3.2"
            url = f"{base_url.rstrip('/')}/api/chat"
            payload = {
                "model": model,
                "stream": False,
                "format": "json",
                "options": {"temperature": 0.1},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                content = resp.json()["message"]["content"]
                return json.loads(content)
        except Exception:
            return None

    if provider == "openai":
        api_key = (user_cfg or {}).get("openai_api_key") or settings.openai_api_key
        model = (user_cfg or {}).get("openai_model") or settings.openai_model
        try:
            url = f"{settings.openai_base_url.rstrip('/')}/chat/completions"
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
            payload = {
                "model": model,
                "temperature": 0.1,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(url, headers=headers, json=payload)
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
                return json.loads(content)
        except Exception:
            return None

    if provider == "gemini":
        api_key = (user_cfg or {}).get("gemini_api_key") or settings.gemini_api_key
        model = (user_cfg or {}).get("gemini_model") or settings.gemini_model
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model}:generateContent?key={api_key}"
            )
            payload = {
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {
                    "temperature": 0.1,
                    "responseMimeType": "application/json",
                },
            }
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                return json.loads(text)
        except Exception:
            return None

    return None


def complete_text(
    system_prompt: str, user_prompt: str, user_cfg: Optional[dict[str, Any]] = None
) -> Optional[str]:
    provider = resolve_provider(user_cfg)

    if provider == "ollama":
        try:
            base_url = (user_cfg or {}).get("ollama_base_url") or "http://localhost:11434"
            model = (user_cfg or {}).get("ollama_model") or "llama3.2"
            url = f"{base_url.rstrip('/')}/api/chat"
            payload = {
                "model": model,
                "stream": False,
                "options": {"temperature": 0.3},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                return resp.json()["message"]["content"].strip()
        except Exception:
            return None

    if provider == "openai":
        api_key = (user_cfg or {}).get("openai_api_key") or settings.openai_api_key
        model = (user_cfg or {}).get("openai_model") or settings.openai_model
        try:
            url = f"{settings.openai_base_url.rstrip('/')}/chat/completions"
            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            }
            payload = {
                "model": model,
                "temperature": 0.3,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(url, headers=headers, json=payload)
                resp.raise_for_status()
                return resp.json()["choices"][0]["message"]["content"].strip()
        except Exception:
            return None

    if provider == "gemini":
        api_key = (user_cfg or {}).get("gemini_api_key") or settings.gemini_api_key
        model = (user_cfg or {}).get("gemini_model") or settings.gemini_model
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model}:generateContent?key={api_key}"
            )
            payload = {
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {"temperature": 0.3},
            }
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
                return data["candidates"][0]["content"]["parts"][0]["text"].strip()
        except Exception:
            return None

    return None
