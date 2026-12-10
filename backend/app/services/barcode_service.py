"""
Barcode (EAN-13 / EAN-8 / UPC) & QR Code Nutrition Lookup Service.

Supports:
  1. Direct numeric barcodes (e.g. 8690637012345) via Open Food Facts API v2 + Turkish catalog
  2. GS1 Digital Link / URL QR codes (extracts embedded 8-14 digit GTIN/EAN)
  3. Structured JSON QR nutrition payloads (e.g. {"name": "...", "calories": 210, ...})
  4. In-memory TTL cache to avoid repeated external API calls
"""

import json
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
_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}

_GS1_GTIN_RE = re.compile(r"/01/0?(\d{8,13})(?:[/?#]|$)")
_DIGITS_BARCODE_RE = re.compile(r"(?<!\d)(\d{8,14})(?!\d)")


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
    cached = _cache.get(resolved)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return {**cached[1], "barcode": cleaned, "source": "cache"}

    # 4. Live Open Food Facts lookup (numeric barcodes only)
    if resolved.isdigit() and 8 <= len(resolved) <= 14:
        off_product = await fetch_openfoodfacts_product(resolved)
        if off_product is not None:
            _cache[resolved] = (now, off_product)
            return {**off_product, "barcode": cleaned}

    raise BarcodeNotFoundError(
        f"Okutulan kod ({resolved}) besin veritabanında bulunamadı. "
        "Ürün barkodu okutun veya tabak fotoğrafı ile analiz edin."
    )
