import json
import re
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from llm_client import (
    chat_completion_sync,
    get_base_api_url,
    get_configured_vision_model,
    strip_think_tags,
)

VISION_SYSTEM_PROMPT = """Sen Türk mutfağı ve paketli gıdalar konusunda uzman bir klinik beslenme görüntü analiz asistanısın.
Görevin, gönderilen fotoğraftaki yiyecek veya paketli ürünü doğru tanımak, porsiyon gramajını ve makrolarını tahmin ederek SADECE geçerli tek bir JSON nesnesi döndürmektir.

KRİTİK TANIMA VE GRUPLAMA KURALLARI:
1. TÜRK MUTFAĞI AYRIMI (ÇOK ÖNEMLİ):
   - Küçük bohça/üçgen hamur parçaları üzerinde sarımsaklı yoğurt ve kırmızı biberli/salçalı yağ sosu varsa bu kesinlikle "Mantı"dır; ASLA "yumurta" veya "haşlanmış yumurta" deme!
   - Domates-biberli çırpılmış yumurta "Menemen", bütün/dilimlenmiş beyaz-sarı yumurta "Haşlanmış Yumurta" veya "Sahanda Yumurta"dır.
   - Kıvrımlı hazır erişte veya paketli noodle görüyorsan "Hazır Noodle" yaz.
   - Diğer yaygın Türk yemeklerini doğru adlandır: Lahmacun, Pide, Börek, Simit, Poğaça, Mercimek Çorbası, Kuru Fasulye, Nohut, Bulgur Pilavı, Pirinç Pilavı, Izgara Köfte, Tavuk Döner, Et Döner, İskender, Karnıyarık, Zeytinyağlı Taze Fasulye, Yaprak Sarma, Cacık, Çoban Salata.
2. PAKETLİ ÜRÜN VE ETİKET OKUMA:
   - Fotoğrafta paketli bir gıda (ör. 75g hazır noodle, protein bar, süt, bisküvi) ve üzerinde gramaj veya besin değerleri tablosu okunabiliyorsa, paket üzerindeki gramajı ve besin değerlerini esas al ve "from_package_label": true yaz.
3. GENEL TABAK GRUPLAMA (KALABALIK KAHVALTI / KARIŞIK TABAK):
   - Tabağı 10-15 ufak parçaya bölme; en fazla 5-6 sade ve anlaşılır ana yemek/grup döndür.
   - Kalabalık kahvaltı tabaklarında benzer öğeleri sade genel isimlerle grupla (ör. "Domates & Salatalık", "Peynir Tabağı", "Zeytin", "Yumurta", "Ekmek", "Bal & Tereyağı").
   - Yemek adları kısa, doğal Türkçe olsun (en fazla 2-3 kelime).
4. ASLA 0 KALORİ DÖNDÜRME:
   - Su, sade çay veya sade filtre kahve dışındaki her yiyecek için estimated_grams, estimated_calories, estimated_protein, estimated_carbs ve estimated_fat değerlerini mutlaka gerçekçi pozitif sayılar olarak doldur."""

VISION_USER_PROMPT = (
    "Bu fotoğraftaki yiyecekleri analiz et ve SADECE aşağıdaki şemaya uygun geçerli tek bir JSON nesnesi döndür (ekstra metin veya markdown yazma):\n"
    '{"detected_items": [{"food_name": "Mantı", "estimated_grams": 250, "confidence": 0.92, '
    '"estimated_calories": 430, "estimated_protein": 15.0, "estimated_carbs": 58.0, '
    '"estimated_fat": 15.0, "estimated_fiber": 2.5, "allergens": ["gluten", "lactose"], "from_package_label": false}]}\n'
    "En fazla 6 ana öğe döndür; paket üzerinde gramaj/kalori yazıyorsa doğrudan paketten oku."
)


class _Yemek(BaseModel):
    food_name: str
    estimated_grams: int = Field(default=100, ge=1)
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)
    estimated_calories: Optional[float] = None
    estimated_protein: Optional[float] = None
    estimated_carbs: Optional[float] = None
    estimated_fat: Optional[float] = None
    estimated_fiber: Optional[float] = None
    allergens: Optional[List[str]] = None
    from_package_label: bool = False


class _Tespit(BaseModel):
    detected_items: list[_Yemek]


def _norm_tr(text: str) -> str:
    return (
        (text or "")
        .replace("İ", "i")
        .replace("I", "ı")
        .lower()
        .replace("ı", "i")
        .replace("ğ", "g")
        .replace("ü", "u")
        .replace("ş", "s")
        .replace("ö", "o")
        .replace("ç", "c")
        .strip()
    )


def _extract_json_str(raw: str) -> str:
    text = strip_think_tags(raw)
    text = re.sub(r"```(?:json)?", "", text, flags=re.IGNORECASE).replace("```", "").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end >= start:
        return text[start : end + 1]
    return text


# 100 g başına referans besin tablosu (TürKomp / USDA ortalamaları)
TURKISH_NUTRITION_DB: Dict[str, Dict[str, Any]] = {
    # Paketli / Hazır & Tahıl / Hamur İşi
    "hazir noodle":    {"calories": 450, "protein": 9.5,  "carbs": 63.0, "fat": 17.5, "fiber": 2.5, "allergens": ["gluten"]},
    "noodle":          {"calories": 450, "protein": 9.5,  "carbs": 63.0, "fat": 17.5, "fiber": 2.5, "allergens": ["gluten"]},
    "instant noodle":  {"calories": 450, "protein": 9.5,  "carbs": 63.0, "fat": 17.5, "fiber": 2.5, "allergens": ["gluten"]},
    "eriste":          {"calories": 360, "protein": 12.0, "carbs": 71.0, "fat": 2.5,  "fiber": 3.0, "allergens": ["gluten"]},
    "manti":           {"calories": 175, "protein": 6.5,  "carbs": 23.0, "fat": 6.2,  "fiber": 1.2, "allergens": ["gluten", "lactose"]},
    "makarna":         {"calories": 158, "protein": 5.8,  "carbs": 31.0, "fat": 1.0,  "fiber": 1.8, "allergens": ["gluten"]},
    "pilav":           {"calories": 145, "protein": 2.8,  "carbs": 28.0, "fat": 2.4,  "fiber": 0.4, "allergens": []},
    "bulgur":          {"calories": 120, "protein": 3.6,  "carbs": 22.0, "fat": 1.8,  "fiber": 4.5, "allergens": ["gluten"]},
    "kinoa":           {"calories": 120, "protein": 4.4,  "carbs": 21.3, "fat": 1.9,  "fiber": 2.8, "allergens": []},
    "yulaf":           {"calories": 370, "protein": 13.0, "carbs": 62.0, "fat": 7.0,  "fiber": 10.0, "allergens": ["gluten"]},
    "ekmek":           {"calories": 250, "protein": 9.0,  "carbs": 48.0, "fat": 2.5,  "fiber": 4.0, "allergens": ["gluten"]},
    "simit":           {"calories": 295, "protein": 9.5,  "carbs": 55.0, "fat": 4.5,  "fiber": 3.0, "allergens": ["gluten"]},
    "pogaca":          {"calories": 340, "protein": 7.5,  "carbs": 42.0, "fat": 15.5, "fiber": 1.8, "allergens": ["gluten", "lactose", "egg"]},
    "borek":           {"calories": 285, "protein": 9.0,  "carbs": 31.0, "fat": 14.0, "fiber": 1.5, "allergens": ["gluten", "lactose", "egg"]},
    "tost":            {"calories": 275, "protein": 12.5, "carbs": 30.0, "fat": 11.5, "fiber": 2.0, "allergens": ["gluten", "lactose"]},
    "sandvic":         {"calories": 235, "protein": 10.5, "carbs": 28.0, "fat": 9.0,  "fiber": 2.2, "allergens": ["gluten"]},
    "lahmacun":        {"calories": 225, "protein": 10.0, "carbs": 29.0, "fat": 7.5,  "fiber": 2.0, "allergens": ["gluten"]},
    "pide":            {"calories": 265, "protein": 11.5, "carbs": 33.0, "fat": 9.5,  "fiber": 1.8, "allergens": ["gluten"]},
    "pizza":           {"calories": 266, "protein": 11.0, "carbs": 33.0, "fat": 10.0, "fiber": 2.3, "allergens": ["gluten", "lactose"]},
    "hamburger":       {"calories": 255, "protein": 13.5, "carbs": 24.0, "fat": 11.5, "fiber": 1.5, "allergens": ["gluten"]},
    "krep":            {"calories": 215, "protein": 6.5,  "carbs": 28.0, "fat": 8.5,  "fiber": 1.0, "allergens": ["gluten", "egg", "lactose"]},

    # Kahvaltılıklar & Süt Ürünleri
    "menemen":         {"calories": 115, "protein": 6.5,  "carbs": 4.2,  "fat": 8.0,  "fiber": 1.1, "allergens": ["egg"]},
    "omlet":           {"calories": 165, "protein": 11.5, "carbs": 1.5,  "fat": 12.5, "fiber": 0.0, "allergens": ["egg"]},
    "yumurta":         {"calories": 155, "protein": 13.0, "carbs": 1.1,  "fat": 11.0, "fiber": 0.0, "allergens": ["egg"]},
    "kasar":           {"calories": 350, "protein": 26.0, "carbs": 1.5,  "fat": 27.0, "fiber": 0.0, "allergens": ["lactose"]},
    "lor":             {"calories": 115, "protein": 14.0, "carbs": 3.0,  "fat": 5.0,  "fiber": 0.0, "allergens": ["lactose"]},
    "peynir":          {"calories": 265, "protein": 18.0, "carbs": 2.5,  "fat": 20.5, "fiber": 0.0, "allergens": ["lactose"]},
    "zeytin":          {"calories": 145, "protein": 1.0,  "carbs": 3.8,  "fat": 14.5, "fiber": 3.2, "allergens": []},
    "sucuk":           {"calories": 390, "protein": 19.0, "carbs": 1.5,  "fat": 34.0, "fiber": 0.0, "allergens": []},
    "salam":           {"calories": 310, "protein": 14.0, "carbs": 2.0,  "fat": 27.0, "fiber": 0.0, "allergens": []},
    "bal":             {"calories": 304, "protein": 0.3,  "carbs": 82.0, "fat": 0.0,  "fiber": 0.2, "allergens": []},
    "recel":           {"calories": 260, "protein": 0.4,  "carbs": 65.0, "fat": 0.1,  "fiber": 1.0, "allergens": []},
    "tereyagi":        {"calories": 717, "protein": 0.9,  "carbs": 0.1,  "fat": 81.0, "fiber": 0.0, "allergens": ["lactose"]},
    "kaymak":          {"calories": 580, "protein": 2.0,  "carbs": 2.5,  "fat": 62.0, "fiber": 0.0, "allergens": ["lactose"]},
    "yogurt":          {"calories": 65,  "protein": 3.8,  "carbs": 4.8,  "fat": 3.5,  "fiber": 0.0, "allergens": ["lactose"]},
    "cacik":           {"calories": 48,  "protein": 2.5,  "carbs": 3.5,  "fat": 2.5,  "fiber": 0.4, "allergens": ["lactose"]},
    "sut":             {"calories": 60,  "protein": 3.2,  "carbs": 4.8,  "fat": 3.1,  "fiber": 0.0, "allergens": ["lactose"]},
    "ayran":           {"calories": 37,  "protein": 2.0,  "carbs": 2.7,  "fat": 2.0,  "fiber": 0.0, "allergens": ["lactose"]},
    "kefir":           {"calories": 55,  "protein": 3.3,  "carbs": 4.5,  "fat": 2.5,  "fiber": 0.0, "allergens": ["lactose"]},
    "kahvalti":        {"calories": 195, "protein": 9.5,  "carbs": 16.0, "fat": 10.5, "fiber": 2.0, "allergens": ["lactose", "egg", "gluten"]},

    # Et, Tavuk, Balık & Ana Yemekler
    "tavuk":           {"calories": 165, "protein": 31.0, "carbs": 0.0,  "fat": 3.6,  "fiber": 0.0, "allergens": []},
    "hindi":           {"calories": 150, "protein": 29.0, "carbs": 0.0,  "fat": 3.0,  "fiber": 0.0, "allergens": []},
    "kofte":           {"calories": 225, "protein": 17.5, "carbs": 6.5,  "fat": 14.5, "fiber": 0.5, "allergens": ["gluten"]},
    "doner":           {"calories": 215, "protein": 21.0, "carbs": 3.5,  "fat": 13.0, "fiber": 0.0, "allergens": []},
    "iskender":        {"calories": 210, "protein": 12.0, "carbs": 18.0, "fat": 10.5, "fiber": 1.0, "allergens": ["gluten", "lactose"]},
    "kebap":           {"calories": 240, "protein": 19.5, "carbs": 3.0,  "fat": 16.5, "fiber": 0.4, "allergens": []},
    "et":              {"calories": 210, "protein": 26.0, "carbs": 0.0,  "fat": 11.5, "fiber": 0.0, "allergens": []},
    "somon":           {"calories": 208, "protein": 20.0, "carbs": 0.0,  "fat": 13.0, "fiber": 0.0, "allergens": ["seafood"]},
    "ton baligi":      {"calories": 145, "protein": 25.0, "carbs": 0.0,  "fat": 4.5,  "fiber": 0.0, "allergens": ["seafood"]},
    "balik":           {"calories": 160, "protein": 22.0, "carbs": 0.0,  "fat": 7.5,  "fiber": 0.0, "allergens": ["seafood"]},
    "kuru fasulye":    {"calories": 130, "protein": 7.5,  "carbs": 18.5, "fat": 2.8,  "fiber": 6.0, "allergens": []},
    "nohut":           {"calories": 145, "protein": 7.8,  "carbs": 21.0, "fat": 3.2,  "fiber": 6.2, "allergens": []},
    "mercimek":        {"calories": 95,  "protein": 5.5,  "carbs": 14.0, "fat": 2.0,  "fiber": 3.8, "allergens": []},
    "corba":           {"calories": 72,  "protein": 3.2,  "carbs": 10.5, "fat": 2.0,  "fiber": 1.8, "allergens": []},
    "karniyarik":      {"calories": 145, "protein": 7.0,  "carbs": 7.5,  "fat": 9.8,  "fiber": 2.5, "allergens": []},
    "sarma":           {"calories": 150, "protein": 3.5,  "carbs": 21.0, "fat": 5.5,  "fiber": 2.8, "allergens": []},
    "dolma":           {"calories": 135, "protein": 4.0,  "carbs": 17.0, "fat": 5.2,  "fiber": 2.4, "allergens": []},

    # Sebze & Salata & Patates
    "patates kizart":  {"calories": 312, "protein": 3.4,  "carbs": 41.0, "fat": 15.0, "fiber": 3.8, "allergens": []},
    "patates":         {"calories": 95,  "protein": 2.0,  "carbs": 20.0, "fat": 1.0,  "fiber": 2.2, "allergens": []},
    "domates":         {"calories": 18,  "protein": 0.9,  "carbs": 3.9,  "fat": 0.2,  "fiber": 1.2, "allergens": []},
    "salatalik":       {"calories": 15,  "protein": 0.7,  "carbs": 3.6,  "fat": 0.1,  "fiber": 0.5, "allergens": []},
    "biber":           {"calories": 24,  "protein": 0.9,  "carbs": 5.0,  "fat": 0.2,  "fiber": 1.7, "allergens": []},
    "sogus":           {"calories": 20,  "protein": 0.9,  "carbs": 4.0,  "fat": 0.2,  "fiber": 1.3, "allergens": []},
    "salata":          {"calories": 45,  "protein": 1.4,  "carbs": 5.0,  "fat": 2.2,  "fiber": 2.0, "allergens": []},
    "yesillik":        {"calories": 22,  "protein": 1.8,  "carbs": 3.5,  "fat": 0.3,  "fiber": 2.2, "allergens": []},
    "brokoli":         {"calories": 35,  "protein": 2.8,  "carbs": 6.6,  "fat": 0.4,  "fiber": 2.6, "allergens": []},
    "ispanak":         {"calories": 55,  "protein": 2.8,  "carbs": 4.5,  "fat": 2.8,  "fiber": 2.4, "allergens": []},
    "fasulye":         {"calories": 75,  "protein": 2.2,  "carbs": 7.5,  "fat": 3.8,  "fiber": 3.0, "allergens": []},
    "sebze":           {"calories": 65,  "protein": 2.0,  "carbs": 7.5,  "fat": 3.0,  "fiber": 2.5, "allergens": []},
    "avokado":         {"calories": 160, "protein": 2.0,  "carbs": 8.5,  "fat": 14.7, "fiber": 6.7, "allergens": []},

    # Meyve, Kuruyemiş & Atıştırmalık
    "elma":            {"calories": 52,  "protein": 0.3,  "carbs": 14.0, "fat": 0.2,  "fiber": 2.4, "allergens": []},
    "muz":             {"calories": 89,  "protein": 1.1,  "carbs": 23.0, "fat": 0.3,  "fiber": 2.6, "allergens": []},
    "portakal":        {"calories": 47,  "protein": 0.9,  "carbs": 12.0, "fat": 0.1,  "fiber": 2.4, "allergens": []},
    "cilek":           {"calories": 32,  "protein": 0.7,  "carbs": 7.7,  "fat": 0.3,  "fiber": 2.0, "allergens": []},
    "badem":           {"calories": 579, "protein": 21.0, "carbs": 21.6, "fat": 49.9, "fiber": 12.5, "allergens": ["nuts"]},
    "ceviz":           {"calories": 654, "protein": 15.2, "carbs": 13.7, "fat": 65.2, "fiber": 6.7, "allergens": ["nuts"]},
    "findik":          {"calories": 628, "protein": 15.0, "carbs": 16.7, "fat": 60.8, "fiber": 9.7, "allergens": ["nuts"]},
    "fistik":          {"calories": 567, "protein": 25.8, "carbs": 16.1, "fat": 49.2, "fiber": 8.5, "allergens": ["peanut"]},
    "cikolata":        {"calories": 540, "protein": 6.5,  "carbs": 56.0, "fat": 31.0, "fiber": 5.0, "allergens": ["lactose"]},
    "biskuvi":         {"calories": 465, "protein": 7.0,  "carbs": 68.0, "fat": 18.0, "fiber": 2.5, "allergens": ["gluten"]},
    "cips":            {"calories": 530, "protein": 6.5,  "carbs": 52.0, "fat": 33.0, "fiber": 4.0, "allergens": []},
    "baklava":         {"calories": 428, "protein": 6.5,  "carbs": 52.0, "fat": 22.0, "fiber": 2.0, "allergens": ["gluten", "nuts"]},
    "sutlac":          {"calories": 145, "protein": 3.8,  "carbs": 24.0, "fat": 3.5,  "fiber": 0.3, "allergens": ["lactose"]},
    "cay":             {"calories": 1,   "protein": 0.0,  "carbs": 0.2,  "fat": 0.0,  "fiber": 0.0, "allergens": []},
    "kahve":           {"calories": 2,   "protein": 0.1,  "carbs": 0.3,  "fat": 0.0,  "fiber": 0.0, "allergens": []},
}


class FoodDetectorEngine:
    def __init__(self, model: Optional[str] = None):
        self.model = model or get_configured_vision_model() or "auto"
        self.nutrition_db = TURKISH_NUTRITION_DB

    @property
    def base_api_url(self) -> str:
        return get_base_api_url()

    def _to_data_url(self, image_base64: str) -> str:
        cleaned = image_base64.strip()
        if cleaned.startswith("data:"):
            return cleaned
        return f"data:image/jpeg;base64,{cleaned}"

    def _tabloda_bul(self, food_name: str) -> Optional[Dict[str, Any]]:
        """Turkish-normalized longest-key match so 'hazir noodle' matches before 'noodle'."""
        norm = _norm_tr(food_name)
        best_key = ""
        best_val: Optional[Dict[str, Any]] = None
        for anahtar, degerler in self.nutrition_db.items():
            if anahtar in norm and len(anahtar) > len(best_key):
                best_key = anahtar
                best_val = degerler
        return best_val

    def _resolve_item_nutrition(self, y: _Yemek) -> Dict[str, Any]:
        besin = self._tabloda_bul(y.food_name)
        oran = y.estimated_grams / 100.0
        has_llm_kcal = y.estimated_calories is not None and y.estimated_calories > 0

        # 1. If the Vision LLM read a packaged product label directly and provided valid calories, honor it.
        if y.from_package_label and has_llm_kcal:
            protein = round(max(0.0, y.estimated_protein or 0.0), 1)
            carbs = round(max(0.0, y.estimated_carbs or 0.0), 1)
            fat = round(max(0.0, y.estimated_fat or 0.0), 1)
            calories = round(y.estimated_calories or 0.0)
            # If LLM gave calories from package but missed macros, borrow ratio from table if matched
            if (protein + carbs + fat) == 0 and besin:
                protein = round(besin["protein"] * oran, 1)
                carbs = round(besin["carbs"] * oran, 1)
                fat = round(besin["fat"] * oran, 1)
            fiber = round(max(0.0, y.estimated_fiber if y.estimated_fiber is not None else (besin["fiber"] * oran if besin else 0.0)), 1)
            allergens = y.allergens if y.allergens is not None else (besin["allergens"] if besin else [])
            return {
                "calories": calories,
                "protein": protein,
                "carbs": carbs,
                "fat": fat,
                "fiber": fiber,
                "allergens": allergens,
                "in_nutrition_db": besin is not None,
                "nutrition_source": "package_label",
            }

        # 2. Prefer verified Turkish/USDA table when matched
        if besin is not None:
            return {
                "calories": round(besin["calories"] * oran),
                "protein": round(besin["protein"] * oran, 1),
                "carbs": round(besin["carbs"] * oran, 1),
                "fat": round(besin["fat"] * oran, 1),
                "fiber": round(besin.get("fiber", 0.0) * oran, 1),
                "allergens": y.allergens if y.allergens else list(besin.get("allergens", [])),
                "in_nutrition_db": True,
                "nutrition_source": "nutrition_table",
            }

        # 3. Fallback to Vision LLM's own macro estimate (so unknown dishes NEVER return 0 kcal!)
        protein = round(max(0.0, y.estimated_protein or 0.0), 1)
        carbs = round(max(0.0, y.estimated_carbs or 0.0), 1)
        fat = round(max(0.0, y.estimated_fat or 0.0), 1)
        macro_kcal = (protein * 4.0) + (carbs * 4.0) + (fat * 9.0)
        calories = round(y.estimated_calories if has_llm_kcal else macro_kcal)

        # Final safety floor for completely unrecognized non-beverage food with missing LLM numbers
        norm_name = _norm_tr(y.food_name)
        is_zero_drink = any(k in norm_name for k in ("su", "water", "cay", "kahve", "soda", "maden suyu"))
        if calories <= 0 and not is_zero_drink:
            calories = max(25, round(150.0 * oran))
            protein = round((calories * 0.20) / 4.0, 1)
            carbs = round((calories * 0.50) / 4.0, 1)
            fat = round((calories * 0.30) / 9.0, 1)

        return {
            "calories": calories,
            "protein": protein,
            "carbs": carbs,
            "fat": fat,
            "fiber": round(max(0.0, y.estimated_fiber or 0.0), 1),
            "allergens": list(y.allergens or []),
            "in_nutrition_db": False,
            "nutrition_source": "vision_estimate",
        }

    def analyze_image(self, image_base64: str) -> Dict[str, Any]:
        data_url = self._to_data_url(image_base64)
        messages = [
            {"role": "system", "content": VISION_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": VISION_USER_PROMPT},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            },
        ]
        raw_reply, used_model = chat_completion_sync(
            messages,
            model=self.model,
            temperature=0.0,
            max_tokens=1024,
        )
        json_str = _extract_json_str(raw_reply)
        parsed = json.loads(json_str)
        tespit = _Tespit.model_validate(parsed)

        items = []
        # Cap at 6 main items to keep breakfast/mixed plates readable and uncluttered
        for y in tespit.detected_items[:6]:
            nut = self._resolve_item_nutrition(y)
            items.append({
                "food_name": y.food_name.strip(),
                "estimated_grams": y.estimated_grams,
                "confidence": round(min(max(y.confidence, 0.0), 1.0), 2),
                "calories": nut["calories"],
                "protein": nut["protein"],
                "carbs": nut["carbs"],
                "fat": nut["fat"],
                "fiber": nut["fiber"],
                "allergens": nut["allergens"],
                "in_nutrition_db": nut["in_nutrition_db"],
                "nutrition_source": nut["nutrition_source"],
            })

        return {
            "detected_items": items,
            "total_calories": sum(i["calories"] for i in items),
            "total_protein": round(sum(i["protein"] for i in items), 1),
            "total_carbs": round(sum(i["carbs"] for i in items), 1),
            "total_fat": round(sum(i["fat"] for i in items), 1),
            "method": f"openai-compat:{used_model}+turkish_nutrition_db",
        }
