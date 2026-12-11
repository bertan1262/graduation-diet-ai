from datetime import datetime, timezone

from fastapi import APIRouter

from app.core.config import settings
from app.services.ai_client import get_ai_service_health_details
from app.services.chat_history import get_chat_store

router = APIRouter()


@router.get("/health", tags=["Health"])
async def health_check():
    chat_store = get_chat_store()
    ai_details = await get_ai_service_health_details()
    return {
        "status": "online",
        "service": "DietAI Backend",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": "1.0.0",
        "chat_store": chat_store.backend_name,  # "mongodb" or "memory"
        "ai_service_reachable": bool(ai_details.get("ai_service_reachable", False)),
        "llm_server_reachable": bool(ai_details.get("llm_server_reachable", False)),
        "has_loaded_model": bool(ai_details.get("has_loaded_model", False)),
        "loaded_models": list(ai_details.get("loaded_models") or []),
        "active_chat_model": ai_details.get("active_chat_model"),
        "active_vision_model": ai_details.get("active_vision_model"),
        "base_api_url": ai_details.get("base_api_url"),
        "ai_latency_ms": ai_details.get("ai_latency_ms"),
        "ai_mock_fallback": bool(settings.AI_MOCK_FALLBACK),
    }
