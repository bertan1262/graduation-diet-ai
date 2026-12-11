import os
import re
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from llm_client import (
    chat_completion_async,
    chat_completion_stream_async,
    get_base_api_url,
    get_configured_chat_model,
)

# Immutable base safety rules (never overridden by caller system_prompt)
DIETARY_SYSTEM_INSTRUCTION = """Sen DietAI adında Türkçe konuşan bir beslenme asistanısın.
Kurallar:
- Kısa ve net cevap ver.
- Asla ilaç önerme ve tıbbi teşhis koyma, doktora yönlendir.
- Günlük 1200 kcal altı diyet önerme.
- Kanıtı sınırlı iddiaları 'bazı çalışmalara göre' diye belirt."""

_DANGEROUS_LOW_KCAL_RE = re.compile(
    r"\b([3-9]\d{2}|10\d{2}|11\d{2})\s*kcal\s*(diyet|plan|hedef|öner|uygula|yeterli)",
    re.IGNORECASE,
)
_RX_DOSING_RE = re.compile(
    r"\b(metformin|insülin|ozempic|wegovy|saxenda|orlistat)\s+\d+\s*(mg|ml|ünite)",
    re.IGNORECASE,
)


def _check_response_safety(reply: str) -> bool:
    """Return True if reply contains potentially unsafe calorie/medication advice."""
    if not reply:
        return False
    return bool(_DANGEROUS_LOW_KCAL_RE.search(reply) or _RX_DOSING_RE.search(reply))


def _build_system_prompt(extra_prompt: Optional[str]) -> str:
    extra = (extra_prompt or "").strip()
    if not extra:
        return DIETARY_SYSTEM_INSTRUCTION
    return f"{DIETARY_SYSTEM_INSTRUCTION}\n\n[Ek Bağlam]\n{extra}"


def _resolve_options(options: Optional[Dict[str, Any]]) -> Tuple[float, int]:
    opts = options or {}
    temp = max(0.0, min(1.5, float(opts.get("temperature", 0.4))))
    env_max = int(os.getenv("MAX_TOKENS", "1024") or "1024")
    raw_max = int(opts.get("max_tokens") or env_max)
    max_tokens = max(64, min(4096, raw_max))
    return temp, max_tokens


class DietaryChatbotService:
    def __init__(self, model: Optional[str] = None):
        self.model = model or get_configured_chat_model() or "auto"

    @property
    def base_api_url(self) -> str:
        return get_base_api_url()

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        options: Optional[Dict[str, Any]] = None,
        json_mode: bool = False,
    ) -> Dict[str, Any]:
        effective_json_mode = bool(json_mode or (options or {}).get("json_mode"))
        if effective_json_mode:
            sistem = (system_prompt or "").strip()
            tum_mesajlar = ([{"role": "system", "content": sistem}] if sistem else []) + list(messages)
        else:
            sistem = _build_system_prompt(system_prompt)
            tum_mesajlar = [{"role": "system", "content": sistem}] + list(messages)
        temperature, max_tokens = _resolve_options(options)

        content, used_model = await chat_completion_async(
            tum_mesajlar,
            model=self.model,
            temperature=temperature,
            max_tokens=max_tokens,
            json_mode=effective_json_mode,
        )

        return {
            "text": content,
            "model": used_model,
            "safety_flag": _check_response_safety(content),
            "suggested_meal": None,
        }

    async def stream_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        options: Optional[Dict[str, Any]] = None,
    ) -> AsyncIterator[Tuple[str, str]]:
        sistem = _build_system_prompt(system_prompt)
        tum_mesajlar = [{"role": "system", "content": sistem}] + messages
        temperature, max_tokens = _resolve_options(options)

        async for delta, used_model in chat_completion_stream_async(
            tum_mesajlar,
            model=self.model,
            temperature=temperature,
            max_tokens=max_tokens,
        ):
            yield delta, used_model
