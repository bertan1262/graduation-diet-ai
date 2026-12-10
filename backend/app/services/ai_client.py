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
from dataclasses import dataclass
from typing import Any, AsyncIterator, Dict, Optional, Tuple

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
        raise AIServiceError(f"AI service returned HTTP {exc.response.status_code}") from exc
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
        raise AIServiceError(f"AI stream returned HTTP {exc.response.status_code}") from exc
    except httpx.HTTPError as exc:
        raise AIServiceError(f"AI stream unreachable: {exc.__class__.__name__}") from exc


async def check_ai_service_health() -> bool:
    try:
        async with httpx.AsyncClient(base_url=settings.AI_SERVICE_URL, timeout=2.0) as client:
            response = await client.get("/health")
            return response.status_code == 200
    except httpx.HTTPError:
        return False
