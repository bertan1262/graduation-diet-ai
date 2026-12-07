import base64
import os
import json
from pathlib import Path
from typing import Any, Dict, Optional

import ollama
from pydantic import BaseModel

MODEL = os.getenv("VISION_MODEL", "gemma4:12b")
DB_PATH = Path(__file__).parent / "nutrition_db.json"


# Modelden istediğimiz cevabın şekli
class _Yemek(BaseModel):
    food_name: str
    estimated_grams: int
    confidence: float


class _Tespit(BaseModel):
    detected_items: list[_Yemek]


class FoodDetectorEngine:
    """Fotoğraftaki yemekleri LLM ile bulur, besin değerlerini tablodan hesaplar."""

    def __init__(self):
        # 1) Besin tablosunu JSON dosyasından oku
        with open(DB_PATH, encoding="utf-8") as f:
            self.foods = json.load(f)

        # 2) Her takma adı ilgili yemeğe bağla: "tavuk" -> ızgara tavuk, "pilav" -> pirinç pilavı
        self.alias_index = {}
        for food in self.foods:
            for alias in food["aliases"] + [food["name"]]:
                self.alias_index[alias.lower()] = food

        # 3) Modele "bu adları kullan" diyeceğimiz liste
        names = ", ".join(food["name"] for food in self.foods)
        self.prompt = (
            "Bu tabaktaki yemekleri tespit et. "
            f"Bir yemek şu listede varsa adını AYNEN listedeki gibi yaz: {names}. "
            "Listede yoksa kısa ve sade bir Türkçe ad yaz. "
            "estimated_grams tahmini gram olsun, confidence 0 ile 1 arasında olsun."
        )

    def decode_base64_image(self, base64_str: str) -> bytes:
        if "," in base64_str:
            base64_str = base64_str.split(",")[1]
        return base64.b64decode(base64_str)

    def _tabloda_bul(self, food_name: str) -> Optional[Dict[str, Any]]:
        ad = food_name.lower().strip()
        # Önce birebir eşleşme
        if ad in self.alias_index:
            return self.alias_index[ad]
        # Sonra adın içinde geçen EN UZUN takma ad
        adaylar = [alias for alias in self.alias_index if alias in ad]
        if adaylar:
            return self.alias_index[max(adaylar, key=len)]
        return None

    def analyze_image(self, image_base64: str) -> Dict[str, Any]:
        # 1) Modele sor
        resim = self.decode_base64_image(image_base64)
        cevap = ollama.chat(
            model=MODEL,
            messages=[{"role": "user", "content": self.prompt, "images": [resim]}],
            format=_Tespit.model_json_schema(),
            options={"temperature": 0, "num_ctx": 8192},
            think=False,
        )
        tespit = _Tespit.model_validate_json(cevap.message.content)

        # 2) Besin değerlerini tablodan hesapla
        items = []
        for y in tespit.detected_items:
            food = self._tabloda_bul(y.food_name)
            oran = y.estimated_grams / 100
            items.append({
                "food_name": food["name"] if food else y.food_name,
                "estimated_grams": y.estimated_grams,
                "confidence": y.confidence,
                "calories": round(food["kcal"] * oran) if food else 0,
                "protein": round(food["protein"] * oran, 1) if food else 0.0,
                "carbs": round(food["carbs"] * oran, 1) if food else 0.0,
                "fat": round(food["fat"] * oran, 1) if food else 0.0,
                "fiber": round(food["fiber"] * oran, 1) if food else 0.0,
                "allergens": food["allergens"] if food else [],
                "in_nutrition_db": food is not None,
            })

        return {
            "detected_items": items,
            "total_calories": sum(i["calories"] for i in items),
            "total_protein": round(sum(i["protein"] for i in items), 1),
            "total_carbs": round(sum(i["carbs"] for i in items), 1),
            "total_fat": round(sum(i["fat"] for i in items), 1),
            "method": f"ollama:{MODEL}+nutrition_table",
        }