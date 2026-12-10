"""
Barcode (EAN-13 / EAN-8 / UPC) & QR Code Nutrition Lookup Service.

Supports:
  1. Direct numeric barcodes (e.g. 8690637012345) via Open Food Facts API v2 + Turkish catalog
  2. GS1 Digital Link / URL QR codes (extracts embedded 8-14 digit GTIN/EAN)
  3. Structured JSON QR nutrition payloads (e.g. {"name": "...", "calories": 210, ...})
  4. In-memory TTL cache to avoid repeated external API calls
"""

from collections import OrderedDict
import json
import math
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

BARCODE_DISCLAIMER = "Barkod/QR besin değerleri Open Food Facts ve ürün etiket verilerine dayanmaktadır; tıbbi tavsiye değildir."

# Verified Turkish packaged-food fallback database (matches mobile/src/services/openFoodFacts.ts)
LOCAL_BARCODE_PRODUCTS: Dict[str, Dict[str, Any]] = {
    "8690637012345": {
        "name": "Sütaş Protein Sütü (330ml - Çikolatalı)",
        "brand": "Sütaş",
        "image_url": "https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=600&q=80",
        "serving_grams": 330.0,
        "calories": 198.0,
        "protein": 26.4,
        "carbs": 14.8,
        "fat": 1.6,
        "fiber": 0.5,
        "allergens": ["lactose"],
    },
    "8690504123456": {
        "name": "Züber Fıstık Ezmeli Meyve Barı (40g)",
        "brand": "Züber",
        "image_url": "https://images.unsplash.com/photo-1622484214647-758b9cf2a255?auto=format&fit=crop&w=600&q=80",
        "serving_grams": 40.0,
        "calories": 154.0,
        "protein": 4.8,
        "carbs": 21.0,
        "fat": 5.8,
        "fiber": 3.2,
        "allergens": ["peanut"],
    },
    "8690526012345": {
        "name": "Pınar Protein Süt (500ml - Vanilyalı)",
        "brand": "Pınar",
        "image_url": "https://images.unsplash.com/photo-1528750997573-59b89d56f4f7?auto=format&fit=crop&w=600&q=80",
        "serving_grams": 500.0,
        "calories": 250.0,
        "protein": 30.0,
        "carbs": 22.5,
        "fat": 2.5,
        "fiber": 0.0,
        "allergens": ["lactose"],
    },
    "8690574001234": {
        "name": "Eti Lifalif Yulaf Ezmesi (100g)",
        "brand": "Eti Lifalif",
        "image_url": "https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=600&q=80",
        "serving_grams": 100.0,
        "calories": 356.0,
        "protein": 12.5,
        "carbs": 60.0,
        "fat": 7.0,
        "fiber": 9.5,
        "allergens": ["gluten"],
    },
}

_ALLERGEN_MAP: Dict[str, str] = {
    "gluten": "gluten",
    "wheat": "gluten",
    "milk": "lactose",
    "dairy": "lactose",
    "lactose": "lactose",
    "peanut": "peanut",
    "peanuts": "peanut",
    "egg": "egg",
    "eggs": "egg",
    "fish": "seafood",
    "crustaceans": "seafood",
    "molluscs": "seafood",
    "soybeans": "soy",
    "soy": "soy",
    "nuts": "nuts",
    "tree-nuts": "nuts",
}

_CACHE_TTL_SECONDS = 3600
_MAX_CACHE_ENTRIES = 1024
_cache: OrderedDict[str, Tuple[float, Dict[str, Any]]] = OrderedDict()
_search_cache: OrderedDict[str, Tuple[float, List[Dict[str, Any]]]] = OrderedDict()


def _cache_get(store: OrderedDict[str, Tuple[float, Any]], key: str, now: float) -> Optional[Any]:
    entry = store.get(key)
    if not entry:
        return None
    if (now - entry[0]) >= _CACHE_TTL_SECONDS:
        store.pop(key, None)
        return None
    store.move_to_end(key)
    return entry[1]


def _cache_set(store: OrderedDict[str, Tuple[float, Any]], key: str, value: Any, now: float) -> None:
    store[key] = (now, value)
    store.move_to_end(key)
    while len(store) > _MAX_CACHE_ENTRIES:
        store.popitem(last=False)

_GS1_GTIN_RE = re.compile(r"/01/0?(\d{8,13})(?:[/?#]|$)")
_DIGITS_BARCODE_RE = re.compile(r"(?<!\d)(\d{8,14})(?!\d)")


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


# Expanded Turkish foods catalog (per-100g TürKomp / USDA reference values)
TURKISH_FOODS_CATALOG: List[Dict[str, Any]] = [
    # Kahvaltı & Süt Ürünleri
    {"id": "tr-haslanmis-yumurta", "name": "Haşlanmış Yumurta", "category": "Kahvaltı", "default_grams": 55.0, "calories_per_100g": 155.0, "protein_per_100g": 13.0, "carbs_per_100g": 1.1, "fat_per_100g": 11.0, "fiber_per_100g": 0.0, "allergens": ["egg"]},
    {"id": "tr-menemen", "name": "Menemen", "category": "Kahvaltı", "default_grams": 220.0, "calories_per_100g": 115.0, "protein_per_100g": 6.5, "carbs_per_100g": 4.2, "fat_per_100g": 8.0, "fiber_per_100g": 1.1, "allergens": ["egg"]},
    {"id": "tr-sahanda-yumurta", "name": "Sahanda Yumurta", "category": "Kahvaltı", "default_grams": 100.0, "calories_per_100g": 196.0, "protein_per_100g": 13.6, "carbs_per_100g": 0.8, "fat_per_100g": 15.0, "fiber_per_100g": 0.0, "allergens": ["egg"]},
    {"id": "tr-beyaz-peynir", "name": "Beyaz Peynir (Az Yağlı)", "category": "Kahvaltı", "default_grams": 30.0, "calories_per_100g": 230.0, "protein_per_100g": 18.5, "carbs_per_100g": 2.5, "fat_per_100g": 16.5, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-kasar-peyniri", "name": "Kaşar Peyniri", "category": "Kahvaltı", "default_grams": 30.0, "calories_per_100g": 350.0, "protein_per_100g": 26.0, "carbs_per_100g": 1.5, "fat_per_100g": 27.0, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-lor-peyniri", "name": "Lor Peyniri", "category": "Kahvaltı", "default_grams": 50.0, "calories_per_100g": 115.0, "protein_per_100g": 14.0, "carbs_per_100g": 3.0, "fat_per_100g": 5.0, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-siyah-zeytin", "name": "Siyah Zeytin", "category": "Kahvaltı", "default_grams": 25.0, "calories_per_100g": 145.0, "protein_per_100g": 1.0, "carbs_per_100g": 3.8, "fat_per_100g": 14.5, "fiber_per_100g": 3.2, "allergens": []},
    {"id": "tr-simit", "name": "Simit", "category": "Kahvaltı", "default_grams": 100.0, "calories_per_100g": 295.0, "protein_per_100g": 9.5, "carbs_per_100g": 55.0, "fat_per_100g": 4.5, "fiber_per_100g": 3.0, "allergens": ["gluten"]},
    {"id": "tr-kasarli-tost", "name": "Kaşarlı Tost", "category": "Kahvaltı", "default_grams": 140.0, "calories_per_100g": 275.0, "protein_per_100g": 12.5, "carbs_per_100g": 30.0, "fat_per_100g": 11.5, "fiber_per_100g": 2.0, "allergens": ["gluten", "lactose"]},
    {"id": "tr-yulaf-ezmesi", "name": "Yulaf Ezmesi", "category": "Kahvaltı", "default_grams": 50.0, "calories_per_100g": 370.0, "protein_per_100g": 13.0, "carbs_per_100g": 62.0, "fat_per_100g": 7.0, "fiber_per_100g": 10.0, "allergens": ["gluten"]},
    {"id": "tr-tam-bugday-ekmegi", "name": "Tam Buğday Ekmeği", "category": "Tahıl & Ekmek", "default_grams": 50.0, "calories_per_100g": 247.0, "protein_per_100g": 9.5, "carbs_per_100g": 44.0, "fat_per_100g": 3.2, "fiber_per_100g": 6.8, "allergens": ["gluten"]},
    {"id": "tr-yogurt", "name": "Yoğurt (Tam Yağlı)", "category": "Süt Ürünleri", "default_grams": 200.0, "calories_per_100g": 65.0, "protein_per_100g": 3.8, "carbs_per_100g": 4.8, "fat_per_100g": 3.5, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-suzme-yogurt", "name": "Süzme Yoğurt", "category": "Süt Ürünleri", "default_grams": 150.0, "calories_per_100g": 118.0, "protein_per_100g": 6.5, "carbs_per_100g": 5.0, "fat_per_100g": 8.0, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-ayran", "name": "Ayran", "category": "İçecek", "default_grams": 200.0, "calories_per_100g": 37.0, "protein_per_100g": 2.0, "carbs_per_100g": 2.7, "fat_per_100g": 2.0, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-kefir", "name": "Kefir (Sade)", "category": "Süt Ürünleri", "default_grams": 200.0, "calories_per_100g": 55.0, "protein_per_100g": 3.3, "carbs_per_100g": 4.5, "fat_per_100g": 2.5, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-sut-yarim-yagli", "name": "Yarım Yağlı Süt", "category": "Süt Ürünleri", "default_grams": 200.0, "calories_per_100g": 46.0, "protein_per_100g": 3.3, "carbs_per_100g": 4.8, "fat_per_100g": 1.5, "fiber_per_100g": 0.0, "allergens": ["lactose"]},
    {"id": "tr-sutas-protein-sut", "name": "Sütaş Protein Sütü (Çikolatalı)", "category": "Paketli Ürün", "default_grams": 330.0, "calories_per_100g": 60.0, "protein_per_100g": 8.0, "carbs_per_100g": 4.5, "fat_per_100g": 0.5, "fiber_per_100g": 0.2, "allergens": ["lactose"]},
    {"id": "tr-bal", "name": "Çiçek Balı", "category": "Kahvaltı", "default_grams": 20.0, "calories_per_100g": 304.0, "protein_per_100g": 0.3, "carbs_per_100g": 82.0, "fat_per_100g": 0.0, "fiber_per_100g": 0.2, "allergens": []},
    # Çorba & Türk Ana Yemekleri
    {"id": "tr-mercimek-corbasi", "name": "Mercimek Çorbası", "category": "Çorba", "default_grams": 250.0, "calories_per_100g": 72.0, "protein_per_100g": 4.2, "carbs_per_100g": 10.5, "fat_per_100g": 1.6, "fiber_per_100g": 2.4, "allergens": []},
    {"id": "tr-ezogelin-corbasi", "name": "Ezogelin Çorbası", "category": "Çorba", "default_grams": 250.0, "calories_per_100g": 78.0, "protein_per_100g": 3.8, "carbs_per_100g": 12.0, "fat_per_100g": 1.8, "fiber_per_100g": 2.2, "allergens": ["gluten"]},
    {"id": "tr-tarhana-corbasi", "name": "Tarhana Çorbası", "category": "Çorba", "default_grams": 250.0, "calories_per_100g": 68.0, "protein_per_100g": 2.9, "carbs_per_100g": 10.2, "fat_per_100g": 1.8, "fiber_per_100g": 1.5, "allergens": ["gluten", "lactose"]},
    {"id": "tr-manti", "name": "Yoğurtlu Mantı", "category": "Ana Yemek", "default_grams": 250.0, "calories_per_100g": 175.0, "protein_per_100g": 6.5, "carbs_per_100g": 23.0, "fat_per_100g": 6.2, "fiber_per_100g": 1.2, "allergens": ["gluten", "lactose"]},
    {"id": "tr-kuru-fasulye", "name": "Kuru Fasulye", "category": "Ana Yemek", "default_grams": 250.0, "calories_per_100g": 130.0, "protein_per_100g": 7.5, "carbs_per_100g": 18.5, "fat_per_100g": 2.8, "fiber_per_100g": 6.0, "allergens": []},
    {"id": "tr-nohut-yemegi", "name": "Nohut Yemeği", "category": "Ana Yemek", "default_grams": 250.0, "calories_per_100g": 145.0, "protein_per_100g": 7.8, "carbs_per_100g": 21.0, "fat_per_100g": 3.2, "fiber_per_100g": 6.2, "allergens": []},
    {"id": "tr-karniyarik", "name": "Karnıyarık", "category": "Ana Yemek", "default_grams": 220.0, "calories_per_100g": 145.0, "protein_per_100g": 7.0, "carbs_per_100g": 7.5, "fat_per_100g": 9.8, "fiber_per_100g": 2.5, "allergens": []},
    {"id": "tr-taze-fasulye", "name": "Zeytinyağlı Taze Fasulye", "category": "Sebze & Salata", "default_grams": 200.0, "calories_per_100g": 75.0, "protein_per_100g": 2.2, "carbs_per_100g": 7.5, "fat_per_100g": 3.8, "fiber_per_100g": 3.0, "allergens": []},
    {"id": "tr-yaprak-sarma", "name": "Zeytinyağlı Yaprak Sarma", "category": "Ana Yemek", "default_grams": 150.0, "calories_per_100g": 150.0, "protein_per_100g": 3.5, "carbs_per_100g": 21.0, "fat_per_100g": 5.5, "fiber_per_100g": 2.8, "allergens": []},
    {"id": "tr-lahmacun", "name": "Lahmacun", "category": "Ana Yemek", "default_grams": 150.0, "calories_per_100g": 225.0, "protein_per_100g": 10.0, "carbs_per_100g": 29.0, "fat_per_100g": 7.5, "fiber_per_100g": 2.0, "allergens": ["gluten"]},
    {"id": "tr-kiymali-pide", "name": "Kıymalı Pide", "category": "Ana Yemek", "default_grams": 220.0, "calories_per_100g": 265.0, "protein_per_100g": 11.5, "carbs_per_100g": 33.0, "fat_per_100g": 9.5, "fiber_per_100g": 1.8, "allergens": ["gluten"]},
    {"id": "tr-su-boregi", "name": "Peynirli Su Böreği", "category": "Hamur İşi", "default_grams": 150.0, "calories_per_100g": 285.0, "protein_per_100g": 9.0, "carbs_per_100g": 31.0, "fat_per_100g": 14.0, "fiber_per_100g": 1.5, "allergens": ["gluten", "lactose", "egg"]},
    {"id": "tr-iskender", "name": "İskender Kebap", "category": "Et & Tavuk", "default_grams": 350.0, "calories_per_100g": 210.0, "protein_per_100g": 12.0, "carbs_per_100g": 18.0, "fat_per_100g": 10.5, "fiber_per_100g": 1.0, "allergens": ["gluten", "lactose"]},
    {"id": "tr-izgara-kofte", "name": "Izgara Köfte", "category": "Et & Tavuk", "default_grams": 150.0, "calories_per_100g": 225.0, "protein_per_100g": 17.5, "carbs_per_100g": 6.5, "fat_per_100g": 14.5, "fiber_per_100g": 0.5, "allergens": ["gluten"]},
    {"id": "tr-tavuk-doner", "name": "Tavuk Döner (Porsiyon)", "category": "Et & Tavuk", "default_grams": 150.0, "calories_per_100g": 185.0, "protein_per_100g": 24.0, "carbs_per_100g": 2.5, "fat_per_100g": 8.5, "fiber_per_100g": 0.0, "allergens": []},
    {"id": "tr-et-doner", "name": "Et Döner (Porsiyon)", "category": "Et & Tavuk", "default_grams": 150.0, "calories_per_100g": 225.0, "protein_per_100g": 21.0, "carbs_per_100g": 3.5, "fat_per_100g": 14.0, "fiber_per_100g": 0.0, "allergens": []},
    # Protein & Tahıllar
    {"id": "tr-izgara-tavuk", "name": "Izgara Tavuk Göğsü", "category": "Et & Tavuk", "default_grams": 180.0, "calories_per_100g": 165.0, "protein_per_100g": 31.0, "carbs_per_100g": 0.0, "fat_per_100g": 3.6, "fiber_per_100g": 0.0, "allergens": []},
    {"id": "tr-firin-somon", "name": "Fırın Somon", "category": "Balık", "default_grams": 180.0, "calories_per_100g": 208.0, "protein_per_100g": 20.0, "carbs_per_100g": 0.0, "fat_per_100g": 13.0, "fiber_per_100g": 0.0, "allergens": ["seafood"]},
    {"id": "tr-ton-baligi", "name": "Ton Balığı (Suda)", "category": "Balık", "default_grams": 100.0, "calories_per_100g": 116.0, "protein_per_100g": 25.5, "carbs_per_100g": 0.0, "fat_per_100g": 1.0, "fiber_per_100g": 0.0, "allergens": ["seafood"]},
    {"id": "tr-bulgur-pilavi", "name": "Bulgur Pilavı", "category": "Tahıl & Ekmek", "default_grams": 150.0, "calories_per_100g": 120.0, "protein_per_100g": 3.6, "carbs_per_100g": 22.0, "fat_per_100g": 1.8, "fiber_per_100g": 4.5, "allergens": ["gluten"]},
    {"id": "tr-pirinc-pilavi", "name": "Pirinç Pilavı", "category": "Tahıl & Ekmek", "default_grams": 150.0, "calories_per_100g": 145.0, "protein_per_100g": 2.8, "carbs_per_100g": 28.0, "fat_per_100g": 2.4, "fiber_per_100g": 0.4, "allergens": []},
    {"id": "tr-makarna", "name": "Haşlanmış Makarna", "category": "Tahıl & Ekmek", "default_grams": 180.0, "calories_per_100g": 158.0, "protein_per_100g": 5.8, "carbs_per_100g": 31.0, "fat_per_100g": 1.0, "fiber_per_100g": 1.8, "allergens": ["gluten"]},
    {"id": "tr-kinoa", "name": "Kinoa (Pişmiş)", "category": "Tahıl & Ekmek", "default_grams": 150.0, "calories_per_100g": 120.0, "protein_per_100g": 4.4, "carbs_per_100g": 21.3, "fat_per_100g": 1.9, "fiber_per_100g": 2.8, "allergens": []},
    {"id": "tr-hazir-noodle", "name": "Hazır Noodle", "category": "Paketli Ürün", "default_grams": 75.0, "calories_per_100g": 450.0, "protein_per_100g": 9.5, "carbs_per_100g": 63.0, "fat_per_100g": 17.5, "fiber_per_100g": 2.5, "allergens": ["gluten"]},
    # Sebze, Salata, Meyve & Kuruyemiş
    {"id": "tr-coban-salata", "name": "Çoban Salata", "category": "Sebze & Salata", "default_grams": 200.0, "calories_per_100g": 45.0, "protein_per_100g": 1.4, "carbs_per_100g": 5.0, "fat_per_100g": 2.2, "fiber_per_100g": 2.0, "allergens": []},
    {"id": "tr-cacik", "name": "Cacık", "category": "Sebze & Salata", "default_grams": 200.0, "calories_per_100g": 48.0, "protein_per_100g": 2.5, "carbs_per_100g": 3.5, "fat_per_100g": 2.5, "fiber_per_100g": 0.4, "allergens": ["lactose"]},
    {"id": "tr-avokado", "name": "Avokado", "category": "Sebze & Salata", "default_grams": 75.0, "calories_per_100g": 160.0, "protein_per_100g": 2.0, "carbs_per_100g": 8.5, "fat_per_100g": 14.7, "fiber_per_100g": 6.7, "allergens": []},
    {"id": "tr-elma", "name": "Elma", "category": "Meyve", "default_grams": 150.0, "calories_per_100g": 52.0, "protein_per_100g": 0.3, "carbs_per_100g": 14.0, "fat_per_100g": 0.2, "fiber_per_100g": 2.4, "allergens": []},
    {"id": "tr-muz", "name": "Muz", "category": "Meyve", "default_grams": 120.0, "calories_per_100g": 89.0, "protein_per_100g": 1.1, "carbs_per_100g": 23.0, "fat_per_100g": 0.3, "fiber_per_100g": 2.6, "allergens": []},
    {"id": "tr-cig-badem", "name": "Çiğ Badem", "category": "Kuruyemiş", "default_grams": 25.0, "calories_per_100g": 579.0, "protein_per_100g": 21.0, "carbs_per_100g": 21.6, "fat_per_100g": 49.9, "fiber_per_100g": 12.5, "allergens": ["nuts"]},
    {"id": "tr-ceviz-ici", "name": "Ceviz İçi", "category": "Kuruyemiş", "default_grams": 25.0, "calories_per_100g": 654.0, "protein_per_100g": 15.2, "carbs_per_100g": 13.7, "fat_per_100g": 65.2, "fiber_per_100g": 6.7, "allergens": ["nuts"]},
    {"id": "tr-zuber-bar", "name": "Züber Fıstık Ezmeli Meyve Barı", "category": "Paketli Ürün", "default_grams": 40.0, "calories_per_100g": 385.0, "protein_per_100g": 12.0, "carbs_per_100g": 52.5, "fat_per_100g": 14.5, "fiber_per_100g": 8.0, "allergens": ["peanut"]},
]


class BarcodeNotFoundError(Exception):
    """Raised when a scanned barcode/QR does not resolve to a known food product."""


def _parse_json_qr(raw: str) -> Optional[Dict[str, Any]]:
    text = raw.strip()
    if not (text.startswith("{") and text.endswith("}")):
        return None
    try:
        obj = json.loads(text)
    except ValueError:
        return None
    if not isinstance(obj, dict):
        return None
    name = obj.get("name") or obj.get("foodName") or obj.get("food_name") or obj.get("product")
    if not isinstance(name, str) or not name.strip():
        return None

    def _f(*keys: str, default: float = 0.0) -> float:
        for k in keys:
            v = obj.get(k)
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                return float(v)
        return default

    return {
        "barcode": str(obj.get("barcode") or "qr-json"),
        "resolved_code": str(obj.get("barcode") or "qr-json"),
        "source": "qr_json",
        "image_url": obj.get("imageUrl") or obj.get("image_url"),
        "food_name": name.strip(),
        "portion_grams": round(_f("portionGrams", "serving_grams", "grams", default=100.0), 1),
        "calories": round(_f("calories", "kcal", default=0.0), 1),
        "protein": round(_f("proteinGrams", "protein", default=0.0), 1),
        "carbs": round(_f("carbsGrams", "carbs", "carb", default=0.0), 1),
        "fat": round(_f("fatGrams", "fat", default=0.0), 1),
        "fiber": round(_f("fiberGrams", "fiber", default=0.0), 1),
        "allergens": [str(a) for a in obj["allergens"]] if isinstance(obj.get("allergens"), list) else None,
    }


def extract_barcode_from_raw(raw: str) -> str:
    """Extracts a clean numeric barcode from raw scanner data or GS1/product QR URLs."""
    cleaned = raw.strip()
    if cleaned.isdigit() and 8 <= len(cleaned) <= 14:
        return cleaned
    gs1 = _GS1_GTIN_RE.search(cleaned)
    if gs1:
        return gs1.group(1)
    # Remove leading zero from 14-digit GTIN-14 if it maps to EAN-13
    match = _DIGITS_BARCODE_RE.search(cleaned)
    if match:
        digits = match.group(1)
        if len(digits) == 14 and digits.startswith("0"):
            return digits[1:]
        return digits
    return cleaned


def _extract_allergens(prod: Dict[str, Any]) -> Optional[List[str]]:
    tags = prod.get("allergens_tags") or []
    if not isinstance(tags, list):
        return None
    found: List[str] = []
    for tag in tags:
        if not isinstance(tag, str):
            continue
        clean = tag.split(":")[-1].strip().lower()
        mapped = _ALLERGEN_MAP.get(clean)
        if mapped and mapped not in found:
            found.append(mapped)
    return found or None


def _num_from_nutriments(nutriments: Dict[str, Any], key_base: str, portion_grams: float, default: float = 0.0) -> float:
    serving_val = nutriments.get(f"{key_base}_serving")
    if isinstance(serving_val, (int, float)) and not isinstance(serving_val, bool):
        return float(serving_val)
    per100 = nutriments.get(f"{key_base}_100g")
    if isinstance(per100, (int, float)) and not isinstance(per100, bool):
        return (float(per100) * portion_grams) / 100.0
    direct = nutriments.get(key_base)
    if isinstance(direct, (int, float)) and not isinstance(direct, bool):
        return float(direct)
    return default


async def fetch_openfoodfacts_product(barcode: str) -> Optional[Dict[str, Any]]:
    url = (
        f"https://world.openfoodfacts.org/api/v2/product/{barcode}.json"
        "?fields=product_name,product_name_tr,brands,nutriments,serving_quantity,serving_size,image_front_url,allergens_tags"
    )
    headers = {"User-Agent": "DietAI-Backend/1.0 (graduation-project)"}
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(url, headers=headers)
            if resp.status_code != 200:
                return None
            data = resp.json()
    except (httpx.HTTPError, ValueError):
        return None

    if not isinstance(data, dict) or data.get("status") != 1 or not isinstance(data.get("product"), dict):
        return None

    prod = data["product"]
    raw_name = prod.get("product_name_tr") or prod.get("product_name") or "Paketli Ürün"
    brand = (prod.get("brands") or "").strip()
    food_name = f"{brand} {raw_name}".strip() if brand and brand.lower() not in raw_name.lower() else str(raw_name).strip()

    portion_grams = 100.0
    sq = prod.get("serving_quantity")
    try:
        if sq is not None and float(sq) > 0:
            portion_grams = round(float(sq), 1)
    except (TypeError, ValueError):
        pass

    nutriments = prod.get("nutriments") or {}
    calories = round(_num_from_nutriments(nutriments, "energy-kcal", portion_grams, default=0.0), 1)
    protein = round(_num_from_nutriments(nutriments, "proteins", portion_grams, default=0.0), 1)
    carbs = round(_num_from_nutriments(nutriments, "carbohydrates", portion_grams, default=0.0), 1)
    fat = round(_num_from_nutriments(nutriments, "fat", portion_grams, default=0.0), 1)
    fiber = round(_num_from_nutriments(nutriments, "fiber", portion_grams, default=0.0), 1)

    return {
        "barcode": barcode,
        "resolved_code": barcode,
        "source": "openfoodfacts",
        "image_url": prod.get("image_front_url") or None,
        "food_name": food_name,
        "portion_grams": portion_grams,
        "calories": calories,
        "protein": protein,
        "carbs": carbs,
        "fat": fat,
        "fiber": fiber,
        "allergens": _extract_allergens(prod),
    }


async def lookup_barcode_or_qr(raw_code: str) -> Dict[str, Any]:
    """Resolves a scanned barcode or QR code string into a standardized nutrition detection."""
    cleaned = (raw_code or "").strip()
    if not cleaned:
        raise BarcodeNotFoundError("Barkod veya QR kodu boş olamaz.")

    # 1. Structured JSON QR payload
    qr_json = _parse_json_qr(cleaned)
    if qr_json is not None:
        return qr_json

    resolved = extract_barcode_from_raw(cleaned)

    # 2. Verified Turkish local catalog (instant & deterministic)
    if resolved in LOCAL_BARCODE_PRODUCTS:
        item = LOCAL_BARCODE_PRODUCTS[resolved]
        return {
            "barcode": cleaned,
            "resolved_code": resolved,
            "source": "turkish_catalog",
            "image_url": item.get("image_url"),
            "food_name": item["name"],
            "portion_grams": item["serving_grams"],
            "calories": item["calories"],
            "protein": item["protein"],
            "carbs": item["carbs"],
            "fat": item["fat"],
            "fiber": item.get("fiber", 0.0),
            "allergens": item.get("allergens"),
        }

    # 3. In-memory TTL cache
    now = time.monotonic()
    cached = _cache_get(_cache, resolved, now)
    if cached is not None:
        return {**cached, "barcode": cleaned, "source": "cache"}

    # 4. Live Open Food Facts lookup (numeric barcodes only)
    if resolved.isdigit() and 8 <= len(resolved) <= 14:
        off_product = await fetch_openfoodfacts_product(resolved)
        if off_product is not None:
            _cache_set(_cache, resolved, off_product, now)
            return {**off_product, "barcode": cleaned}

    raise BarcodeNotFoundError(
        f"Okutulan kod ({resolved}) besin veritabanında bulunamadı. "
        "Ürün barkodu okutun veya tabak fotoğrafı ile analiz edin."
    )


def _per100_num(nutriments: Dict[str, Any], key_base: str) -> float:
    for key in (f"{key_base}_100g", key_base):
        val = nutriments.get(key)
        if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val)):
            return round(max(0.0, float(val)), 1)
    return 0.0


async def fetch_openfoodfacts_search(query: str, limit: int = 10) -> Optional[List[Dict[str, Any]]]:
    """Queries Open Food Facts search API with a 5s timeout. Returns None on transient errors."""
    params = {
        "search_terms": query,
        "search_simple": 1,
        "action": "process",
        "json": 1,
        "page_size": min(max(limit * 2, 10), 25),
        "fields": "code,product_name,product_name_tr,brands,nutriments,serving_quantity,allergens_tags",
    }
    headers = {"User-Agent": "DietAI-Backend/1.0 (graduation-project)"}
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(
                "https://world.openfoodfacts.org/cgi/search.pl",
                params=params,
                headers=headers,
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
    except (httpx.HTTPError, ValueError):
        return None

    products = data.get("products") if isinstance(data, dict) else None
    if not isinstance(products, list):
        return []

    results: List[Dict[str, Any]] = []
    for prod in products:
        if not isinstance(prod, dict):
            continue
        raw_name = (prod.get("product_name_tr") or prod.get("product_name") or "").strip()
        if not raw_name:
            continue
        brand = (prod.get("brands") or "").strip()
        full_name = (
            f"{brand} {raw_name}".strip()
            if brand and brand.lower() not in raw_name.lower()
            else raw_name
        )
        nutriments = prod.get("nutriments") or {}
        kcal = _per100_num(nutriments, "energy-kcal")
        protein = _per100_num(nutriments, "proteins")
        carbs = _per100_num(nutriments, "carbohydrates")
        fat = _per100_num(nutriments, "fat")
        fiber = _per100_num(nutriments, "fiber")
        if kcal <= 0 and (protein + carbs + fat) <= 0:
            continue

        default_grams = 100.0
        sq = prod.get("serving_quantity")
        try:
            if sq is not None and float(sq) > 0:
                default_grams = round(float(sq), 1)
        except (TypeError, ValueError):
            pass

        code = str(prod.get("code") or len(results) + 1)
        results.append(
            {
                "id": f"off-{code}",
                "name": full_name[:120],
                "category": "Paketli Ürün",
                "default_grams": default_grams,
                "calories_per_100g": kcal,
                "protein_per_100g": protein,
                "carbs_per_100g": carbs,
                "fat_per_100g": fat,
                "fiber_per_100g": fiber,
                "allergens": _extract_allergens(prod) or [],
                "source": "openfoodfacts",
            }
        )
        if len(results) >= limit:
            break
    return results


async def search_foods(query: str, limit: int = 10) -> List[Dict[str, Any]]:
    """
    Searches the expanded Turkish foods catalog first (Turkish-normalized matching).
    If fewer than `limit` local matches exist, supplements from Open Food Facts
    with a 5-second timeout and 1-hour in-memory TTL cache.
    """
    capped_limit = max(1, min(int(limit), 50))
    q_clean = (query or "").strip()
    q_norm = _norm_tr(q_clean)

    if not q_norm:
        return [{**item, "source": "turkish_catalog"} for item in TURKISH_FOODS_CATALOG[:capped_limit]]

    tokens = [tok for tok in q_norm.split() if tok]
    scored_local: List[Tuple[int, Dict[str, Any]]] = []
    for item in TURKISH_FOODS_CATALOG:
        name_norm = _norm_tr(item["name"])
        cat_norm = _norm_tr(item["category"])
        combined = f"{name_norm} {cat_norm}"
        if name_norm == q_norm:
            score = 0
        elif name_norm.startswith(q_norm):
            score = 1
        elif q_norm in name_norm:
            score = 2
        elif tokens and all(tok in combined for tok in tokens):
            score = 3
        else:
            continue
        scored_local.append((score, {**item, "source": "turkish_catalog"}))

    scored_local.sort(key=lambda pair: (pair[0], len(pair[1]["name"])))
    local_matches = [item for _, item in scored_local[:capped_limit]]

    if len(local_matches) >= capped_limit:
        return local_matches

    now = time.monotonic()
    cached = _cache_get(_search_cache, q_norm, now)
    if cached is not None:
        off_items = cached
    else:
        fetched = await fetch_openfoodfacts_search(q_clean, limit=capped_limit)
        if fetched is not None:
            _cache_set(_search_cache, q_norm, fetched, now)
            off_items = fetched
        else:
            off_items = []

    seen_names = {_norm_tr(item["name"]) for item in local_matches}
    combined_results = list(local_matches)
    for item in off_items:
        norm_name = _norm_tr(item["name"])
        if norm_name in seen_names:
            continue
        seen_names.add(norm_name)
        combined_results.append(item)
        if len(combined_results) >= capped_limit:
            break

    return combined_results
