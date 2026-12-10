import json
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from chatbot.guardrails import DietaryChatbotService
from cv_engine.detector import FoodDetectorEngine
from llm_client import get_base_api_url, list_loaded_models

app = FastAPI(
    title="DietAI - AI & CV Service",
    description="Universal OpenAI-compatible (LM Studio / Ollama) chatbot and food recognition service",
    version="1.2.0",
)

chatbot_service = DietaryChatbotService()
cv_engine = FoodDetectorEngine()


# ---- Gelen isteklerin şekli (backend'in gönderdiği JSON) ----
class DetectFoodRequest(BaseModel):
    image_base64: str
    meal_type: Optional[str] = None
    request_id: Optional[str] = None


class ChatMessage(BaseModel):
    role: str      # "user" veya "assistant"
    content: str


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


@app.post("/api/v1/cv/detect")
def detect_food(payload: DetectFoodRequest):
    if not payload.image_base64:
        raise HTTPException(status_code=400, detail="image_base64 is required")
    return cv_engine.analyze_image(payload.image_base64)


@app.post("/api/v1/llm/chat")
async def chat_with_advisor(payload: ChatbotRequest):
    messages = [m.model_dump() for m in payload.messages]
    # Backend geçmiş göndermezse sadece prompt'u kullan
    if not messages and payload.prompt:
        messages = [{"role": "user", "content": payload.prompt}]
    if not messages:
        raise HTTPException(status_code=400, detail="messages or prompt is required")
    return await chatbot_service.generate_response(
        messages=messages,
        system_prompt=payload.system_prompt,
        options=payload.options,
    )


@app.post("/api/v1/llm/chat/stream")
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
            yield f"data: {json.dumps({'error': str(exc)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8001, reload=True)