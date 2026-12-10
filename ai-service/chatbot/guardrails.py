from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from llm_client import (
    chat_completion_async,
    chat_completion_stream_async,
    get_base_api_url,
    get_configured_chat_model,
)

# Backend system_prompt göndermezse kullanılacak yedek kurallar
DIETARY_SYSTEM_INSTRUCTION = """Sen DietAI adında Türkçe konuşan bir beslenme asistanısın.
Kurallar:
- Kısa ve net cevap ver.
- Asla ilaç önerme ve tıbbi teşhis koyma, doktora yönlendir.
- Günlük 1200 kcal altı diyet önerme.
- Kanıtı sınırlı iddiaları 'bazı çalışmalara göre' diye belirt."""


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
    ) -> Dict[str, Any]:
        sistem = system_prompt or DIETARY_SYSTEM_INSTRUCTION
        tum_mesajlar = [{"role": "system", "content": sistem}] + messages

        opts = options or {}
        temperature = float(opts.get("temperature", 0.4))
        max_tokens = int(opts.get("max_tokens") or 512)

        content, used_model = await chat_completion_async(
            tum_mesajlar,
            model=self.model,
            temperature=temperature,
            max_tokens=max_tokens,
        )

        return {
            "text": content,
            "model": used_model,
            "safety_flag": False,
            "suggested_meal": None,
        }

    async def stream_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        options: Optional[Dict[str, Any]] = None,
    ) -> AsyncIterator[Tuple[str, str]]:
        sistem = system_prompt or DIETARY_SYSTEM_INSTRUCTION
        tum_mesajlar = [{"role": "system", "content": sistem}] + messages

        opts = options or {}
        temperature = float(opts.get("temperature", 0.4))
        max_tokens = int(opts.get("max_tokens") or 512)

        async for delta, used_model in chat_completion_stream_async(
            tum_mesajlar,
            model=self.model,
            temperature=temperature,
            max_tokens=max_tokens,
        ):
            yield delta, used_model
