import json
import re
from typing import Any, Dict, Optional

from pydantic import BaseModel

from llm_client import (
    chat_completion_sync,
    get_base_api_url,
    get_configured_vision_model,
    strip_think_tags,
)

PROMPT = (
    "Bu tabaktaki yemekleri tespit et. SADECE geçerli tek bir JSON nesnesi döndür, açıklama yazma:\n"
    '{"detected_items": [{"food_name": "yumurta", "estimated_grams": 120, "confidence": 0.92}]}\n'
    "Kurallar: Yemek adlarını Türkçe ve sade yaz (ör. 'yumurta', 'tavuk', 'pilav', 'salata'). "
    "estimated_grams tahmini gram (tam sayı), confidence 0 ile 1 arasında sayı olsun."
)


class _Yemek(BaseModel):
    food_name: str
    estimated_grams: int
    confidence: float


class _Tespit(BaseModel):
    detected_items: list[_Yemek]


def _extract_json_str(raw: str) -> str:
    text = strip_think_tags(raw)
    text = re.sub(r"```(?:json)?", "", text, flags=re.IGNORECASE).replace("```", "").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end >= start:
        return text[start : end + 1]
    return text


class FoodDetectorEngine:
    def __init__(self, model: Optional[str] = None):
        self.model = model or get_configured_vision_model() or "auto"

        # 100 g başına (yaklaşık, USDA / TürKomp)
        self.nutrition_db = {
            "yumurta":   {"calories": 155, "protein": 13.0, "carbs": 1.1, "fat": 11.0},
            "tavuk":     {"calories": 165, "protein": 31.0, "carbs": 0.0, "fat": 3.6},
            "domates":   {"calories": 18,  "protein": 0.9,  "carbs": 3.9, "fat": 0.2},
            "salatalık": {"calories": 15,  "protein": 0.7,  "carbs": 3.6, "fat": 0.1},
            "peynir":    {"calories": 98,  "protein": 11.0, "carbs": 3.4, "fat": 4.3},
            "ekmek":     {"calories": 247, "protein": 13.0, "carbs": 41.0, "fat": 3.4},
            "pilav":     {"calories": 130, "protein": 2.7,  "carbs": 28.0, "fat": 0.3},
            "bulgur":    {"calories": 110, "protein": 3.5,  "carbs": 22.0, "fat": 0.5},
            "köfte":     {"calories": 220, "protein": 17.0, "carbs": 6.0, "fat": 14.0},
            "yoğurt":    {"calories": 61,  "protein": 3.5,  "carbs": 4.7, "fat": 3.3},
            "salata":    {"calories": 25,  "protein": 1.2,  "carbs": 4.5, "fat": 0.4},
            "somon":     {"calories": 208, "protein": 20.0, "carbs": 0.0, "fat": 13.0},
            "elma":      {"calories": 52,  "protein": 0.3,  "carbs": 14.0, "fat": 0.2},
        }

    @property
    def base_api_url(self) -> str:
        return get_base_api_url()

    def _to_data_url(self, image_base64: str) -> str:
        cleaned = image_base64.strip()
        if cleaned.startswith("data:"):
            return cleaned
        return f"data:image/jpeg;base64,{cleaned}"

    def _tabloda_bul(self, food_name: str) -> Optional[Dict[str, float]]:
        ad = food_name.lower()
        for anahtar, degerler in self.nutrition_db.items():
            if anahtar in ad:
                return degerler
        return None

    def analyze_image(self, image_base64: str) -> Dict[str, Any]:
        data_url = self._to_data_url(image_base64)
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            }
        ]
        raw_reply, used_model = chat_completion_sync(
            messages,
            model=self.model,
            temperature=0.0,
            max_tokens=768,
        )
        json_str = _extract_json_str(raw_reply)
        parsed = json.loads(json_str)
        tespit = _Tespit.model_validate(parsed)

        items = []
        for y in tespit.detected_items:
            besin = self._tabloda_bul(y.food_name)
            oran = y.estimated_grams / 100
            items.append({
                "food_name": y.food_name,
                "estimated_grams": y.estimated_grams,
                "confidence": y.confidence,
                "calories": round(besin["calories"] * oran) if besin else 0,
                "protein": round(besin["protein"] * oran, 1) if besin else 0.0,
                "carbs": round(besin["carbs"] * oran, 1) if besin else 0.0,
                "fat": round(besin["fat"] * oran, 1) if besin else 0.0,
                "fiber": 0.0,
                "allergens": [],
                "in_nutrition_db": besin is not None,
            })

        return {
            "detected_items": items,
            "total_calories": sum(i["calories"] for i in items),
            "total_protein": round(sum(i["protein"] for i in items), 1),
            "total_carbs": round(sum(i["carbs"] for i in items), 1),
            "total_fat": round(sum(i["fat"] for i in items), 1),
            "method": f"openai-compat:{used_model}+nutrition_table",
        }
