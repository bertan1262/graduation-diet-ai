"""
Clinical Food Exchange Catalog, Calorie Presets, Risk Warnings & 6-Slot Meal Distributor.
Ported from DietAssist Pro (diet_app) clinical engine for the DietAI graduation project.
"""

import math
from typing import Any, Dict, List, Optional, Tuple

MEAL_SLOTS: List[Dict[str, str]] = [
    {"id": "breakfast", "short_label": "Sabah", "full_label": "Sabah Kahvaltısı", "default_time": "09.00"},
    {"id": "snack1", "short_label": "Ara Öğün 1", "full_label": "Ara Öğün 1 (Kuşluk)", "default_time": "11.00"},
    {"id": "lunch", "short_label": "Öğle", "full_label": "Öğle Yemeği", "default_time": "13.00"},
    {"id": "snack2", "short_label": "Ara Öğün 2", "full_label": "Ara Öğün 2 (İkindi)", "default_time": "15.30"},
    {"id": "dinner", "short_label": "Akşam", "full_label": "Akşam Yemeği", "default_time": "18.00-18.30"},
    {"id": "snack3", "short_label": "Ara Öğün 3", "full_label": "Ara Öğün 3 (Gece)", "default_time": "21.00"},
]

MEAL_SLOT_IDS: Tuple[str, ...] = tuple(s["id"] for s in MEAL_SLOTS)

DEFAULT_FOODS: List[Dict[str, Any]] = [
    {"id": "milk", "label": "Süt", "category": "sut", "carb": 9.0, "protein": 6.0, "fat": 6.0, "kcal": 114.0, "color_hex": "#0284C7"},
    {"id": "milk_yy", "label": "Süt (YY)", "category": "sut", "carb": 9.0, "protein": 6.0, "fat": 3.0, "kcal": 87.0, "color_hex": "#06B6D4"},
    {"id": "bread", "label": "Ekmek", "category": "ekmek", "carb": 15.0, "protein": 2.0, "fat": 0.0, "kcal": 68.0, "color_hex": "#F59E0B"},
    {"id": "meat", "label": "Et", "category": "et", "carb": 0.0, "protein": 6.0, "fat": 5.0, "kcal": 69.0, "color_hex": "#EF4444"},
    {"id": "egg_cheese", "label": "Yumurta/Peynir", "category": "et", "carb": 0.0, "protein": 6.0, "fat": 5.0, "kcal": 69.0, "color_hex": "#F97316"},
    {"id": "vegetable", "label": "Sebze", "category": "sebze", "carb": 6.0, "protein": 1.0, "fat": 0.0, "kcal": 28.0, "color_hex": "#10B981"},
    {"id": "fruit", "label": "Meyve", "category": "sebze", "carb": 15.0, "protein": 0.0, "fat": 0.0, "kcal": 60.0, "color_hex": "#A855F7"},
    {"id": "fat", "label": "Yağ", "category": "yag", "carb": 0.0, "protein": 0.0, "fat": 5.0, "kcal": 45.0, "color_hex": "#EAB308"},
    {"id": "oil_seed", "label": "Yağlı Tohum", "category": "yag", "carb": 0.0, "protein": 2.0, "fat": 5.0, "kcal": 53.0, "color_hex": "#14B8A6"},
]

EXCHANGE_VALUES: Dict[str, Dict[str, float]] = {
    f["id"]: {
        "kcal": f["kcal"],
        "carb": f["carb"],
        "protein": f["protein"],
        "fat": f["fat"],
    }
    for f in DEFAULT_FOODS
}

CALORIE_PRESETS: List[Dict[str, Any]] = [
    {
        "kcal": 1200,
        "label": "1200 kcal",
        "exchange_counts": {"milk_yy": 2.0, "bread": 4.0, "meat": 2.0, "egg_cheese": 2.0, "vegetable": 2.0, "fruit": 3.0, "fat": 3.0},
    },
    {
        "kcal": 1400,
        "label": "1400 kcal",
        "exchange_counts": {"milk_yy": 2.0, "bread": 5.0, "meat": 3.0, "egg_cheese": 2.0, "vegetable": 2.5, "fruit": 3.0, "fat": 3.5, "oil_seed": 0.5},
    },
    {
        "kcal": 1500,
        "label": "1500 kcal",
        "exchange_counts": {"milk_yy": 2.0, "bread": 6.0, "meat": 3.0, "egg_cheese": 2.0, "vegetable": 3.0, "fruit": 3.0, "fat": 4.0, "oil_seed": 0.5},
    },
    {
        "kcal": 1600,
        "label": "1600 kcal",
        "exchange_counts": {"milk_yy": 2.0, "bread": 6.5, "meat": 3.5, "egg_cheese": 2.0, "vegetable": 3.0, "fruit": 3.5, "fat": 4.0, "oil_seed": 0.5},
    },
    {
        "kcal": 1800,
        "label": "1800 kcal",
        "exchange_counts": {"milk_yy": 2.0, "bread": 8.0, "meat": 4.0, "egg_cheese": 2.0, "vegetable": 3.0, "fruit": 4.0, "fat": 4.0, "oil_seed": 1.0},
    },
    {
        "kcal": 2000,
        "label": "2000 kcal",
        "exchange_counts": {"milk_yy": 3.0, "bread": 9.0, "meat": 4.0, "egg_cheese": 2.0, "vegetable": 3.0, "fruit": 4.0, "fat": 5.0, "oil_seed": 1.0},
    },
    {
        "kcal": 2200,
        "label": "2200 kcal",
        "exchange_counts": {"milk_yy": 3.0, "bread": 10.0, "meat": 5.0, "egg_cheese": 2.0, "vegetable": 4.0, "fruit": 4.5, "fat": 5.0, "oil_seed": 1.0},
    },
    {
        "kcal": 2400,
        "label": "2400 kcal",
        "exchange_counts": {"milk_yy": 3.0, "bread": 12.0, "meat": 6.0, "egg_cheese": 2.0, "vegetable": 4.0, "fruit": 5.0, "fat": 6.0, "oil_seed": 1.5},
    },
    {
        "kcal": 2600,
        "label": "2600 kcal",
        "exchange_counts": {"milk_yy": 3.0, "bread": 13.0, "meat": 7.0, "egg_cheese": 2.0, "vegetable": 4.5, "fruit": 5.0, "fat": 6.5, "oil_seed": 1.5},
    },
    {
        "kcal": 2800,
        "label": "2800 kcal",
        "exchange_counts": {"milk_yy": 3.5, "bread": 14.0, "meat": 8.0, "egg_cheese": 2.5, "vegetable": 4.5, "fruit": 5.5, "fat": 7.0, "oil_seed": 1.5},
    },
    {
        "kcal": 3000,
        "label": "3000 kcal",
        "exchange_counts": {"milk_yy": 4.0, "bread": 14.5, "meat": 8.5, "egg_cheese": 2.5, "vegetable": 5.0, "fruit": 6.0, "fat": 7.0, "oil_seed": 2.0},
    },
]

CLINICAL_RISK_DESCRIPTORS: Dict[str, Dict[str, Any]] = {
    "diabetes": {
        "id": "diabetes",
        "label": "Diyabet / İnsülin Direnci",
        "quick_note": "Basit şeker ve glisemik indeksi yüksek besinlerden kaçınılmalı, öğün saatlerine düzenli uyulmalıdır.",
        "is_deficiency": False,
    },
    "cholesterol": {
        "id": "cholesterol",
        "label": "Kolesterol / Hiperlipidemi",
        "quick_note": "Doymuş yağ tüketimi sınırlandırılmalı, zeytinyağı ve lifli besinler tercih edilmelidir.",
        "is_deficiency": False,
    },
    "hypertension": {
        "id": "hypertension",
        "label": "Hipertansiyon",
        "quick_note": "Günlük tuz tüketimi 5g altında tutulmalı, salamura ve işlenmiş gıdalardan uzak durulmalıdır.",
        "is_deficiency": False,
    },
    "b12": {
        "id": "b12",
        "label": "B12 Eksikliği",
        "quick_note": "B12 desteği için et, yumurta, süt ve süt ürünleri düzenli tüketilmeli; hekim önerisiyle takviye takip edilmelidir.",
        "is_deficiency": True,
    },
    "iron": {
        "id": "iron",
        "label": "Demir Eksikliği",
        "quick_note": "Demir emilimini artırmak için et/yumurta öğünleri C vitamini (limon, biber, yeşillik) ile tüketilmeli; yemekten hemen sonra çay/kahve ve süt grubu alınmamalıdır.",
        "is_deficiency": True,
    },
    "magnesium": {
        "id": "magnesium",
        "label": "Magnezyum Eksikliği",
        "quick_note": "Magnezyum desteği için koyu yeşil yapraklı sebzeler, çiğ kuruyemişler (badem, kabak çekirdeği, ceviz) ve tam tahıllar düzenli tüketilmelidir.",
        "is_deficiency": True,
    },
}


def _normalize_tr(text: str) -> str:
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


def infer_food_category(label: str, food_id: str = "") -> str:
    lower = _normalize_tr(f"{label} {food_id}")
    if any(k in lower for k in ("sut", "yogurt", "kefir", "ayran", "milk")):
        return "sut"
    if any(k in lower for k in ("et", "tavuk", "balik", "yumurta", "peynir", "meat", "egg", "cheese")):
        return "et"
    if any(k in lower for k in ("ekmek", "corba", "pilav", "makarna", "yulaf", "leblebi", "bread")):
        return "ekmek"
    if any(k in lower for k in ("sebze", "meyve", "vegetable", "fruit")):
        return "sebze"
    if any(k in lower for k in ("yag", "ceviz", "badem", "findik", "zeytin", "tohum", "fat", "oil")):
        return "yag"
    return "diger"


def normalize_clinical_risks(raw: Optional[Dict[str, Any]]) -> Dict[str, bool]:
    src = raw or {}
    return {
        "diabetes": bool(src.get("diabetes") or src.get("has_diabetes")),
        "cholesterol": bool(src.get("cholesterol") or src.get("has_cholesterol")),
        "hypertension": bool(src.get("hypertension") or src.get("has_hypertension")),
        "b12": bool(src.get("b12") or src.get("has_b12_deficiency")),
        "iron": bool(src.get("iron") or src.get("has_iron_deficiency")),
        "magnesium": bool(src.get("magnesium") or src.get("has_magnesium_deficiency")),
    }


def get_active_risk_descriptors(risks: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    norm = normalize_clinical_risks(risks)
    return [CLINICAL_RISK_DESCRIPTORS[k] for k in CLINICAL_RISK_DESCRIPTORS if norm.get(k)]


def get_food_warnings(food: Dict[str, Any], risks: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    norm = normalize_clinical_risks(risks)
    if not any(norm.values()):
        return []

    label_norm = _normalize_tr(str(food.get("label", "")))
    fid_norm = _normalize_tr(str(food.get("id", "")))
    category = food.get("category") or infer_food_category(label_norm, fid_norm)

    warnings: List[Dict[str, Any]] = []
    if norm["diabetes"] and category == "sebze" and ("meyve" in label_norm or "fruit" in fid_norm):
        warnings.append({"food_id": food["id"], "text": "Diyabet: Basit şekere dikkat!", "is_positive": False})
    if norm["cholesterol"] and category == "et":
        warnings.append({"food_id": food["id"], "text": "Kolesterol: Doymuş yağa dikkat!", "is_positive": False})
    if norm["hypertension"] and category == "et" and ("peynir" in label_norm or "cheese" in fid_norm):
        warnings.append({"food_id": food["id"], "text": "Tansiyon: Sodyum (Tuz) riskli!", "is_positive": False})
    if norm["b12"] and category in ("et", "sut"):
        warnings.append({"food_id": food["id"], "text": "B12: Zengin hayvansal kaynak", "is_positive": True})
    if norm["iron"]:
        if category == "et":
            warnings.append({"food_id": food["id"], "text": "Demir: Zengin kaynak (C vit. ile tüketin)", "is_positive": True})
        elif category == "sut":
            warnings.append({"food_id": food["id"], "text": "Demir: Kalsiyum emilimi azaltır, et öğünüyle ayırın", "is_positive": False})
    if norm["magnesium"] and any(k in label_norm or k in fid_norm for k in ("tohum", "ceviz", "badem", "findik", "sebze", "vegetable", "oil_seed")):
        warnings.append({"food_id": food["id"], "text": "Magnezyum: Zengin kaynak", "is_positive": True})
    return warnings


def get_closest_preset(target_kcal: float) -> Dict[str, Any]:
    return min(CALORIE_PRESETS, key=lambda p: abs(p["kcal"] - target_kcal))


def _resolve_food_catalog(custom_macros: Optional[Dict[str, Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    catalog: List[Dict[str, Any]] = [dict(f) for f in DEFAULT_FOODS]
    if not custom_macros:
        return catalog

    by_id = {f["id"]: f for f in catalog}
    for fid, data in custom_macros.items():
        carb = float(data.get("carb", 0.0))
        protein = float(data.get("protein", 0.0))
        fat = float(data.get("fat", 0.0))
        kcal = float(data.get("kcal", (carb * 4.0) + (protein * 4.0) + (fat * 9.0)))
        if fid in by_id:
            by_id[fid].update({"carb": carb, "protein": protein, "fat": fat, "kcal": round(kcal, 2)})
            if data.get("label"):
                by_id[fid]["label"] = str(data["label"])
        else:
            label = str(data.get("label") or fid)
            entry = {
                "id": fid,
                "label": label,
                "category": infer_food_category(label, fid),
                "carb": carb,
                "protein": protein,
                "fat": fat,
                "kcal": round(kcal, 2),
                "color_hex": str(data.get("color_hex") or "#3B82F6"),
            }
            catalog.append(entry)
            by_id[fid] = entry
    return catalog


def calculate_exchanges_detailed(
    exchange_counts: Dict[str, float],
    custom_macros: Optional[Dict[str, Dict[str, Any]]] = None,
    clinical_risks: Optional[Dict[str, Any]] = None,
    target_kcal: Optional[float] = None,
) -> Dict[str, Any]:
    foods = _resolve_food_catalog(custom_macros)
    food_map = {f["id"]: f for f in foods}

    kcal = 0.0
    carb = 0.0
    protein = 0.0
    fat = 0.0
    warnings: List[Dict[str, Any]] = []

    for group_id, count in exchange_counts.items():
        if not math.isfinite(count) or count <= 0 or group_id not in food_map:
            continue
        food = food_map[group_id]
        kcal += food["kcal"] * count
        carb += food["carb"] * count
        protein += food["protein"] * count
        fat += food["fat"] * count
        warnings.extend(get_food_warnings(food, clinical_risks))

    carb_kcal = round(carb * 4.0, 2)
    protein_kcal = round(protein * 4.0, 2)
    fat_kcal = round(fat * 9.0, 2)
    total_macro_kcal = carb_kcal + protein_kcal + fat_kcal

    carb_pct = round((carb_kcal / total_macro_kcal) * 100.0, 1) if total_macro_kcal > 0 else 0.0
    protein_pct = round((protein_kcal / total_macro_kcal) * 100.0, 1) if total_macro_kcal > 0 else 0.0
    fat_pct = round((fat_kcal / total_macro_kcal) * 100.0, 1) if total_macro_kcal > 0 else 0.0

    rounded_kcal = round(kcal, 2)
    remaining_kcal = round(target_kcal - rounded_kcal, 2) if target_kcal is not None else None

    return {
        "kcal": rounded_kcal,
        "carb": round(carb, 2),
        "protein": round(protein, 2),
        "fat": round(fat, 2),
        "carb_kcal": carb_kcal,
        "protein_kcal": protein_kcal,
        "fat_kcal": fat_kcal,
        "carb_pct": carb_pct,
        "protein_pct": protein_pct,
        "fat_pct": fat_pct,
        "remaining_kcal": remaining_kcal,
        "warnings": warnings,
    }


def _distribution_weights(food: Dict[str, Any], total: float) -> List[Tuple[str, float]]:
    fid = food["id"]
    if fid in ("egg_cheese", "olive"):
        return [("breakfast", 1.0)]
    if fid in ("milk", "milk_yy", "milk_ty"):
        if total >= 2.5:
            return [("breakfast", 0.34), ("snack2", 0.33), ("snack3", 0.33)]
        return [("breakfast", 0.5), ("snack3", 0.5)]
    if fid in ("meat", "chicken", "fish", "legume", "vegetable"):
        return [("lunch", 0.5), ("dinner", 0.5)]
    if fid == "bread":
        return [("breakfast", 0.35), ("lunch", 0.35), ("dinner", 0.30)]
    if fid == "fruit":
        if total >= 2.5:
            return [("snack1", 0.34), ("snack2", 0.33), ("snack3", 0.33)]
        return [("snack1", 0.5), ("snack2", 0.5)]
    if fid == "oil_seed":
        return [("snack1", 0.5), ("snack2", 0.5)]
    if fid == "fat":
        return [("breakfast", 0.2), ("lunch", 0.4), ("dinner", 0.4)]

    category = food.get("category") or infer_food_category(str(food.get("label", "")), fid)
    if category == "sut":
        return [("breakfast", 0.5), ("snack3", 0.5)]
    if category in ("et", "sebze"):
        return [("lunch", 0.5), ("dinner", 0.5)]
    if category == "ekmek":
        return [("breakfast", 0.35), ("lunch", 0.35), ("dinner", 0.30)]
    if category == "yag":
        return [("breakfast", 0.2), ("lunch", 0.4), ("dinner", 0.4)]
    return [("snack1", 0.5), ("snack2", 0.5)]


def auto_distribute_exchanges(
    exchange_counts: Dict[str, float],
    custom_macros: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Dict[str, float]]:
    """
    Deterministically distributes 100% of each positive exchange count across the 6 daily meal slots
    in clean 0.5-portion steps using Largest Remainder allocation so the remaining pool is 0.
    Ported directly from DietAssistCore/Calculations.swift.
    """
    foods = _resolve_food_catalog(custom_macros)
    matrix: Dict[str, Dict[str, float]] = {slot_id: {} for slot_id in MEAL_SLOT_IDS}

    for food in foods:
        fid = food["id"]
        total = float(exchange_counts.get(fid, 0.0) or 0.0)
        if total <= 0.0001:
            continue

        weights = _distribution_weights(food, total)
        if not weights:
            continue

        total_half_units = int(math.floor(total * 2.0 + 1e-9))
        remainder_fraction = round(total - (total_half_units * 0.5), 2)

        if total_half_units > 0:
            allocated = []
            for slot_id, weight in weights:
                exact = total_half_units * weight
                units = int(math.floor(exact))
                allocated.append({"slot": slot_id, "units": units, "frac": exact - units, "weight": weight})

            used = sum(a["units"] for a in allocated)
            left = total_half_units - used

            if left > 0:
                ranked = sorted(
                    range(len(allocated)),
                    key=lambda i: (round(allocated[i]["frac"], 9), allocated[i]["weight"]),
                    reverse=True,
                )
                for idx in ranked:
                    if left <= 0:
                        break
                    allocated[idx]["units"] += 1
                    left -= 1

            for item in allocated:
                if item["units"] > 0:
                    matrix[item["slot"]][fid] = round(item["units"] * 0.5, 2)

        if remainder_fraction > 0.0001:
            primary_slot = weights[0][0]
            current = matrix[primary_slot].get(fid, 0.0)
            matrix[primary_slot][fid] = round(current + remainder_fraction, 2)

    return matrix


def compute_meal_distribution(
    meal_matrix: Dict[str, Dict[str, float]],
    exchange_counts: Optional[Dict[str, float]] = None,
    custom_macros: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    foods = _resolve_food_catalog(custom_macros)
    slots_output: List[Dict[str, Any]] = []
    used_totals: Dict[str, float] = {}
    grand_kcal = 0.0
    grand_carb = 0.0
    grand_protein = 0.0
    grand_fat = 0.0

    for slot_meta in MEAL_SLOTS:
        slot_id = slot_meta["id"]
        slot_dict = meal_matrix.get(slot_id) or {}
        active: List[Tuple[Dict[str, Any], float]] = []
        total_portions = 0.0
        total_kcal = 0.0

        for food in foods:
            val = float(slot_dict.get(food["id"], 0.0) or 0.0)
            if val > 0.0001:
                active.append((food, val))
                total_portions += val
                item_kcal = food["kcal"] * val
                total_kcal += item_kcal
                grand_kcal += item_kcal
                grand_carb += food["carb"] * val
                grand_protein += food["protein"] * val
                grand_fat += food["fat"] * val
                used_totals[food["id"]] = round(used_totals.get(food["id"], 0.0) + val, 2)

        items = [
            {
                "food_id": food["id"],
                "label": food["label"],
                "portions": round(val, 2),
                "percentage": round((val / total_portions) * 100.0, 1) if total_portions > 0 else 0.0,
                "kcal": round(food["kcal"] * val, 2),
                "color_hex": food["color_hex"],
            }
            for food, val in active
        ]

        slots_output.append(
            {
                "slot_id": slot_id,
                "short_label": slot_meta["short_label"],
                "full_label": slot_meta["full_label"],
                "default_time": slot_meta["default_time"],
                "total_portions": round(total_portions, 2),
                "total_kcal": round(total_kcal, 2),
                "items": items,
            }
        )

    remaining_pool: Dict[str, float] = {}
    if exchange_counts:
        for fid, count in exchange_counts.items():
            rem = round(float(count or 0.0) - used_totals.get(fid, 0.0), 2)
            if abs(rem) > 0.001:
                remaining_pool[fid] = rem

    return {
        "meal_matrix": {slot_id: dict(meal_matrix.get(slot_id) or {}) for slot_id in MEAL_SLOT_IDS},
        "slots": slots_output,
        "remaining_pool": remaining_pool,
        "totals": {
            "kcal": round(grand_kcal, 2),
            "carb": round(grand_carb, 2),
            "protein": round(grand_protein, 2),
            "fat": round(grand_fat, 2),
        },
    }


def format_portion(value: float) -> str:
    if abs(value - round(value)) < 1e-6:
        return f"{int(round(value))}"
    return f"{value:.1f}"
