import base64
from typing import Any, Dict, Optional

import ollama
from pydantic import BaseModel

MODEL = "gemma4:12b"
PROMPT = (
    "Bu tabaktaki yemekleri tespit et. Yemek adlarını Türkçe ve sade yaz "
    "(ör. 'yumurta', 'tavuk'). estimated_grams tahmini gram olsun. "
    "confidence 0 ile 1 arasında olsun."
)

# Notebook'taki Yemek/Tespit kalıbı
class _Yemek(BaseModel):
    food_name: str
    estimated_grams: int
    confidence: float

class _Tespit(BaseModel):
    detected_items: list[_Yemek]


class FoodDetectorEngine:
    def __init__(self):
        # 100 g başına (yaklaşık, USDA) — notebook'taki besin tablosu
        self.nutrition_db = {
            "yumurta":   {"calories": 155, "protein": 13.0, "carbs": 1.1, "fat": 11.0},
            "tavuk":     {"calories": 165, "protein": 31.0, "carbs": 0.0, "fat": 3.6},
            "domates":   {"calories": 18,  "protein": 0.9,  "carbs": 3.9, "fat": 0.2},
            "salatalık": {"calories": 15,  "protein": 0.7,  "carbs": 3.6, "fat": 0.1},
            "peynir":    {"calories": 98,  "protein": 11.0, "carbs": 3.4, "fat": 4.3},
        }

    def decode_base64_image(self, base64_str: str) -> bytes:
        if "," in base64_str:
            base64_str = base64_str.split(",")[1]
        return base64.b64decode(base64_str)

    def _tabloda_bul(self, food_name: str) -> Optional[Dict[str, float]]:
        ad = food_name.lower()
        for anahtar, degerler in self.nutrition_db.items():
            if anahtar in ad:
                return degerler
        return None

    def analyze_image(self, image_base64: str) -> Dict[str, Any]:
        # 1) Modele sor (notebook'taki cevap4)
        resim = self.decode_base64_image(image_base64)
        cevap = ollama.chat(
            model=MODEL,
            messages=[{"role": "user", "content": PROMPT, "images": [resim]}],
            format=_Tespit.model_json_schema(),
            options={"temperature": 0},
            think=False,
        )
        tespit = _Tespit.model_validate_json(cevap.message.content)

        # 2) Kaloriyi tablodan hesapla (notebook'taki döngü)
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
                "fiber": 0.0,       # sonra tabloya eklenecek
                "allergens": [],    # sonra tabloya eklenecek
                "in_nutrition_db": besin is not None,
            })

        return {
            "detected_items": items,
            "total_calories": sum(i["calories"] for i in items),
            "total_protein": round(sum(i["protein"] for i in items), 1),
            "total_carbs": round(sum(i["carbs"] for i in items), 1),
            "total_fat": round(sum(i["fat"] for i in items), 1),
            "method": f"ollama:{MODEL}+nutrition_table",
        }