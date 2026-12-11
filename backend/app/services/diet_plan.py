"""
Daily 6-Slot Clinical Diet Plan Generator & Single-Slot Regenerator.

Combines:
  - Deterministic clinical food exchange presets & Largest Remainder 6-slot distribution
    from `app.services.exchanges`
  - Single-call AI Turkish naturalization (title, summary, 3 tips, concrete household-measure
    instructions across all 6 slots) via `app.services.ai_client`
  - Guaranteed portion-faithful deterministic fallback when the local AI service is offline
    or returns malformed JSON
  - PostgreSQL / SQLAlchemy persistence for authenticated users (`diet_plans` table)
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.models.diet_plan import DietPlanRecord
from app.models.user import User, UserProfile
from app.schemas.diet_plan import (
    DietPlan,
    DietPlanExchange,
    DietPlanSlot,
    DietPlanSlotId,
    PlanGoal,
    PlanIntensity,
    PlanProteinLevel,
)
from app.services import ai_client
from app.services.exchanges import (
    CLINICAL_RISK_DESCRIPTORS,
    DEFAULT_FOODS,
    EXCHANGE_VALUES,
    auto_distribute_exchanges,
    calculate_exchanges_detailed,
    compute_meal_distribution,
    format_portion,
    get_closest_preset,
    normalize_clinical_risks,
)
from app.services.prompt_builder import (
    EXCHANGE_REFERENCE_TABLE,
    GENDER_LABELS,
    _clean_bullet,
    build_deterministic_menu_fallback,
    build_menu_polish_payload,
    extract_json_object,
    parse_polished_menu_response,
    render_clinical_guidance,
)

logger = logging.getLogger("dietai.diet_plan")

DETERMINISTIC_MODEL = "deterministic-exchange-mapper"

DIET_PLAN_SLOTS: List[Dict[str, str]] = [
    {"slot_id": "breakfast", "label": "Sabah Kahvaltısı", "time": "08:00"},
    {"slot_id": "snack1", "label": "Ara Öğün 1", "time": "10:30"},
    {"slot_id": "lunch", "label": "Öğle Yemeği", "time": "13:00"},
    {"slot_id": "snack2", "label": "Ara Öğün 2", "time": "16:00"},
    {"slot_id": "dinner", "label": "Akşam Yemeği", "time": "19:00"},
    {"slot_id": "snack3", "label": "Gece Ara Öğünü", "time": "21:30"},
]

SLOT_META_BY_ID: Dict[str, Dict[str, str]] = {s["slot_id"]: s for s in DIET_PLAN_SLOTS}
FOOD_BY_ID: Dict[str, Dict[str, Any]] = {f["id"]: f for f in DEFAULT_FOODS}

# Balanced 0.5-portion steps used to close small gaps between nominal preset kcal
# and raw/adjusted exchange sums while keeping clean 0.5 increments.
_CALIBRATION_STEPS: Tuple[Tuple[str, float], ...] = (
    ("bread", 0.5),
    ("meat", 0.5),
    ("fat", 0.5),
)
_CALIBRATION_PROTEIN_UP_STEPS: Tuple[Tuple[str, float], ...] = (
    ("meat", 0.5),
    ("bread", 0.5),
    ("fat", 0.5),
)
# Downward steps reduce carbs/fats only (respecting clinical floors) so protein boosts remain intact.
_CALIBRATION_DOWN_STEPS: Tuple[Tuple[str, float, float], ...] = (
    ("bread", 0.5, 2.0),
    ("fat", 0.5, 1.5),
    ("fruit", 0.5, 2.0),
    ("oil_seed", 0.5, 0.0),
)

_GOAL_ALIASES: Dict[str, PlanGoal] = {
    "lose_weight": "lose_weight",
    "weight_loss": "lose_weight",
    "gain_muscle": "gain_muscle",
    "muscle_gain": "gain_muscle",
    "maintain": "maintain",
    "maintenance": "maintain",
}

GOAL_LABELS: Dict[str, str] = {
    "lose_weight": "Kilo Verme",
    "gain_muscle": "Kas Kazanımı",
    "maintain": "Kilo Koruma",
}

INTENSITY_LABELS: Dict[str, str] = {
    "light": "Hafif",
    "moderate": "Dengeli",
    "aggressive": "Yoğun",
}

INTENSITY_GUIDANCE: Dict[str, str] = {
    "light": "Hafif tempo: Sürdürülebilir, günlük rutine uyumlu ve yumuşak geçişli öğün seçimleri öner.",
    "moderate": "Dengeli tempo: Makro ve kalori dengesini koruyan, uzun vadede sürdürülebilir ev yemekleri öner.",
    "aggressive": "Yoğun tempo: Hedefe odaklanan, yüksek tokluk sağlayan lifli sebze + kaliteli protein eşleşmelerini öne çıkar ve gizli kalorilerden kaçın.",
}

PROTEIN_LEVEL_LABELS: Dict[str, str] = {
    "standard": "Standart Protein",
    "high": "Yüksek Protein",
    "extra_high": "Ekstra Yüksek Protein",
}

PROTEIN_LEVEL_GUIDANCE: Dict[str, str] = {
    "standard": "Standart protein dağılımı: Dengeli et, yumurta/peynir ve süt grubu seçenekleri sun.",
    "high": "Yüksek protein önceliği: Izgara tavuk göğsü, hindi, balık, yumurta, lor peyniri, süzme yoğurt ve kefir gibi yağsız kaliteli protein kaynaklarını öne çıkar.",
    "extra_high": "Ekstra yüksek protein önceliği: Tüm ana öğünlerde ve destek ara öğünlerde yağsız kırmızı/beyaz et, balık, yumurta beyazı, lor/süzme peynir gibi yoğun proteinli ve düşük doymuş yağlı ev yemeklerine öncelik ver.",
}

# Alternate Turkish household-measure templates for deterministic single-slot
# regeneration so offline swaps still produce fresh equal-value suggestions.
_VARIANT_PHRASES: List[Dict[str, str]] = [
    {
        "milk": "su bardağı tam yağlı süt veya yoğurt (200 ml)",
        "milk_yy": "su bardağı yarım yağlı süt, yoğurt veya sade kefir (200 ml)",
        "bread": "ince dilim tam buğday / ekşi mayalı ekmek (25 g) veya 3 yk bulgur",
        "meat": "köfte kadar (30 g) ızgara/haşlama et, tavuk veya balık",
        "egg_cheese": "adet haşlanmış yumurta veya 1 dilim az yağlı beyaz peynir (30 g)",
        "vegetable": "porsiyon (6 yk) az yağlı sebze yemeği veya bol söğüş salata",
        "fruit": "orta boy taze mevsim meyvesi (elma/armut/portakal)",
        "fat": "tatlı kaşığı zeytinyağı veya 5 adet zeytin",
        "oil_seed": "porsiyon (2 tam ceviz veya 6-8 çiğ badem/fındık)",
    },
    {
        "milk": "su bardağı ev yoğurdu veya 2 su bardağı ayran (200 ml)",
        "milk_yy": "su bardağı sade kefir veya yarım yağlı yoğurt (200 ml)",
        "bread": "porsiyon (3 yemek kaşığı) bulgur pilavı veya 1 küçük kase unsuz çorba",
        "meat": "köfte büyüklüğünde (30 g) fırın somon, hindi veya ızgara tavuk göğsü",
        "egg_cheese": "porsiyon yağsız sebzeli omlet veya lor/süzme peynir (30 g)",
        "vegetable": "porsiyon zeytinyağlı mevsim sebze yemeği veya 1 kase limonlu yeşil salata",
        "fruit": "porsiyon taze mevsim meyvesi (armut, mandalina veya 1 kase çilek)",
        "fat": "porsiyon (1/4 avokado veya 1 tatlı kaşığı sızma zeytinyağı)",
        "oil_seed": "porsiyon çiğ badem/fındık (6-8 adet) veya 2 tam ceviz",
    },
    {
        "milk": "su bardağı süt veya bol naneli cacık (200 ml)",
        "milk_yy": "su bardağı yarım yağlı ayran/yoğurt veya probiyotik kefir (200 ml)",
        "bread": "ince dilim ekşi mayalı çavdar ekmeği (25 g) veya 2 yk haşlanmış mercimek",
        "meat": "köfte kadar (30 g) fırın/haşlama dana eti veya ızgara köfte",
        "egg_cheese": "porsiyon az yağlı menemen veya 2 parmak az tuzlu beyaz peynir (30 g)",
        "vegetable": "porsiyon fırın sebze (kabak, brokoli, biber) veya bol söğüş yeşillik",
        "fruit": "orta boy elma, portakal veya 1 küçük boy muz",
        "fat": "tatlı kaşığı soğuk sıkım zeytinyağı veya 2 tam ceviz içi",
        "oil_seed": "porsiyon çiğ kabak çekirdeği/ceviz (2 tam ceviz karşılığı)",
    },
]

_DEFAULT_TIPS: List[str] = [
    "Gün boyu en az 2-2.5 litre su içmeye özen gösterin.",
    "Öğün saatlerinize düzenli uyarak kan şekeri dengenizi koruyun.",
    "Haftada en az 3-4 gün 30 dakikalık tempolu yürüyüşle planınızı destekleyin.",
]


def extract_profile_risks(profile: Optional[UserProfile]) -> Dict[str, bool]:
    if profile is None:
        return normalize_clinical_risks(None)
    return normalize_clinical_risks(
        {
            "diabetes": profile.has_diabetes,
            "cholesterol": profile.has_cholesterol,
            "hypertension": profile.has_hypertension,
            "b12": profile.has_b12_deficiency,
            "iron": profile.has_iron_deficiency,
            "magnesium": profile.has_magnesium_deficiency,
        }
    )


def normalize_plan_goal(goal: Optional[str]) -> PlanGoal:
    if not goal:
        return "maintain"
    return _GOAL_ALIASES.get(str(goal).strip().lower(), "maintain")


def compute_auto_target_kcal(
    base_kcal: Optional[float],
    goal: Optional[str] = "maintain",
    intensity: PlanIntensity = "moderate",
    gender: Optional[str] = None,
) -> float:
    """
    Computes the auto-adjusted daily calorie target from `base_kcal`, `goal`, `intensity`,
    and `gender` while enforcing clinical floors (1500 male / 1200 female) and 3000 kcal cap.
    """
    safe_base = float(base_kcal) if (base_kcal is not None and base_kcal > 0) else 2000.0
    norm_goal = normalize_plan_goal(goal)

    if intensity == "moderate":
        delta = 0.0
    elif intensity == "light":
        if norm_goal == "lose_weight":
            delta = 150.0
        elif norm_goal == "gain_muscle":
            delta = -100.0
        else:
            delta = 0.0
    elif intensity == "aggressive":
        if norm_goal == "lose_weight":
            delta = -250.0
        elif norm_goal == "gain_muscle":
            delta = 250.0
        else:
            delta = -150.0
    else:
        delta = 0.0

    min_kcal = 1500.0 if gender == "male" else 1200.0
    max_kcal = 3000.0
    return float(round(max(min_kcal, min(max_kcal, safe_base + delta))))


def _calibrate_exchange_counts(
    exchange_counts: Dict[str, float],
    preset_kcal: int,
    *,
    prefer_protein_up: bool = False,
) -> Dict[str, float]:
    """
    Calibrates exchange counts in clean 0.5-portion increments (upward or slightly downward)
    so total plan kcal stays within ±3% of `preset_kcal` while protecting carb/fat floors
    and never reducing boosted protein groups during downward calibration.
    """
    counts = {k: round(float(v), 2) for k, v in exchange_counts.items() if float(v) > 0}
    up_steps = _CALIBRATION_PROTEIN_UP_STEPS if prefer_protein_up else _CALIBRATION_STEPS
    current_kcal = calculate_exchanges_detailed(counts)["kcal"]
    up_idx = 0
    down_idx = 0

    # Bound iterations defensively so we can never loop forever.
    for _ in range(16):
        gap = preset_kcal - current_kcal
        if abs(gap) < 30.0:
            break

        if gap > 0:
            applied = False
            for offset in range(len(up_steps)):
                food_id, step = up_steps[(up_idx + offset) % len(up_steps)]
                step_kcal = EXCHANGE_VALUES[food_id]["kcal"] * step
                if abs((current_kcal + step_kcal) - preset_kcal) < abs(gap):
                    counts[food_id] = round(counts.get(food_id, 0.0) + step, 2)
                    current_kcal = calculate_exchanges_detailed(counts)["kcal"]
                    up_idx = (up_idx + offset + 1) % len(up_steps)
                    applied = True
                    break
            if not applied:
                break
        else:
            applied = False
            for offset in range(len(_CALIBRATION_DOWN_STEPS)):
                food_id, step, floor = _CALIBRATION_DOWN_STEPS[
                    (down_idx + offset) % len(_CALIBRATION_DOWN_STEPS)
                ]
                cur = counts.get(food_id, 0.0)
                if cur - step < floor - 1e-6:
                    continue
                step_kcal = EXCHANGE_VALUES[food_id]["kcal"] * step
                if abs((current_kcal - step_kcal) - preset_kcal) < abs(gap):
                    new_val = round(cur - step, 2)
                    if new_val <= 0.0:
                        counts.pop(food_id, None)
                    else:
                        counts[food_id] = new_val
                    current_kcal = calculate_exchanges_detailed(counts)["kcal"]
                    down_idx = (down_idx + offset + 1) % len(_CALIBRATION_DOWN_STEPS)
                    applied = True
                    break
            if not applied:
                break
    return counts


def apply_protein_level_to_exchanges(
    counts: Dict[str, float],
    protein_level: PlanProteinLevel,
    preset_kcal: int,
) -> Dict[str, float]:
    """
    Adjusts clinical exchange counts for the requested protein tier (`standard`, `high`,
    `extra_high`) and re-calibrates in 0.5-portion steps within ±3% of `preset_kcal` while
    guaranteeing strict protein monotonicity: standard < high < extra_high.
    """
    adjusted = {k: round(float(v), 2) for k, v in counts.items() if float(v) > 0}
    if protein_level == "standard":
        return adjusted

    if protein_level == "high":
        meat_boost = 2.0 if preset_kcal >= 2200 else 1.5
        adjusted["meat"] = round(adjusted.get("meat", 0.0) + meat_boost, 2)
        if preset_kcal >= 2000:
            adjusted["milk_yy"] = round(adjusted.get("milk_yy", 0.0) + 0.5, 2)

        bread_cut = 2.0 if preset_kcal >= 2200 else 1.5
        if "bread" in adjusted:
            adjusted["bread"] = round(max(2.0, adjusted["bread"] - bread_cut), 2)
        if "fat" in adjusted:
            adjusted["fat"] = round(max(1.5, adjusted["fat"] - 0.5), 2)
        return _calibrate_exchange_counts(adjusted, preset_kcal, prefer_protein_up=True)

    if protein_level == "extra_high":
        meat_boost = 3.5 if preset_kcal >= 2200 else 3.0
        adjusted["meat"] = round(adjusted.get("meat", 0.0) + meat_boost, 2)
        adjusted["egg_cheese"] = round(adjusted.get("egg_cheese", 0.0) + 1.0, 2)

        bread_cut = 3.5 if preset_kcal >= 2200 else 3.0
        if "bread" in adjusted:
            adjusted["bread"] = round(max(2.0, adjusted["bread"] - bread_cut), 2)
        if "fat" in adjusted:
            adjusted["fat"] = round(max(1.5, adjusted["fat"] - 1.5), 2)
        return _calibrate_exchange_counts(adjusted, preset_kcal, prefer_protein_up=True)

    return adjusted


def _compute_slot_macros(
    exchanges: List[DietPlanExchange],
) -> Tuple[float, float, float, float]:
    kcal = 0.0
    protein = 0.0
    carbs = 0.0
    fat = 0.0
    for ex in exchanges:
        vals = EXCHANGE_VALUES.get(ex.food_id)
        if not vals:
            continue
        kcal += vals["kcal"] * ex.portions
        protein += vals["protein"] * ex.portions
        carbs += vals["carb"] * ex.portions
        fat += vals["fat"] * ex.portions
    return (
        round(kcal, 1),
        round(protein, 1),
        round(carbs, 1),
        round(fat, 1),
    )


def _build_base_slots(meal_matrix: Dict[str, Dict[str, float]]) -> List[DietPlanSlot]:
    dist = compute_meal_distribution(meal_matrix)
    dist_by_id = {s["slot_id"]: s for s in dist["slots"]}

    slots: List[DietPlanSlot] = []
    for meta in DIET_PLAN_SLOTS:
        sid = meta["slot_id"]
        dist_slot = dist_by_id.get(sid) or {"items": []}
        exchanges = [
            DietPlanExchange(
                food_id=it["food_id"],
                label=it["label"],
                portions=float(it["portions"]),
            )
            for it in dist_slot["items"]
        ]
        target_kcal, protein_g, carbs_g, fat_g = _compute_slot_macros(exchanges)
        slots.append(
            DietPlanSlot(
                slot_id=sid,  # type: ignore[arg-type]
                label=meta["label"],
                time=meta["time"],
                target_kcal=target_kcal,
                protein_g=protein_g,
                carbs_g=carbs_g,
                fat_g=fat_g,
                exchanges=exchanges,
                instructions=[],
            )
        )
    return slots


def _build_deterministic_tips(
    clinical_risks: Dict[str, bool],
    intensity: PlanIntensity = "moderate",
    protein_level: PlanProteinLevel = "standard",
) -> List[str]:
    tips: List[str] = []
    for key, desc in CLINICAL_RISK_DESCRIPTORS.items():
        if clinical_risks.get(key):
            tips.append(desc["quick_note"])
        if len(tips) == 3:
            break

    if len(tips) < 3 and protein_level == "extra_high":
        tips.append(
            "Ekstra yüksek protein alımını desteklemek için gün boyu en az 2.5-3 litre su tüketin ve yağsız protein kaynaklarına öncelik verin."
        )
    elif len(tips) < 3 and protein_level == "high":
        tips.append(
            "Yüksek protein hedefi için ızgara tavuk, balık, yumurta ve lor/süzme yoğurt gibi yağsız kaynakları tercih edin."
        )

    if len(tips) < 3 and intensity == "aggressive":
        tips.append(
            "Yoğun program temposunda öğün saatlerine düzenli uyarak ve bol lifli sebze tüketerek tokluğunuzu koruyun."
        )
    elif len(tips) < 3 and intensity == "light":
        tips.append(
            "Hafif tempoda sürdürülebilir alışkanlık kazanmak için öğünleri atlamadan dengeli porsiyonlarla ilerleyin."
        )

    for default_tip in _DEFAULT_TIPS:
        if len(tips) >= 3:
            break
        tips.append(default_tip)
    return tips[:3]


def _build_deterministic_title(
    preset_kcal: int,
    intensity: PlanIntensity = "moderate",
    protein_level: PlanProteinLevel = "standard",
) -> str:
    if intensity == "moderate" and protein_level == "standard":
        return f"{preset_kcal} kcal Dengeli Günlük Beslenme Planı"

    protein_prefix = (
        "Ekstra Yüksek Proteinli "
        if protein_level == "extra_high"
        else ("Yüksek Proteinli " if protein_level == "high" else "")
    )
    intensity_label = INTENSITY_LABELS.get(intensity, "Dengeli")
    return f"{preset_kcal} kcal {protein_prefix}{intensity_label} Günlük Beslenme Planı"


def _build_deterministic_summary(
    preset_kcal: int,
    clinical_risks: Dict[str, bool],
    style_note: Optional[str],
    intensity: PlanIntensity = "moderate",
    protein_level: PlanProteinLevel = "standard",
) -> str:
    active_labels = [
        desc["label"]
        for key, desc in CLINICAL_RISK_DESCRIPTORS.items()
        if clinical_risks.get(key)
    ]
    base = (
        f"Günlük {preset_kcal} kcal hedefine göre Türkiye Besin Değişim Listesi ile "
        "dengelenmiş 6 öğünlük klinik beslenme planınız."
    )
    if intensity != "moderate" or protein_level != "standard":
        base += (
            f" Tempo: {INTENSITY_LABELS.get(intensity, intensity)} | "
            f"Protein: {PROTEIN_LEVEL_LABELS.get(protein_level, protein_level)}."
        )
    if active_labels:
        base += f" Klinik dikkat alanları: {', '.join(active_labels)}."
    if style_note and style_note.strip():
        base += f" Tercih notu: {style_note.strip()}."
    return base


def _render_variant_instructions(
    exchanges: List[DietPlanExchange],
    variant_index: int,
    clinical_risks: Optional[Dict[str, bool]] = None,
) -> List[str]:
    norm = normalize_clinical_risks(clinical_risks)
    phrases = _VARIANT_PHRASES[variant_index % len(_VARIANT_PHRASES)]
    instructions: List[str] = []
    for ex in exchanges:
        phrase = phrases.get(ex.food_id, f"porsiyon {ex.label}")
        if norm["hypertension"]:
            phrase = phrase.replace("5 adet zeytin", "2 tam tuzsuz ceviz")
            phrase = phrase.replace("az yağlı beyaz peynir", "az tuzlu ve az yağlı beyaz peynir")
        if norm["iron"] and ex.food_id == "meat":
            phrase = f"{phrase} (yanında bol limonlu yeşillik ile)"
        instructions.append(f"{format_portion(ex.portions)} {phrase}")
    return instructions


def _build_deterministic_slot_variant(
    slot: DietPlanSlot,
    clinical_risks: Optional[Dict[str, bool]] = None,
) -> List[str]:
    if not slot.exchanges:
        return []
    previous_norm = [line.strip().lower() for line in slot.instructions]
    for idx in range(len(_VARIANT_PHRASES)):
        candidate = _render_variant_instructions(slot.exchanges, idx, clinical_risks)
        if [line.strip().lower() for line in candidate] != previous_norm:
            return candidate
    # Guaranteed distinct wording if all variants somehow matched
    return _render_variant_instructions(slot.exchanges, 1, clinical_risks)


_COMPACT_PLAN_ONE_SHOT = (
    'ÖRNEK ÇIKTI:\n'
    '{"title":"1800 kcal Dengeli Günlük Plan","summary":"Evde pratik hazırlanan 6 öğünlük dengeli plan.",'
    '"tips":["Günde en az 2.5 litre su için.","Salatalara 1 tatlı kaşığı zeytinyağı ekleyin.","Öğün saatlerine düzenli uyun."],'
    '"slots":{"breakfast":["1 haşlanmış yumurta","1 dilim az yağlı peynir (30 g)","2 ince dilim tam buğday ekmeği"],'
    '"snack1":["1 orta boy elma","2 tam ceviz"],"lunch":["2 köfte kadar (60 g) ızgara tavuk","6 yk sebze yemeği","3 yk bulgur pilavı"],'
    '"snack2":["1 su bardağı sade kefir","1 porsiyon armut"],"dinner":["2 köfte kadar (60 g) fırın somon","1 kase zeytinyağlı salata","1 dilim tam buğday ekmeği"],'
    '"snack3":["1 su bardağı yarım yağlı yoğurt"]}}'
)


def build_daily_plan_ai_payload(
    *,
    request_id: str,
    slots: List[DietPlanSlot],
    target_kcal: float,
    preset_kcal: int,
    gender: Optional[str] = None,
    age: Optional[int] = None,
    clinical_risks: Optional[Dict[str, Any]] = None,
    style_note: Optional[str] = None,
    intensity: PlanIntensity = "moderate",
    protein_level: PlanProteinLevel = "standard",
    goal: Optional[PlanGoal] = None,
) -> Dict[str, Any]:
    """Single LLM request payload generating Turkish instructions for all 6 slots + title, summary, 3 tips."""
    guidance = render_clinical_guidance(clinical_risks)
    norm_goal = normalize_plan_goal(goal)
    profile_guidance_block = (
        f"\nPLAN PROFİLİ:\n"
        f"- Hedef: {GOAL_LABELS.get(norm_goal, 'Kilo Koruma')}\n"
        f"- Program Temposu ({INTENSITY_LABELS.get(intensity, intensity)}): "
        f"{INTENSITY_GUIDANCE.get(intensity, INTENSITY_GUIDANCE['moderate'])}\n"
        f"- Protein Seviyesi ({PROTEIN_LEVEL_LABELS.get(protein_level, protein_level)}): "
        f"{PROTEIN_LEVEL_GUIDANCE.get(protein_level, PROTEIN_LEVEL_GUIDANCE['standard'])}"
    )
    style_block = (
        f"\nKULLANICI TERCİH / ALERJİ NOTU (MUTLAKA UY):\n{style_note.strip()[:200]}"
        if style_note and style_note.strip()
        else ""
    )

    slot_lines: List[str] = []
    for slot in slots:
        if not slot.exchanges:
            slot_lines.append(f"- {slot.slot_id} ({slot.time} {slot.label}): BOŞ -> []")
            continue
        desc = ", ".join(
            f"{ex.label}: {format_portion(ex.portions)} porsiyon" for ex in slot.exchanges
        )
        slot_lines.append(
            f"- {slot.slot_id} ({slot.time} {slot.label}, ~{int(round(slot.target_kcal))} kcal): {desc}"
        )

    system_prompt = (
        "Sen bir Türk klinik diyetisyen asistanısın.\n"
        "GÖREVİN: Sana verilen 6 öğünlük besin değişimlerini (porsiyon sayılarını) HİÇ DEĞİŞTİRMEDEN "
        "evde kolayca hazırlanabilecek, ev ölçüleriyle (su bardağı, yemek kaşığı, dilim, köfte kadar, adet) "
        "doğal Türkçe günlük diyet planına dönüştürmek ve kısa başlık, özet ile 3 pratik ipucu üretmektir.\n"
        "KESİN KURALLAR:\n"
        "1. DEĞİŞİM PORSİYONLARINI ASLA DEĞİŞTİRME, KALORİ UYDURMA, YENİ GRUP EKLEME VEYA ÇIKARMA.\n"
        "2. Klinik risklere, program temposuna, protein seviyesine ve kullanıcı tercih/alerji notlarına eksiksiz uy.\n"
        "3. 'BOŞ' yazan öğünler için boş liste [] döndür.\n"
        "4. SADECE geçerli tek bir JSON nesnesi döndür; markdown veya açıklama ekleme.\n\n"
        f"{EXCHANGE_REFERENCE_TABLE}\n\n{_COMPACT_PLAN_ONE_SHOT}"
    )

    user_prompt = (
        f"DANIŞAN: Cinsiyet={GENDER_LABELS.get(gender or '', gender or '-')}, "
        f"Yaş={age or '-'}, Hedef={int(round(target_kcal))} kcal (Şablon: {preset_kcal} kcal)"
        f"{profile_guidance_block}\n"
        f"KLİNİK KURALLAR:\n{guidance}{style_block}\n\n"
        f"6 ÖĞÜN DEĞİŞİM DAĞILIMI (BİREBİR KORU):\n" + "\n".join(slot_lines) + "\n\n"
        "İSTENEN JSON ŞEMASI:\n"
        "{\n"
        '  "title": "Kısa ve motive edici Türkçe başlık",\n'
        '  "summary": "1-2 cümlelik Türkçe plan özeti",\n'
        '  "tips": ["İpucu 1", "İpucu 2", "İpucu 3"],\n'
        '  "slots": {\n'
        '    "breakfast": ["..."],\n'
        '    "snack1": ["..."],\n'
        '    "lunch": ["..."],\n'
        '    "snack2": ["..."],\n'
        '    "dinner": ["..."],\n'
        '    "snack3": ["..."]\n'
        "  }\n"
        "}"
    )

    return {
        "request_id": request_id,
        "system_prompt": system_prompt,
        "messages": [{"role": "user", "content": user_prompt}],
        "prompt": user_prompt,
        "options": {"temperature": 0.35, "max_tokens": 1100, "language": "tr", "json_mode": True},
    }


def parse_daily_plan_ai_response(
    raw: str,
    slots: List[DietPlanSlot],
) -> Optional[Dict[str, Any]]:
    obj = extract_json_object(raw)
    if not obj:
        return None

    slot_container = obj.get("slots") if isinstance(obj.get("slots"), dict) else obj

    parsed_slots: Dict[str, List[str]] = {}
    parsed_non_empty_count = 0
    for slot in slots:
        sid = slot.slot_id
        if not slot.exchanges:
            parsed_slots[sid] = []
            continue
        raw_items = slot_container.get(sid)
        if isinstance(raw_items, list):
            cleaned = [_clean_bullet(item) for item in raw_items if _clean_bullet(item)]
        elif isinstance(raw_items, str):
            cleaned = [_clean_bullet(line) for line in raw_items.splitlines() if _clean_bullet(line)]
        else:
            cleaned = []
        if cleaned:
            parsed_non_empty_count += 1
        parsed_slots[sid] = cleaned

    if parsed_non_empty_count == 0:
        return None

    raw_title = obj.get("title")
    title = raw_title.strip() if isinstance(raw_title, str) and raw_title.strip() else None

    raw_summary = obj.get("summary") or obj.get("notes")
    summary = raw_summary.strip() if isinstance(raw_summary, str) and raw_summary.strip() else None

    raw_tips = obj.get("tips")
    tips: List[str] = []
    if isinstance(raw_tips, list):
        tips = [_clean_bullet(t) for t in raw_tips if _clean_bullet(t)][:3]

    return {
        "slots": parsed_slots,
        "title": title,
        "summary": summary,
        "tips": tips,
    }


def save_active_diet_plan(db: Session, user_id: int, plan: DietPlan) -> DietPlanRecord:
    """Deactivates any previous active plan for `user_id` and persists the new active plan."""
    (
        db.query(DietPlanRecord)
        .filter(DietPlanRecord.user_id == user_id, DietPlanRecord.is_active.is_(True))
        .update({"is_active": False}, synchronize_session=False)
    )
    record = DietPlanRecord(
        id=plan.id,
        user_id=user_id,
        is_active=True,
        plan_json=plan.model_dump(),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get_active_diet_plan(db: Session, user_id: int) -> Optional[DietPlan]:
    record = (
        db.query(DietPlanRecord)
        .filter(DietPlanRecord.user_id == user_id, DietPlanRecord.is_active.is_(True))
        .order_by(DietPlanRecord.created_at.desc())
        .first()
    )
    if record is None:
        return None
    return DietPlan.model_validate(record.plan_json)


def update_active_diet_plan_slot(
    db: Session,
    user_id: int,
    plan_id: str,
    updated_slot: DietPlanSlot,
) -> bool:
    """Updates a single slot inside the user's matching active plan record in DB."""
    record = (
        db.query(DietPlanRecord)
        .filter(
            DietPlanRecord.id == plan_id,
            DietPlanRecord.user_id == user_id,
            DietPlanRecord.is_active.is_(True),
        )
        .first()
    )
    if record is None:
        return False

    plan_data = dict(record.plan_json)
    new_slots = []
    replaced = False
    for existing in plan_data.get("slots", []):
        if existing.get("slot_id") == updated_slot.slot_id:
            new_slots.append(updated_slot.model_dump())
            replaced = True
        else:
            new_slots.append(dict(existing))
    if not replaced:
        return False

    plan_data["slots"] = new_slots
    record.plan_json = plan_data
    flag_modified(record, "plan_json")
    db.add(record)
    db.commit()
    return True


def patch_active_diet_plan_slot(
    db: Session,
    user_id: int,
    slot_id: DietPlanSlotId,
    instructions: List[str],
    plan_id: Optional[str] = None,
) -> Optional[DietPlanSlot]:
    """
    Replaces `instructions` for a matching slot in the user's active `DietPlanRecord`
    while preserving exchanges and all macro targets. Returns the updated `DietPlanSlot`
    or `None` if no matching active plan / slot exists.
    """
    query = db.query(DietPlanRecord).filter(
        DietPlanRecord.user_id == user_id,
        DietPlanRecord.is_active.is_(True),
    )
    if plan_id:
        query = query.filter(DietPlanRecord.id == plan_id)
    record = query.order_by(DietPlanRecord.created_at.desc()).first()
    if record is None:
        return None

    cleaned_instructions = [str(line).strip() for line in instructions if str(line).strip()]
    if not cleaned_instructions:
        return None

    plan_data = dict(record.plan_json)
    new_slots: List[Dict[str, Any]] = []
    updated_slot: Optional[DietPlanSlot] = None

    for existing in plan_data.get("slots", []):
        if existing.get("slot_id") == slot_id:
            slot_obj = DietPlanSlot.model_validate(existing)
            updated_slot = slot_obj.model_copy(update={"instructions": cleaned_instructions})
            new_slots.append(updated_slot.model_dump())
        else:
            new_slots.append(dict(existing))

    if updated_slot is None:
        return None

    plan_data["slots"] = new_slots
    record.plan_json = plan_data
    flag_modified(record, "plan_json")
    db.add(record)
    db.commit()
    return updated_slot


async def generate_daily_diet_plan(
    *,
    request_id: str,
    target_kcal: Optional[float] = None,
    style_note: Optional[str] = None,
    gender: Optional[str] = None,
    age: Optional[int] = None,
    clinical_risks: Optional[Dict[str, bool]] = None,
    intensity: PlanIntensity = "moderate",
    protein_level: PlanProteinLevel = "standard",
    goal: Optional[PlanGoal] = None,
    user: Optional[User] = None,
    db: Optional[Session] = None,
) -> DietPlan:
    profile = user.profile if user is not None else None
    resolved_gender = gender or (profile.gender if profile else None)
    resolved_age = age or (profile.age if profile else None)
    resolved_goal = normalize_plan_goal(goal or (profile.goal if profile else None))

    if target_kcal is not None:
        if intensity == "moderate":
            # Backward-compatible explicit target_kcal clamp (preserve <1200 if explicitly passed)
            resolved_target = (
                float(target_kcal)
                if target_kcal < 1200.0
                else float(max(1200.0, min(3000.0, float(target_kcal))))
            )
        else:
            resolved_target = compute_auto_target_kcal(
                target_kcal, resolved_goal, intensity, resolved_gender
            )
    else:
        base_kcal = (
            profile.target_calories
            if profile and profile.target_calories
            else 2000.0
        )
        resolved_target = compute_auto_target_kcal(
            base_kcal, resolved_goal, intensity, resolved_gender
        )

    resolved_risks = (
        normalize_clinical_risks(clinical_risks)
        if clinical_risks is not None
        else extract_profile_risks(profile)
    )
    cleaned_style_note = style_note.strip() if style_note and style_note.strip() else None

    preset = get_closest_preset(resolved_target)
    preset_kcal = int(preset["kcal"])
    base_counts = _calibrate_exchange_counts(preset["exchange_counts"], preset_kcal)
    calibrated_counts = apply_protein_level_to_exchanges(
        base_counts, protein_level, preset_kcal
    )
    meal_matrix = auto_distribute_exchanges(calibrated_counts)
    base_slots = _build_base_slots(meal_matrix)

    fallback = build_deterministic_menu_fallback(meal_matrix, clinical_risks=resolved_risks)
    fallback_meals = fallback["meals"]
    fallback_tips = _build_deterministic_tips(
        resolved_risks, intensity=intensity, protein_level=protein_level
    )
    fallback_title = _build_deterministic_title(
        preset_kcal, intensity=intensity, protein_level=protein_level
    )
    fallback_summary = _build_deterministic_summary(
        preset_kcal,
        resolved_risks,
        cleaned_style_note,
        intensity=intensity,
        protein_level=protein_level,
    )

    ai_payload = build_daily_plan_ai_payload(
        request_id=request_id,
        slots=base_slots,
        target_kcal=resolved_target,
        preset_kcal=preset_kcal,
        gender=resolved_gender,
        age=resolved_age,
        clinical_risks=resolved_risks,
        style_note=cleaned_style_note,
        intensity=intensity,
        protein_level=protein_level,
        goal=resolved_goal,
    )

    ai_available = False
    model_name = DETERMINISTIC_MODEL
    title = fallback_title
    summary = fallback_summary
    tips = list(fallback_tips)
    instructions_by_slot: Dict[str, List[str]] = {
        slot.slot_id: list(fallback_meals.get(slot.slot_id, [])) for slot in base_slots
    }

    try:
        completion = await ai_client.request_chat_completion(ai_payload)
        parsed = parse_daily_plan_ai_response(completion.text, base_slots)
        if parsed is not None:
            ai_available = True
            model_name = completion.model
            if parsed["title"]:
                title = parsed["title"]
            if parsed["summary"]:
                summary = parsed["summary"]
            if parsed["tips"]:
                merged_tips = list(parsed["tips"])
                for ft in fallback_tips:
                    if len(merged_tips) >= 3:
                        break
                    if ft not in merged_tips:
                        merged_tips.append(ft)
                tips = merged_tips[:3]
            for slot in base_slots:
                ai_items = parsed["slots"].get(slot.slot_id) or []
                if ai_items:
                    instructions_by_slot[slot.slot_id] = ai_items
        else:
            logger.warning(
                "Daily diet plan AI response was not valid JSON [%s]; using deterministic fallback.",
                request_id,
            )
    except ai_client.AIServiceError as exc:
        logger.warning("AI daily diet plan generation failed [%s]: %s", request_id, exc)

    final_slots = [
        slot.model_copy(update={"instructions": instructions_by_slot.get(slot.slot_id, [])})
        for slot in base_slots
    ]

    plan = DietPlan(
        id=str(uuid.uuid4()),
        created_at=datetime.now(timezone.utc).isoformat(),
        title=title,
        target_kcal=round(resolved_target, 1),
        preset_kcal=preset_kcal,
        intensity=intensity,
        protein_level=protein_level,
        summary=summary,
        tips=tips,
        style_note=cleaned_style_note,
        slots=final_slots,
        ai_available=ai_available,
        model=model_name,
    )

    if user is not None and db is not None:
        save_active_diet_plan(db, user.id, plan)

    return plan


async def regenerate_diet_plan_slot(
    *,
    request_id: str,
    plan: DietPlan,
    slot_id: DietPlanSlotId,
    style_note: Optional[str] = None,
    user: Optional[User] = None,
    db: Optional[Session] = None,
) -> Optional[DietPlanSlot]:
    target_slot = next((s for s in plan.slots if s.slot_id == slot_id), None)
    if target_slot is None:
        return None

    profile = user.profile if user is not None else None
    resolved_risks = extract_profile_risks(profile)

    # Reconstruct the exact exchange matrix from the plan so exchanges stay 100% identical.
    meal_matrix: Dict[str, Dict[str, float]] = {
        s.slot_id: {ex.food_id: ex.portions for ex in s.exchanges} for s in plan.slots
    }

    note_parts: List[str] = []
    if style_note and style_note.strip():
        note_parts.append(style_note.strip())
    elif plan.style_note and plan.style_note.strip():
        note_parts.append(plan.style_note.strip())
    if target_slot.instructions:
        prev_joined = "; ".join(target_slot.instructions)
        note_parts.append(
            f"Önceki öneriden farklı, aynı değişim porsiyonlarına sahip yeni bir Türk mutfağı alternatifi üret (Önceki: {prev_joined})."
        )
    combined_note = " ".join(note_parts)[:500] if note_parts else None

    ai_payload = build_menu_polish_payload(
        request_id=request_id,
        meal_matrix=meal_matrix,
        target_kcal=plan.target_kcal,
        gender=profile.gender if profile else None,
        age=profile.age if profile else None,
        clinical_risks=resolved_risks,
        slot_id=slot_id,
        custom_style_note=combined_note,
    )

    new_instructions: Optional[List[str]] = None
    try:
        completion = await ai_client.request_chat_completion(ai_payload)
        parsed = parse_polished_menu_response(
            completion.text,
            meal_matrix=meal_matrix,
            slot_id=slot_id,
        )
        if parsed is not None:
            candidate = parsed["meals"].get(slot_id)
            if isinstance(candidate, list) and (candidate or not target_slot.exchanges):
                new_instructions = candidate
    except ai_client.AIServiceError as exc:
        logger.warning("AI slot regeneration failed [%s] for %s: %s", request_id, slot_id, exc)

    if new_instructions is None:
        new_instructions = _build_deterministic_slot_variant(
            target_slot,
            clinical_risks=resolved_risks,
        )

    # Preserve identical exchanges & macros; only instructions change.
    updated_slot = target_slot.model_copy(update={"instructions": new_instructions})

    if user is not None and db is not None:
        update_active_diet_plan_slot(db, user.id, plan.id, updated_slot)

    return updated_slot
