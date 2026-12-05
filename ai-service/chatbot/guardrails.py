from typing import Any, Dict, List, Optional

import ollama

MODEL = "gemma4:12b"

# Backend system_prompt göndermezse kullanılacak yedek kurallar
DIETARY_SYSTEM_INSTRUCTION = """Sen DietAI adında Türkçe konuşan bir beslenme asistanısın.
Kurallar:
- Kısa ve net cevap ver.
- Asla ilaç önerme ve tıbbi teşhis koyma, doktora yönlendir.
- Günlük 1200 kcal altı diyet önerme.
- Kanıtı sınırlı iddiaları 'bazı çalışmalara göre' diye belirt."""


class DietaryChatbotService:
    def __init__(self):
        # AsyncClient: model cevap yazarken servis başka istekleri de kabul edebilsin
        self.client = ollama.AsyncClient()

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        options: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        # 1) Sistem mesajı + backend'in gönderdiği geçmiş (notebook'taki gecmis)
        sistem = system_prompt or DIETARY_SYSTEM_INSTRUCTION
        tum_mesajlar = [{"role": "system", "content": sistem}] + messages

        # 2) Backend'in ayarlarını Ollama'nın diline çevir
        opts = options or {}
        ollama_opts = {
            "temperature": opts.get("temperature", 0.4),
            "num_predict": opts.get("max_tokens") or 512,  # en fazla kaç token yazsın
        }

        # 3) Modele sor
        cevap = await self.client.chat(
            model=MODEL,
            messages=tum_mesajlar,
            options=ollama_opts,
            think=False,
        )

        # 4) Backend'in beklediği şekilde döndür
        return {
            "text": cevap.message.content,
            "model": MODEL,
            "safety_flag": False,
            "suggested_meal": None,
        }