"""
HTTP client for the local AI service (/ai-service).

    request_chat_completion(payload)  -> POST {AI_SERVICE_URL}{AI_CHAT_PATH}
    request_food_detection(payload)   -> POST {AI_SERVICE_URL}{AI_DETECT_PATH}
    check_ai_service_health()         -> GET  {AI_SERVICE_URL}/health

Any network error, timeout, non-2xx status or malformed JSON raises AIServiceError,
so endpoints only need to handle a single exception type.
"""

import json
import logging
import time
from dataclasses import dataclass
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import httpx

from app.core.config import settings

logger = logging.getLogger("dietai.ai_client")


class AIServiceError(Exception):
    """The AI service is unreachable or returned an unusable response."""


@dataclass
class ChatCompletion:
    text: str
    model: str
    safety_flag: bool = False
    suggested_meal: Optional[Dict[str, Any]] = None


def _build_ai_headers(request_id: str = "") -> Dict[str, str]:
    headers: Dict[str, str] = {}
    if request_id:
        headers["X-Request-ID"] = request_id
    if settings.AI_INTERNAL_TOKEN:
        headers["X-Internal-Token"] = settings.AI_INTERNAL_TOKEN
    return headers


def _extract_http_error_detail(response: httpx.Response) -> str:
    try:
        body = response.json()
        if isinstance(body, dict) and body.get("detail"):
            return str(body["detail"])
    except Exception:
        pass
    return ""


def format_ai_service_error_tr(exc: Exception) -> str:
    """Maps an AIServiceError message into an actionable Turkish message for HTTP 503/SSE."""
    msg = str(exc or "")
    lower = msg.lower()
    if "no_model_loaded" in lower:
        return (
            "LM Studio/Ollama sunucusunda yüklü bir yapay zekâ modeli bulunamadı. "
            "Lütfen bir model yükleyip tekrar deneyin."
        )
    if "timed out" in lower or "timeout" in lower:
        return (
            "Yapay zekâ servisi yanıt verirken zaman aşımına uğradı. "
            "Lütfen birkaç saniye sonra tekrar deneyin."
        )
    if "unreachable" in lower or "connect" in lower or "refused" in lower:
        return (
            "Yapay zekâ servisine ulaşılamıyor. "
            "Lütfen yerel AI ve LM Studio/Ollama servislerinin çalıştığını kontrol edin."
        )
    return "Yapay zekâ servisi şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin."


async def _post_json(path: str, payload: Dict[str, Any], request_id: str = "") -> Dict[str, Any]:
    headers = _build_ai_headers(request_id)
    try:
        async with httpx.AsyncClient(
            base_url=settings.AI_SERVICE_URL,
            timeout=settings.AI_SERVICE_TIMEOUT_SECONDS,
        ) as client:
            response = await client.post(path, json=payload, headers=headers)
            response.raise_for_status()
            data = response.json()
    except httpx.TimeoutException as exc:
        raise AIServiceError(f"AI service timed out after {settings.AI_SERVICE_TIMEOUT_SECONDS}s") from exc
    except httpx.HTTPStatusError as exc:
        detail = _extract_http_error_detail(exc.response)
        msg = f"AI service returned HTTP {exc.response.status_code}"
        if detail:
            msg = f"{msg}: {detail}"
        raise AIServiceError(msg) from exc
    except httpx.HTTPError as exc:
        raise AIServiceError(f"AI service unreachable: {exc.__class__.__name__}") from exc
    except ValueError as exc:  # invalid JSON
        raise AIServiceError("AI service returned invalid JSON") from exc

    if not isinstance(data, dict):
        raise AIServiceError("AI service response must be a JSON object")
    return data


async def request_chat_completion(payload: Dict[str, Any]) -> ChatCompletion:
    data = await _post_json(settings.AI_CHAT_PATH, payload, request_id=str(payload.get("request_id", "")))

    # Accept a few common key names so the AI service can stay simple.
    text = data.get("text") or data.get("content") or data.get("response")
    if not isinstance(text, str) or not text.strip():
        raise AIServiceError("AI service response is missing a non-empty 'text' field")

    suggested = data.get("suggested_meal") or data.get("suggestedMeal")
    return ChatCompletion(
        text=text.strip(),
        model=str(data.get("model") or "local-llm"),
        safety_flag=bool(data.get("safety_flag", False)),
        suggested_meal=suggested if isinstance(suggested, dict) else None,
    )


async def request_food_detection(payload: Dict[str, Any], request_id: str = "") -> Dict[str, Any]:
    data = await _post_json(settings.AI_DETECT_PATH, payload, request_id=request_id)
    if not isinstance(data.get("detected_items"), list):
        raise AIServiceError("AI service response is missing the 'detected_items' list")
    return data


async def stream_chat_completion(payload: Dict[str, Any]) -> AsyncIterator[Tuple[str, str]]:
    """
    Streams `(delta, model)` chunks from `{AI_SERVICE_URL}{AI_CHAT_PATH}/stream`.
    Raises AIServiceError on network failure or stream error event.
    """
    stream_path = f"{settings.AI_CHAT_PATH.rstrip('/')}/stream"
    request_id = str(payload.get("request_id", ""))
    headers = _build_ai_headers(request_id)
    try:
        async with httpx.AsyncClient(
            base_url=settings.AI_SERVICE_URL,
            timeout=httpx.Timeout(settings.AI_SERVICE_TIMEOUT_SECONDS, connect=10.0),
        ) as client:
            async with client.stream("POST", stream_path, json=payload, headers=headers) as response:
                if response.status_code >= 400:
                    await response.aread()
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line:
                        continue
                    stripped = line.strip()
                    if not stripped.startswith("data:"):
                        continue
                    raw = stripped[5:].strip()
                    if not raw or raw == "[DONE]":
                        break
                    try:
                        event = json.loads(raw)
                    except ValueError:
                        continue
                    if not isinstance(event, dict):
                        continue
                    if event.get("error"):
                        raise AIServiceError(str(event["error"]))
                    if event.get("done"):
                        break
                    delta = event.get("delta")
                    if isinstance(delta, str) and delta:
                        yield delta, str(event.get("model") or "local-llm")
    except AIServiceError:
        raise
    except httpx.TimeoutException as exc:
        raise AIServiceError(f"AI stream timed out after {settings.AI_SERVICE_TIMEOUT_SECONDS}s") from exc
    except httpx.HTTPStatusError as exc:
        detail = _extract_http_error_detail(exc.response)
        msg = f"AI stream returned HTTP {exc.response.status_code}"
        if detail:
            msg = f"{msg}: {detail}"
        raise AIServiceError(msg) from exc
    except httpx.HTTPError as exc:
        raise AIServiceError(f"AI stream unreachable: {exc.__class__.__name__}") from exc


async def check_ai_service_health() -> bool:
    try:
        async with httpx.AsyncClient(base_url=settings.AI_SERVICE_URL, timeout=2.0) as client:
            response = await client.get("/health")
            return response.status_code == 200
    except httpx.HTTPError:
        return False


async def get_ai_service_health_details() -> Dict[str, Any]:
    """Queries `{AI_SERVICE_URL}/health` and returns rich LLM/model diagnostics."""
    empty: Dict[str, Any] = {
        "ai_service_reachable": False,
        "llm_server_reachable": False,
        "has_loaded_model": False,
        "loaded_models": [],
        "active_chat_model": None,
        "active_vision_model": None,
        "base_api_url": None,
        "ai_latency_ms": None,
    }
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(base_url=settings.AI_SERVICE_URL, timeout=5.5) as client:
            response = await client.get("/health")
            latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
            if response.status_code != 200:
                return {**empty, "ai_latency_ms": latency_ms}
            data = response.json()
            if not isinstance(data, dict):
                return {**empty, "ai_service_reachable": True, "ai_latency_ms": latency_ms}
            loaded_models: List[str] = [str(m) for m in (data.get("loaded_models") or []) if m]
            has_loaded = bool(data.get("has_loaded_model", bool(loaded_models)))
            active_chat = data.get("active_chat_model")
            if active_chat is None and loaded_models:
                active_chat = loaded_models[0]
            active_vision = data.get("active_vision_model")
            if active_vision is None and loaded_models:
                active_vision = loaded_models[0]
            return {
                "ai_service_reachable": True,
                "llm_server_reachable": bool(data.get("llm_server_reachable", False)),
                "has_loaded_model": has_loaded,
                "loaded_models": loaded_models,
                "active_chat_model": str(active_chat) if active_chat else None,
                "active_vision_model": str(active_vision) if active_vision else None,
                "base_api_url": str(data["base_api_url"]) if data.get("base_api_url") else None,
                "ai_latency_ms": latency_ms,
            }
    except (httpx.HTTPError, ValueError):
        return empty
