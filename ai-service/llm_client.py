"""
Universal OpenAI-Compatible Local/Remote LLM Client for DietAI (/ai-service).

Works out-of-the-box with:
  - LM Studio:  BASE_API_URL=http://127.0.0.1:1234/v1
  - Ollama:     BASE_API_URL=http://127.0.0.1:11434/v1
  - vLLM / llama.cpp / OpenRouter / OpenAI: any OpenAI-compatible /v1 endpoint

Automatically loads `.env`, normalizes trailing `/v1`, auto-discovers loaded models
from `GET /v1/models` when CHAT_MODEL/VISION_MODEL is empty or 'auto', and strips
`<think>...</think>` reasoning tags.
"""

import json
import os
import re
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import httpx
from dotenv import load_dotenv

load_dotenv()

_THINK_RE = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)


def normalize_base_api_url(raw: Optional[str]) -> str:
    url = (raw or "").strip().rstrip("/")
    if not url:
        return "http://127.0.0.1:1234/v1"
    # Only auto-append /v1 when the user provided a bare host (e.g. http://127.0.0.1:1234).
    # Preserve explicit external paths like /v1, /api/v1, /v1beta/openai, /openai/v1.
    parsed = urlparse(url)
    if parsed.path in ("", "/"):
        return f"{url}/v1"
    return url


def get_base_api_url() -> str:
    raw = (
        os.getenv("BASE_API_URL")
        or os.getenv("API_URL")
        or os.getenv("LLM_BASE_URL")
        or os.getenv("OLLAMA_HOST")
        or "http://127.0.0.1:1234/v1"
    )
    return normalize_base_api_url(raw)


def get_api_key() -> Optional[str]:
    key = os.getenv("API_KEY") or os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY")
    return key.strip() if key and key.strip() else None


def get_configured_chat_model() -> str:
    return (
        os.getenv("CHAT_MODEL")
        or os.getenv("LLM_MODEL")
        or os.getenv("OLLAMA_CHAT_MODEL")
        or os.getenv("OLLAMA_MODEL")
        or ""
    ).strip()


def get_configured_vision_model() -> str:
    return (
        os.getenv("VISION_MODEL")
        or os.getenv("OLLAMA_VISION_MODEL")
        or get_configured_chat_model()
    ).strip()


def strip_think_tags(text: str) -> str:
    return _THINK_RE.sub("", text or "").strip()


def _build_headers(api_key: Optional[str]) -> Dict[str, str]:
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return headers


async def list_loaded_models(base_api_url: Optional[str] = None, timeout: float = 4.0) -> Tuple[bool, List[str]]:
    url = f"{normalize_base_api_url(base_api_url or get_base_api_url())}/models"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.get(url, headers=_build_headers(get_api_key()))
            if resp.status_code != 200:
                return False, []
            data = resp.json()
            raw_list = data.get("data") if isinstance(data, dict) else []
            models = [str(m["id"]) for m in (raw_list or []) if isinstance(m, dict) and m.get("id")]
            return True, models
    except Exception:
        return False, []


def list_loaded_models_sync(base_api_url: Optional[str] = None, timeout: float = 4.0) -> Tuple[bool, List[str]]:
    url = f"{normalize_base_api_url(base_api_url or get_base_api_url())}/models"
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.get(url, headers=_build_headers(get_api_key()))
            if resp.status_code != 200:
                return False, []
            data = resp.json()
            raw_list = data.get("data") if isinstance(data, dict) else []
            models = [str(m["id"]) for m in (raw_list or []) if isinstance(m, dict) and m.get("id")]
            return True, models
    except Exception:
        return False, []


async def resolve_model_async(preferred: str, base_api_url: Optional[str] = None) -> str:
    pref = (preferred or "").strip()
    ok, models = await list_loaded_models(base_api_url)
    if pref and pref.lower() != "auto":
        if not ok or not models or pref in models or any(m.startswith(pref) for m in models):
            return pref
        return models[0]
    if models:
        return models[0]
    return pref or "local-model"


def resolve_model_sync(preferred: str, base_api_url: Optional[str] = None) -> str:
    pref = (preferred or "").strip()
    ok, models = list_loaded_models_sync(base_api_url)
    if pref and pref.lower() != "auto":
        if not ok or not models or pref in models or any(m.startswith(pref) for m in models):
            return pref
        return models[0]
    if models:
        return models[0]
    return pref or "local-model"


def _extract_choice_content(data: Dict[str, Any]) -> str:
    choices = data.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        raise RuntimeError("LLM server returned empty choices")
    msg = choices[0].get("message") or {}
    content = strip_think_tags(str(msg.get("content") or ""))
    if content:
        return content
    # Fallback if a thinking model spent tokens in reasoning_content
    reasoning = strip_think_tags(str(msg.get("reasoning_content") or ""))
    if reasoning:
        return reasoning
    raise RuntimeError("LLM server returned empty message content")


async def chat_completion_async(
    messages: List[Dict[str, Any]],
    *,
    model: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 512,
    timeout: float = 120.0,
) -> Tuple[str, str]:
    base_url = get_base_api_url()
    active_model = await resolve_model_async(model or get_configured_chat_model(), base_url)
    endpoint = f"{base_url}/chat/completions"
    headers = _build_headers(get_api_key())

    payload: Dict[str, Any] = {
        "model": active_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": False,
        "chat_template_kwargs": {"enable_thinking": False},
    }

    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(endpoint, headers=headers, json=payload)
        if resp.status_code in (400, 422):
            # Retry without chat_template_kwargs for strict OpenAI-compatible servers
            payload.pop("chat_template_kwargs", None)
            resp = await client.post(endpoint, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    return _extract_choice_content(data), str(data.get("model") or active_model)


async def chat_completion_stream_async(
    messages: List[Dict[str, Any]],
    *,
    model: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 512,
    timeout: float = 120.0,
) -> AsyncIterator[Tuple[str, str]]:
    """
    Streams token deltas `(delta_text, model_name)` from LM Studio / Ollama / OpenAI-compatible
    `POST /v1/chat/completions` with `stream=True`, suppressing any `<think>...</think>` sections.
    """
    base_url = get_base_api_url()
    active_model = await resolve_model_async(model or get_configured_chat_model(), base_url)
    endpoint = f"{base_url}/chat/completions"
    headers = _build_headers(get_api_key())

    payload: Dict[str, Any] = {
        "model": active_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
        "chat_template_kwargs": {"enable_thinking": False},
    }

    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=10.0)) as client:
        for attempt in range(2):
            async with client.stream("POST", endpoint, headers=headers, json=payload) as resp:
                if resp.status_code in (400, 422) and attempt == 0 and "chat_template_kwargs" in payload:
                    payload.pop("chat_template_kwargs", None)
                    continue
                resp.raise_for_status()

                in_think = False
                used_model = active_model
                async for line in resp.aiter_lines():
                    if not line:
                        continue
                    stripped = line.strip()
                    if not stripped.startswith("data:"):
                        continue
                    data_str = stripped[5:].strip()
                    if not data_str or data_str == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data_str)
                    except ValueError:
                        continue
                    if isinstance(chunk, dict) and chunk.get("model"):
                        used_model = str(chunk["model"])
                    choices = chunk.get("choices") or []
                    if not choices or not isinstance(choices[0], dict):
                        continue
                    delta_obj = choices[0].get("delta") or {}
                    text = delta_obj.get("content")
                    if not isinstance(text, str) or not text:
                        continue

                    # Suppress <think>...</think> blocks if emitted by a reasoning model
                    out = text
                    if "<think>" in out:
                        before, _, after = out.partition("<think>")
                        in_think = True
                        if "</think>" in after:
                            _, _, rest = after.partition("</think>")
                            in_think = False
                            out = before + rest
                        else:
                            out = before
                    elif in_think:
                        if "</think>" in out:
                            _, _, out = out.partition("</think>")
                            in_think = False
                        else:
                            out = ""
                    if out:
                        yield out, used_model
                return


def chat_completion_sync(
    messages: List[Dict[str, Any]],
    *,
    model: Optional[str] = None,
    temperature: float = 0.0,
    max_tokens: int = 768,
    timeout: float = 120.0,
) -> Tuple[str, str]:
    base_url = get_base_api_url()
    active_model = resolve_model_sync(model or get_configured_vision_model(), base_url)
    endpoint = f"{base_url}/chat/completions"
    headers = _build_headers(get_api_key())

    payload: Dict[str, Any] = {
        "model": active_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": False,
        "chat_template_kwargs": {"enable_thinking": False},
    }

    with httpx.Client(timeout=timeout) as client:
        resp = client.post(endpoint, headers=headers, json=payload)
        if resp.status_code in (400, 422):
            payload.pop("chat_template_kwargs", None)
            resp = client.post(endpoint, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    return _extract_choice_content(data), str(data.get("model") or active_model)

