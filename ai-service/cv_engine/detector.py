import json
import re
from typing import Any, Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

from llm_client import (
    chat_completion_sync,
    get_base_api_url,
    get_configured_vision_model,
    strip_think_tags,
)

VISION_SYSTEM_PROMPT = """Sen Türk mutfağı ve paketli gıdalar konusunda uzman bir klinik beslenme görüntü analiz asistanısın.
Görevin, gönderilen fotoğraftaki tabağı/ürünü adlandırmak, ana yiyecekleri tanımak, her yemeğin tahmini içindekiler (malzeme + gram) dökümünü çıkarmak ve porsiyon/makro değerlerini tahmin ederek SADECE geçerli tek bir JSON nesnesi döndürmektir.

KRİTİK TANIMA VE GRUPLAMA KURALLARI:
1. TABAK ADI (plate_name) vs ANA YEMEKLER (detected_items) vs İÇİNDEKİLER (ingredients) AYRIMI:
   - "plate_name": Tüm tabağı veya paketli ürünü özetleyen kısa, doğal Türkçe ad (2-4 kelime). Örnek: "Türk Kahvaltı Tabağı", "Yoğurtlu Mantı", "Hazır Noodle (75g)", "Izgara Köfte & Pilav".
   - "detected_items": Tabaktaki ana yemek(ler)i veya ürünleri listele (en fazla 6 ana öğe). Tek bir ana yemeği (ör. Mantı veya İskender) ham içindekilerine bölerek ayrı detected_items yapma; onu tek bir ana yemek olarak yaz ve içindekilerini "ingredients" dizisinde göster!
   - "ingredients": Her ana yemeğin tahmini bileşenleri ve gramajları (toplamları yaklaşık estimated_grams kadar olsun).
     * Örnek Mantı (250g): Hamur & Kıyma ~155g (%62), Sarımsaklı Yoğurt ~70g (%28), Salçalı Tereyağı Sosu ~25g (%10).
     * Örnek Kahvaltı Tabağı: Yumurta, Beyaz Peynir, Domates, Salatalık, Zeytin, Ekmek.
     * Örnek Hazır Noodle (75g): Kurutulmuş Erişte 65g, Baharat & Yağ Paketi 10g.
2. TÜRK MUTFAĞI AYRIMI (ÇOK ÖNEMLİ):
   - Küçük bohça/üçgen hamur parçaları üzerinde sarımsaklı yoğurt ve kırmızı biberli/salçalı yağ sosu varsa bu kesinlikle "Mantı"dır; ASLA "yumurta" veya "haşlanmış yumurta" deme!
   - Domates-biberli çırpılmış yumurta "Menemen", bütün/dilimlenmiş beyaz-sarı yumurta "Haşlanmış Yumurta" veya "Sahanda Yumurta"dır.
   - Kıvrımlı hazır erişte veya paketli noodle görüyorsan "Hazır Noodle" yaz.
   - Diğer yaygın Türk yemeklerini doğru adlandır: Lahmacun, Pide, Börek, Simit, Poğaça, Mercimek Çorbası, Kuru Fasulye, Nohut, Bulgur Pilavı, Pirinç Pilavı, Izgara Köfte, Tavuk Döner, Et Döner, İskender, Karnıyarık, Zeytinyağlı Taze Fasulye, Yaprak Sarma, Cacık, Çoban Salata.
3. PAKETLİ ÜRÜN VE ETİKET OKUMA:
   - Fotoğrafta paketli bir gıda (ör. 75g hazır noodle, protein bar, süt, bisküvi) ve üzerinde gramaj veya besin değerleri tablosu okunabiliyorsa, paket üzerindeki gramajı ve besin değerlerini esas al ve "from_package_label": true yaz.
4. GENEL TABAK GRUPLAMA (KALABALIK KAHVALTI / KARIŞIK TABAK):
   - Tabağı 10-15 ufak parçaya bölme; en fazla 5-6 sade ve anlaşılır ana yemek/grup döndür.
   - Kalabalık kahvaltı tabaklarında "plate_name": "Türk Kahvaltı Tabağı" yaz ve ana grupları (ör. "Yumurta", "Beyaz Peynir", "Domates & Salatalık", "Zeytin", "Ekmek") sade Türkçe adlarla listele.
   - Yemek adları kısa, doğal Türkçe olsun (en fazla 2-4 kelime).
5. ASLA 0 KALORİ DÖNDÜRME:
   - Su, sade çay veya sade filtre kahve dışındaki her yiyecek için estimated_grams, estimated_calories, estimated_protein, estimated_carbs ve estimated_fat değerlerini mutlaka gerçekçi pozitif sayılar olarak doldur."""

VISION_USER_PROMPT = (
    "Bu fotoğraftaki tabağı ve yiyecekleri analiz et; SADECE aşağıdaki şemaya uygun geçerli tek bir JSON nesnesi döndür (ekstra metin veya markdown yazma):\n"
    '{"plate_name": "Yoğurtlu Mantı", "detected_items": [{"food_name": "Mantı", "estimated_grams": 250, "confidence": 0.92, '
    '"estimated_calories": 438, "estimated_protein": 16.3, "estimated_carbs": 57.5, '
    '"estimated_fat": 15.5, "estimated_fiber": 3.0, "allergens": ["gluten", "lactose"], "from_package_label": false, '
    '"ingredients": [{"name": "Hamur & Kıyma", "grams": 155, "calories": 316}, '
    '{"name": "Sarımsaklı Yoğurt", "grams": 70, "calories": 44}, '
    '{"name": "Salçalı Tereyağı Sosu", "grams": 25, "calories": 78}]}]}\n'
    "En fazla 6 ana öğe döndür; her öğenin tahmini içindekiler (ingredients) ve gramajlarını ekle; paket üzerinde gramaj/kalori yazıyorsa doğrudan paketten oku."
)


class _Malzeme(BaseModel):
    name: str
    grams: float = Field(default=0.0, ge=0.0)
    calories: Optional[float] = None


class _Yemek(BaseModel):
    food_name: str
    estimated_grams: float = Field(default=100.0, ge=1.0)
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)
    estimated_calories: Optional[float] = None
    estimated_protein: Optional[float] = None
    estimated_carbs: Optional[float] = None
    estimated_fat: Optional[float] = None
    estimated_fiber: Optional[float] = None
    allergens: Optional[List[str]] = None
    from_package_label: bool = False
    ingredients: Optional[List[_Malzeme]] = None


class _Tespit(BaseModel):
    plate_name: Optional[str] = None
    detected_items: List[_Yemek]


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


def _remove_trailing_commas(text: str) -> str:
    return re.sub(r",(\s*[}\]])", r"\1", text)


def _recover_truncated_items_json(cleaned: str) -> Optional[Dict[str, Any]]:
    """
    Recovers complete `{...}` item objects from a truncated detection JSON
    (e.g. busy breakfast plate cut off at max_tokens mid-item).
    """
    decoder = json.JSONDecoder()
    plate_match = re.search(r'"plate_name"\s*:\s*"([^"]+)"', cleaned)
    plate_name = plate_match.group(1).strip() if plate_match else None

    arr_match = re.search(r'"(?:detected_items|items|foods|detectedFoods)"\s*:\s*\[', cleaned)
    if not arr_match:
        return None

    recovered_items: List[Dict[str, Any]] = []
    idx = arr_match.end()
    while idx < len(cleaned):
        ch = cleaned[idx]
        if ch in " \t\r\n,":
            idx += 1
            continue
        if ch == "]":
            break
        if ch == "{":
            try:
                obj, end_idx = decoder.raw_decode(cleaned, idx)
                if isinstance(obj, dict) and (obj.get("food_name") or obj.get("name") or obj.get("foodName")):
                    recovered_items.append(obj)
                idx = end_idx
                continue
            except json.JSONDecodeError:
                break
        idx += 1

    if not recovered_items:
        return None
    out: Dict[str, Any] = {"detected_items": recovered_items}
    if plate_name:
        out["plate_name"] = plate_name
    return out


def _coerce_float(val: Any, default: Optional[float] = None) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return default
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        m = re.search(r"-?\d+(?:[.,]\d+)?", val)
        if m:
            try:
                return float(m.group(0).replace(",", "."))
            except ValueError:
                return default
    return default


def _coerce_detection_payload(parsed: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize noisy Vision LLM JSON before strict Pydantic validation."""
    raw_items: Any = None
    for key in ("detected_items", "items", "foods", "detectedFoods"):
        if isinstance(parsed.get(key), list):
            raw_items = parsed[key]
            break

    normalized_items: List[Dict[str, Any]] = []
    for raw in (raw_items or []):
        if not isinstance(raw, dict):
            continue
        food_name = str(raw.get("food_name") or raw.get("foodName") or raw.get("name") or "").strip()
        if not food_name:
            continue

        grams = _coerce_float(raw.get("estimated_grams") or raw.get("portionGrams") or raw.get("grams"), 100.0)
        grams = max(1.0, float(grams if grams is not None else 100.0))

        conf = _coerce_float(raw.get("confidence") or raw.get("confidenceScore"), 0.85)
        conf_val = float(conf if conf is not None else 0.85)
        if conf_val > 1.0:
            conf_val = conf_val / 100.0
        conf_val = min(1.0, max(0.0, conf_val))

        raw_allergens = raw.get("allergens")
        allergens: Optional[List[str]] = None
        if isinstance(raw_allergens, list):
            allergens = [str(a).strip() for a in raw_allergens if str(a).strip()]
        elif isinstance(raw_allergens, str) and raw_allergens.strip():
            allergens = [a.strip() for a in raw_allergens.split(",") if a.strip()]

        raw_ings = raw.get("ingredients")
        ingredients: Optional[List[Dict[str, Any]]] = None
        if isinstance(raw_ings, list):
            ing_list: List[Dict[str, Any]] = []
            for ing in raw_ings:
                if isinstance(ing, str) and ing.strip():
                    ing_list.append({"name": ing.strip(), "grams": 0.0})
                elif isinstance(ing, dict):
                    ing_name = str(ing.get("name") or ing.get("label") or "").strip()
                    if ing_name:
                        ing_g = max(0.0, float(_coerce_float(ing.get("grams"), 0.0) or 0.0))
                        ing_kcal = _coerce_float(ing.get("calories"), None)
                        ing_list.append(
                            {"name": ing_name, "grams": ing_g, "calories": ing_kcal}
                        )
            ingredients = ing_list

        normalized_items.append({
            "food_name": food_name,
            "estimated_grams": grams,
            "confidence": conf_val,
            "estimated_calories": _coerce_float(raw.get("estimated_calories") or raw.get("calories")),
            "estimated_protein": _coerce_float(raw.get("estimated_protein") or raw.get("protein")),
            "estimated_carbs": _coerce_float(raw.get("estimated_carbs") or raw.get("carbs")),
            "estimated_fat": _coerce_float(raw.get("estimated_fat") or raw.get("fat")),
            "estimated_fiber": _coerce_float(raw.get("estimated_fiber") or raw.get("fiber")),
            "allergens": allergens,
            "from_package_label": bool(raw.get("from_package_label", False)),
            "ingredients": ingredients,
        })

    out: Dict[str, Any] = {"detected_items": normalized_items}
    plate_name = parsed.get("plate_name") or parsed.get("plateName")
    if isinstance(plate_name, str) and plate_name.strip():
        out["plate_name"] = plate_name.strip()
    return out


def _parse_detection_json(raw: str) -> Dict[str, Any]:
    """Extract the first valid JSON dict (preferring one with 'detected_items') from noisy LLM output."""
    cleaned = strip_think_tags(raw)
    cleaned = re.sub(r"```(?:json)?", "", cleaned, flags=re.IGNORECASE).replace("```", "").strip()
    cleaned = _remove_trailing_commas(cleaned)
    decoder = json.JSONDecoder()
    fallback: Optional[Dict[str, Any]] = None
    idx = 0
    while idx < len(cleaned):
        pos = cleaned.find("{", idx)
        if pos == -1:
            break
        try:
            obj, end_idx = decoder.raw_decode(cleaned, pos)
            if isinstance(obj, dict):
                if any(k in obj for k in ("detected_items", "items", "foods", "detectedFoods")):
                    return _coerce_detection_payload(obj)
                if fallback is None:
                    fallback = obj
            idx = end_idx
        except json.JSONDecodeError:
            idx = pos + 1
    if fallback is not None and len(fallback) > 0:
        # Check if truncated outer dict dropped detected_items while inner items survived
        recovered = _recover_truncated_items_json(cleaned)
        if recovered:
            return _coerce_detection_payload(recovered)
        return _coerce_detection_payload(fallback)

    recovered = _recover_truncated_items_json(cleaned)
    if recovered:
        return _coerce_detection_payload(recovered)

    parsed_direct = json.loads(_extract_json_str(cleaned))
    if isinstance(parsed_direct, dict):
        return _coerce_detection_payload(parsed_direct)
    raise ValueError("Vision output did not contain a JSON object")


# 100 g başına referans besin tablosu (TürKomp / USDA ortalamaları)
TURKISH_NUTRITION_DB: Dict[str, Dict[str, Any]] = {
    # Paketli / Hazır & Tahıl / Hamur İşi
    "noodle":          {"calories": 450, "protein": 9.5,  "carbs": 63.0, "fat": 17.5, "fiber": 2.5, "allergens": ["gluten"]},
    "su boregi":       {"calories": 270, "protein": 9.5,  "carbs": 29.0, "fat": 13.0, "fiber": 1.2, "allergens": ["gluten", "lactose", "egg"]},
    "badem sutu":      {"calories": 24,  "protein": 0.6,  "carbs": 1.4,  "fat": 1.8,  "fiber": 0.4, "allergens": ["nuts"]},
    "sutlu kahve":     {"calories": 38,  "protein": 1.8,  "carbs": 3.0,  "fat": 2.0,  "fiber": 0.0, "allergens": ["lactose"]},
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

# Yaygın yemekler için varsayılan tahmini içindekiler (malzeme adı, ağırlık oranı, 100g referans kcal).
# Oranlar toplamı 1.0 olup estimated_grams değerine ölçeklenir.
DEFAULT_DISH_INGREDIENTS: Dict[str, List[Tuple[str, float, float]]] = {
    "manti": [
        ("Hamur & Kıyma", 0.62, 210.0),
        ("Sarımsaklı Yoğurt", 0.28, 65.0),
        ("Salçalı Tereyağı Sosu", 0.10, 320.0),
    ],
    "menemen": [
        ("Yumurta", 0.35, 155.0),
        ("Domates", 0.35, 18.0),
        ("Yeşil Biber", 0.18, 24.0),
        ("Zeytinyağı / Tereyağı", 0.12, 780.0),
    ],
    "iskender": [
        ("Yaprak Et Döner", 0.35, 225.0),
        ("Tırnak Pide", 0.30, 265.0),
        ("Yoğurt", 0.18, 65.0),
        ("Domates Sosu", 0.10, 75.0),
        ("Kızgın Tereyağı", 0.07, 717.0),
    ],
    "doner": [
        ("Yaprak Et / Tavuk Döner", 0.72, 215.0),
        ("Domates & Soğan Garnitür", 0.18, 28.0),
        ("Pide / Lavaş", 0.10, 260.0),
    ],
    "kofte": [
        ("Dana Kıyma", 0.75, 240.0),
        ("Ekmek İçi / Galeta Unu", 0.12, 260.0),
        ("Soğan & Baharat", 0.13, 45.0),
    ],
    "noodle": [
        ("Kurutulmuş Erişte", 65.0 / 75.0, 460.0),
        ("Baharat & Yağ Paketi", 10.0 / 75.0, 390.0),
    ],
    "lahmacun": [
        ("İnce Hamur", 0.58, 255.0),
        ("Kıymalı Sebzeli Harç", 0.34, 195.0),
        ("Maydanoz & Soğan", 0.08, 35.0),
    ],
    "pide": [
        ("Pide Hamuru", 0.55, 265.0),
        ("İç Harç (Kıyma / Kaşar)", 0.35, 285.0),
        ("Tereyağı & Sebze", 0.10, 220.0),
    ],
    "tost": [
        ("Tost Ekmeği", 0.55, 255.0),
        ("Kaşar Peyniri", 0.35, 350.0),
        ("Tereyağı / Sucuk", 0.10, 450.0),
    ],
    "hamburger": [
        ("Dana Köfte", 0.40, 250.0),
        ("Hamburger Ekmeği", 0.34, 265.0),
        ("Cheddar Peyniri & Sos", 0.14, 340.0),
        ("Marul, Domates & Turşu", 0.12, 22.0),
    ],
    "pizza": [
        ("Pizza Hamuru", 0.48, 265.0),
        ("Mozzarella Peyniri", 0.25, 285.0),
        ("Domates Sosu", 0.15, 65.0),
        ("Üst Malzemeler", 0.12, 220.0),
    ],
    "kahvalti": [
        ("Yumurta", 0.20, 155.0),
        ("Beyaz Peynir", 0.16, 265.0),
        ("Domates", 0.20, 18.0),
        ("Salatalık", 0.16, 15.0),
        ("Zeytin", 0.08, 145.0),
        ("Ekmek", 0.20, 250.0),
    ],
    "salata": [
        ("Domates & Salatalık", 0.50, 17.0),
        ("Mevsim Yeşillikleri", 0.35, 22.0),
        ("Zeytinyağı & Limon Sosu", 0.15, 220.0),
    ],
    "mercimek corbasi": [
        ("Kırmızı Mercimek", 0.30, 115.0),
        ("Et / Sebze Suyu", 0.52, 15.0),
        ("Soğan & Havuç", 0.12, 42.0),
        ("Zeytinyağı & Terbiye", 0.06, 650.0),
    ],
    "corba": [
        ("Bakliyat / Sebze Bazı", 0.35, 110.0),
        ("Et / Sebze Suyu", 0.55, 15.0),
        ("Sıvı Yağ & Un Terbiyesi", 0.10, 320.0),
    ],
    "kuru fasulye": [
        ("Haşlanmış Kuru Fasulye", 0.58, 140.0),
        ("Salçalı Soğanlı Su", 0.34, 40.0),
        ("Sıvı Yağ / Tereyağı", 0.08, 720.0),
    ],
}

_BREAKFAST_HINTS = (
    "yumurta",
    "peynir",
    "zeytin",
    "domates",
    "salatalik",
    "ekmek",
    "bal",
    "tereyagi",
    "recel",
    "simit",
    "pogaca",
    "menemen",
    "sucuk",
    "kaymak",
    "kahvalti",
)


def _match_default_ingredients(food_name: str) -> Optional[List[Tuple[str, float, float]]]:
    """Longest-key Turkish-normalized match in DEFAULT_DISH_INGREDIENTS."""
    norm = _norm_tr(food_name)
    best_key = ""
    best_recipe: Optional[List[Tuple[str, float, float]]] = None
    for key, recipe in DEFAULT_DISH_INGREDIENTS.items():
        if key in norm and len(key) > len(best_key):
            best_key = key
            best_recipe = recipe
    return best_recipe


def synthesize_default_ingredients(
    food_name: str,
    estimated_grams: float,
    total_calories: float,
) -> List[Dict[str, Any]]:
    """
    Synthesizes gram-scaled assumed ingredients summing to `estimated_grams`
    with realistic per-ingredient calories when the Vision LLM omits `ingredients`.
    """
    recipe = _match_default_ingredients(food_name)
    if not recipe or estimated_grams <= 0:
        return []

    target_g = round(float(estimated_grams), 1)
    grams_list: List[float] = []
    running_g = 0.0
    for idx, (_, ratio, _) in enumerate(recipe):
        if idx == len(recipe) - 1:
            g = round(max(0.0, target_g - running_g), 1)
        else:
            g = round(target_g * ratio, 1)
            running_g += g
        grams_list.append(g)

    raw_kcals = [
        (g * ref_kcal_100g) / 100.0
        for (_, _, ref_kcal_100g), g in zip(recipe, grams_list)
    ]
    raw_sum = sum(raw_kcals)
    target_kcal = round(float(total_calories), 1)

    result: List[Dict[str, Any]] = []
    running_kcal = 0.0
    for idx, ((ing_name, _, _), g, raw_c) in enumerate(zip(recipe, grams_list, raw_kcals)):
        if target_kcal > 0 and raw_sum > 0:
            if idx == len(recipe) - 1:
                c = round(max(0.0, target_kcal - running_kcal), 1)
            else:
                c = round(raw_c * (target_kcal / raw_sum), 1)
                running_kcal += c
        else:
            c = round(raw_c, 1)
        result.append({"name": ing_name, "grams": g, "calories": c})
    return result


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
        """Turkish-normalized exact or longest word-boundary match."""
        norm = _norm_tr(food_name)
        if not norm:
            return None
        if norm in self.nutrition_db:
            return self.nutrition_db[norm]
        best_key = ""
        best_val: Optional[Dict[str, Any]] = None
        for anahtar, degerler in self.nutrition_db.items():
            if re.search(rf"\b{re.escape(anahtar)}\b", norm) and len(anahtar) > len(best_key):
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
        is_zero_drink = bool(
            re.search(r"\b(su|water|cay|kahve|soda|maden suyu)\b", norm_name)
            and not re.search(r"\b(sutlu|latte|cappuccino|mocha|borek|boregi)\b", norm_name)
        )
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

    def _resolve_ingredients(self, y: _Yemek, item_calories: float) -> List[Dict[str, Any]]:
        valid_llm = [
            ing
            for ing in (y.ingredients or [])
            if isinstance(ing.name, str) and ing.name.strip() and ing.grams > 0
        ]
        if valid_llm:
            total_ing_g = sum(float(ing.grams) for ing in valid_llm)
            resolved: List[Dict[str, Any]] = []
            for ing in valid_llm:
                grams = round(float(ing.grams), 1)
                if ing.calories is not None and ing.calories >= 0:
                    kcal = round(float(ing.calories), 1)
                else:
                    besin = self._tabloda_bul(ing.name)
                    if besin is not None:
                        kcal = round((besin["calories"] * grams) / 100.0, 1)
                    elif item_calories > 0 and total_ing_g > 0:
                        kcal = round(item_calories * (grams / total_ing_g), 1)
                    else:
                        kcal = 0.0
                resolved.append({
                    "name": ing.name.strip(),
                    "grams": grams,
                    "calories": kcal,
                })
            if not y.from_package_label and item_calories > 0:
                sum_kcal = sum(float(r["calories"]) for r in resolved)
                if sum_kcal > 0 and abs(sum_kcal - item_calories) / item_calories > 0.10:
                    ratio = item_calories / sum_kcal
                    for r in resolved:
                        r["calories"] = round(float(r["calories"]) * ratio, 1)
            return resolved

        return synthesize_default_ingredients(
            food_name=y.food_name,
            estimated_grams=max(1, round(y.estimated_grams)),
            total_calories=item_calories,
        )

    def _resolve_plate_name(self, raw_plate_name: Optional[str], items: List[Dict[str, Any]]) -> str:
        if isinstance(raw_plate_name, str) and raw_plate_name.strip():
            return raw_plate_name.strip()
        if not items:
            return "Yemek Tabağı"
        if len(items) == 1:
            single = items[0]
            norm = _norm_tr(single["food_name"])
            if "noodle" in norm:
                return f"{single['food_name']} ({int(round(single['estimated_grams']))}g)"
            if "manti" in norm:
                return "Yoğurtlu Mantı"
            return single["food_name"]

        breakfast_matches = sum(
            1 for it in items if any(h in _norm_tr(it["food_name"]) for h in _BREAKFAST_HINTS)
        )
        if breakfast_matches >= 2:
            return "Türk Kahvaltı Tabağı"
        if len(items) == 2:
            return f"{items[0]['food_name']} & {items[1]['food_name']}"
        return f"{items[0]['food_name']} Tabağı"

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
            max_tokens=3072,
            timeout=150.0,
        )
        parsed = _parse_detection_json(raw_reply)
        tespit = _Tespit.model_validate(parsed)

        items = []
        # Cap at 6 main items to keep breakfast/mixed plates readable and uncluttered
        for y in tespit.detected_items[:6]:
            nut = self._resolve_item_nutrition(y)
            ingredients = self._resolve_ingredients(y, item_calories=nut["calories"])
            items.append({
                "food_name": y.food_name.strip(),
                "estimated_grams": max(1, round(y.estimated_grams)),
                "confidence": round(min(max(y.confidence, 0.0), 1.0), 2),
                "calories": nut["calories"],
                "protein": nut["protein"],
                "carbs": nut["carbs"],
                "fat": nut["fat"],
                "fiber": nut["fiber"],
                "allergens": nut["allergens"],
                "ingredients": ingredients,
                "in_nutrition_db": nut["in_nutrition_db"],
                "nutrition_source": nut["nutrition_source"],
            })

        plate_name = self._resolve_plate_name(tespit.plate_name, items)

        return {
            "plate_name": plate_name,
            "detected_items": items,
            "total_calories": sum(i["calories"] for i in items),
            "total_protein": round(sum(i["protein"] for i in items), 1),
            "total_carbs": round(sum(i["carbs"] for i in items), 1),
            "total_fat": round(sum(i["fat"] for i in items), 1),
            "method": f"openai-compat:{used_model}+turkish_nutrition_db",
        }
