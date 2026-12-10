import hmac
import json
import logging
import os
from typing import Any, Dict, List, Literal, Optional

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, ValidationError

from chatbot.guardrails import DietaryChatbotService
from cv_engine.detector import FoodDetectorEngine
from llm_client import get_base_api_url, list_loaded_models

logger = logging.getLogger("dietai.ai_service")

app = FastAPI(
    title="DietAI - AI & CV Service",
    description="Universal OpenAI-compatible (LM Studio / Ollama) chatbot and food recognition service",
    version="1.2.0",
)

chatbot_service = DietaryChatbotService()
cv_engine = FoodDetectorEngine()


# ---- Gelen isteklerin şekli (backend'in gönderdiği JSON) ----
class DetectFoodRequest(BaseModel):
    image_base64: str = Field(..., min_length=1, max_length=14_000_000)
    meal_type: Optional[str] = None
    request_id: Optional[str] = None


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


def _verify_internal_token(x_internal_token: Optional[str] = Header(default=None)) -> None:
    expected = os.getenv("AI_INTERNAL_TOKEN", "").strip()
    if expected and (not x_internal_token or not hmac.compare_digest(x_internal_token, expected)):
        raise HTTPException(status_code=401, detail="Invalid internal service token")


class ChatbotRequest(BaseModel):
    request_id: Optional[str] = None
    session_id: Optional[str] = None
    user_id: Optional[int] = None
    system_prompt: Optional[str] = None
    messages: List[ChatMessage] = []
    prompt: Optional[str] = None
    user_context: Optional[Dict[str, Any]] = None
    safety: Optional[Dict[str, Any]] = None
    options: Optional[Dict[str, Any]] = None


# ---- Kapılar ----
@app.get("/health")
async def health():
    base_url = get_base_api_url()
    reachable, loaded_models = await list_loaded_models(base_url)
    return {
        "status": "ok",
        "service": "ai-service",
        "base_api_url": base_url,
        "llm_server_reachable": reachable,
        "loaded_models": loaded_models,
        "chat_model": chatbot_service.model,
        "vision_model": cv_engine.model,
    }


@app.post("/api/v1/cv/detect", dependencies=[Depends(_verify_internal_token)])
def detect_food(payload: DetectFoodRequest):
    if not payload.image_base64.strip():
        raise HTTPException(status_code=400, detail="image_base64 is required")
    try:
        return cv_engine.analyze_image(payload.image_base64)
    except httpx.TimeoutException as exc:
        logger.warning("Vision upstream timed out: %s", exc)
        raise HTTPException(status_code=504, detail="Vision upstream timed out") from exc
    except httpx.HTTPError as exc:
        logger.warning("Vision upstream HTTP error: %s", exc)
        raise HTTPException(status_code=502, detail="Vision upstream unreachable") from exc
    except (json.JSONDecodeError, ValidationError, ValueError, RuntimeError) as exc:
        logger.warning("Vision parsing/model error: %s", exc)
        raise HTTPException(status_code=502, detail="Vision model returned invalid output") from exc


@app.post("/api/v1/llm/chat", dependencies=[Depends(_verify_internal_token)])
async def chat_with_advisor(payload: ChatbotRequest):
    messages = [m.model_dump() for m in payload.messages]
    # Backend geçmiş göndermezse sadece prompt'u kullan
    if not messages and payload.prompt:
        messages = [{"role": "user", "content": payload.prompt}]
    if not messages:
        raise HTTPException(status_code=400, detail="messages or prompt is required")
    try:
        return await chatbot_service.generate_response(
            messages=messages,
            system_prompt=payload.system_prompt,
            options=payload.options,
        )
    except httpx.TimeoutException as exc:
        logger.warning("LLM upstream timed out: %s", exc)
        raise HTTPException(status_code=504, detail="LLM upstream timed out") from exc
    except httpx.HTTPError as exc:
        logger.warning("LLM upstream HTTP error: %s", exc)
        raise HTTPException(status_code=502, detail="LLM upstream unreachable") from exc
    except (ValueError, RuntimeError) as exc:
        logger.warning("LLM response error: %s", exc)
        raise HTTPException(status_code=502, detail="LLM returned unusable response") from exc


@app.post("/api/v1/llm/chat/stream", dependencies=[Depends(_verify_internal_token)])
async def chat_with_advisor_stream(payload: ChatbotRequest):
    messages = [m.model_dump() for m in payload.messages]
    if not messages and payload.prompt:
        messages = [{"role": "user", "content": payload.prompt}]
    if not messages:
        raise HTTPException(status_code=400, detail="messages or prompt is required")

    async def event_generator():
        last_model = chatbot_service.model
        try:
            async for delta, used_model in chatbot_service.stream_response(
                messages=messages,
                system_prompt=payload.system_prompt,
                options=payload.options,
            ):
                last_model = used_model
                yield f"data: {json.dumps({'delta': delta, 'model': used_model}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'done': True, 'model': last_model}, ensure_ascii=False)}\n\n"
        except Exception as exc:
            logger.exception("SSE stream error: %s", exc)
            yield f"data: {json.dumps({'error': 'AI stream error'}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8001, reload=True)