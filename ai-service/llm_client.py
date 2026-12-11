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

_THINK_RE = re.compile(
    r"(?:<think>[\s\S]*?</think>|<thought>[\s\S]*?</thought>|<\|thought\|>[\s\S]*?<\|/thought\|>)",
    re.IGNORECASE,
)
_UNCLOSED_THINK_RE = re.compile(
    r"(?:<think>|<thought>|<\|thought\|>)[\s\S]*$",
    re.IGNORECASE,
)
_THINK_TAG_PAIRS: Tuple[Tuple[str, str], ...] = (
    ("<think>", "</think>"),
    ("<thought>", "</thought>"),
    ("<|thought|>", "<|/thought|>"),
)


class _ThinkStreamFilter:
    """Stateful streaming filter stripping thinking blocks across chunk boundaries."""

    def __init__(self) -> None:
        self._active_close_tag: Optional[str] = None
        self._buf = ""

    def feed(self, chunk: str) -> str:
        self._buf += chunk
        out_parts: List[str] = []
        while self._buf:
            lower = self._buf.lower()
            if self._active_close_tag is not None:
                close_tag = self._active_close_tag
                idx = lower.find(close_tag)
                if idx != -1:
                    self._buf = self._buf[idx + len(close_tag):]
                    self._active_close_tag = None
                    continue
                keep = min(len(self._buf), len(close_tag) - 1)
                self._buf = self._buf[-keep:] if keep else ""
                break

            earliest_idx = -1
            earliest_open = ""
            earliest_close = ""
            for open_tag, close_tag in _THINK_TAG_PAIRS:
                idx = lower.find(open_tag)
                if idx != -1 and (earliest_idx == -1 or idx < earliest_idx):
                    earliest_idx = idx
                    earliest_open = open_tag
                    earliest_close = close_tag

            if earliest_idx != -1:
                if earliest_idx > 0:
                    out_parts.append(self._buf[:earliest_idx])
                self._buf = self._buf[earliest_idx + len(earliest_open):]
                self._active_close_tag = earliest_close
                continue

            keep = max(
                (self._pending_prefix_len(lower, open_tag) for open_tag, _ in _THINK_TAG_PAIRS),
                default=0,
            )
            if keep:
                if len(self._buf) > keep:
                    out_parts.append(self._buf[:-keep])
                    self._buf = self._buf[-keep:]
                break
            out_parts.append(self._buf)
            self._buf = ""
        return "".join(out_parts)

    def flush(self) -> str:
        if self._active_close_tag is not None:
            self._buf = ""
            return ""
        rem = self._buf
        self._buf = ""
        return rem

    @staticmethod
    def _pending_prefix_len(text: str, tag: str) -> int:
        max_k = min(len(text), len(tag) - 1)
        for k in range(max_k, 0, -1):
            if text.endswith(tag[:k]):
                return k
        return 0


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
    cleaned = _THINK_RE.sub("", text or "")
    cleaned = _UNCLOSED_THINK_RE.sub("", cleaned)
    return cleaned.strip()


def _build_headers(api_key: Optional[str], accept: str = "application/json") -> Dict[str, str]:
    headers = {"Content-Type": "application/json", "Accept": accept}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return headers


def _has_system_message(messages: List[Dict[str, Any]]) -> bool:
    return any(str(m.get("role") or "").lower() == "system" for m in messages)


def _merge_system_into_user(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Fold `system` messages into the first `user` turn for strict templates (e.g. Gemma)."""
    system_parts: List[str] = []
    other_messages: List[Dict[str, Any]] = []
    for msg in messages:
        if str(msg.get("role") or "").lower() == "system":
            content = msg.get("content")
            if isinstance(content, str) and content.strip():
                system_parts.append(content.strip())
        else:
            other_messages.append(dict(msg))

    if not system_parts:
        return other_messages

    prefix = "[Talimatlar]\n" + "\n\n".join(system_parts)
    for idx, msg in enumerate(other_messages):
        if str(msg.get("role") or "").lower() == "user":
            content = msg.get("content")
            if isinstance(content, list):
                new_list = [{"type": "text", "text": prefix + "\n\n"}] + list(content)
                other_messages[idx] = {**msg, "content": new_list}
            else:
                existing = str(content or "").strip()
                merged = f"{prefix}\n\n{existing}" if existing else prefix
                other_messages[idx] = {**msg, "content": merged}
            return other_messages

    return [{"role": "user", "content": prefix}] + other_messages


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
    if ok:
        raise RuntimeError("NO_MODEL_LOADED: LM Studio/Ollama sunucusunda yüklü model yok.")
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
    if ok:
        raise RuntimeError("NO_MODEL_LOADED: LM Studio/Ollama sunucusunda yüklü model yok.")
    return pref or "local-model"


def _extract_choice_content(data: Dict[str, Any]) -> str:
    choices = data.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        raise RuntimeError("LLM server returned empty choices")
    msg = choices[0].get("message") or {}
    content = strip_think_tags(str(msg.get("content") or ""))
    if content:
        return content
    raise RuntimeError("LLM server returned empty message content")


async def chat_completion_async(
    messages: List[Dict[str, Any]],
    *,
    model: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 512,
    timeout: float = 120.0,
    json_mode: bool = False,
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
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(endpoint, headers=headers, json=payload)
        if resp.status_code in (400, 422):
            # Retry without chat_template_kwargs / response_format for strict OpenAI-compatible servers
            payload.pop("chat_template_kwargs", None)
            payload.pop("response_format", None)
            resp = await client.post(endpoint, headers=headers, json=payload)
        if resp.status_code in (400, 422) and _has_system_message(messages):
            # Retry with system instruction merged into user message (Gemma templates)
            payload["messages"] = _merge_system_into_user(messages)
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
    `POST /v1/chat/completions` with `stream=True`, suppressing thinking blocks and falling
    back seamlessly to non-streaming completion if the template rejects system roles/kwargs
    or the server yields an empty SSE stream.
    """
    base_url = get_base_api_url()
    active_model = await resolve_model_async(model or get_configured_chat_model(), base_url)
    endpoint = f"{base_url}/chat/completions"
    headers = _build_headers(get_api_key(), accept="text/event-stream")

    payload: Dict[str, Any] = {
        "model": active_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
        "chat_template_kwargs": {"enable_thinking": False},
    }

    yielded_any = False
    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=10.0)) as client:
        for attempt in range(3):
            async with client.stream("POST", endpoint, headers=headers, json=payload) as resp:
                if resp.status_code in (400, 422):
                    if attempt == 0 and "chat_template_kwargs" in payload:
                        payload.pop("chat_template_kwargs", None)
                        continue
                    if _has_system_message(payload["messages"]):
                        payload["messages"] = _merge_system_into_user(payload["messages"])
                        continue
                resp.raise_for_status()

                think_filter = _ThinkStreamFilter()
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
                    if text is None and isinstance(choices[0].get("text"), str):
                        text = choices[0].get("text")
                    if not isinstance(text, str) or not text:
                        continue

                    out = think_filter.feed(text)
                    if out:
                        yielded_any = True
                        yield out, used_model
                tail = think_filter.flush()
                if tail:
                    yielded_any = True
                    yield tail, used_model
                break

    if not yielded_any:
        fallback_text, fallback_model = await chat_completion_async(
            messages,
            model=model,
            temperature=temperature,
            max_tokens=max_tokens,
            timeout=timeout,
        )
        yield fallback_text, fallback_model


def chat_completion_sync(
    messages: List[Dict[str, Any]],
    *,
    model: Optional[str] = None,
    temperature: float = 0.0,
    max_tokens: int = 768,
    timeout: float = 120.0,
    json_mode: bool = False,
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
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    with httpx.Client(timeout=timeout) as client:
        resp = client.post(endpoint, headers=headers, json=payload)
        if resp.status_code in (400, 422):
            payload.pop("chat_template_kwargs", None)
            payload.pop("response_format", None)
            resp = client.post(endpoint, headers=headers, json=payload)
        if resp.status_code in (400, 422) and _has_system_message(messages):
            payload["messages"] = _merge_system_into_user(messages)
            resp = client.post(endpoint, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    return _extract_choice_content(data), str(data.get("model") or active_model)

