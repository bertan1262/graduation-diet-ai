"""
Clinical Anthropometric, BMR, TDEE, Ideal/Adjusted Weight, Practical BMR,
Hydration & Food Exchange Calculator Service.

Upgraded from DietAssist Pro (diet_app) clinical calculation engine while maintaining
100% backward compatibility with the DietAI Mobile App.
"""

from typing import Any, Dict, List, Optional, Tuple

from app.services.exchanges import (
    DEFAULT_FOODS,
    EXCHANGE_VALUES,
    calculate_exchanges_detailed,
    get_active_risk_descriptors,
)

ACTIVITY_MULTIPLIERS: Dict[str, float] = {
    "sedentary": 1.2,      # Hareketsiz (Masa başı iş, spor yok)
    "light": 1.375,        # Az Hareketli (Haftada 1-2 gün hafif spor)
    "moderate": 1.55,      # Orta Hareketli (Haftada 3-4 gün orta düzey spor)
    "active": 1.725,       # Çok Hareketli (Haftada 5-6 gün yoğun spor)
    "very_active": 1.9,    # Aşırı Hareketli (Haftada 7 gün / profesyonel sporcu)
}


def calculate_bmi(weight_kg: float, height_cm: float) -> float:
    """Calculate BMI (Body Mass Index) given weight in kg and height in cm."""
    if height_cm <= 0 or weight_kg <= 0:
        return 0.0
    height_m = height_cm / 100.0
    return round(weight_kg / (height_m ** 2), 2)


def get_bmi_category(bmi: float) -> str:
    """WHO clinical BMI classification label in Turkish."""
    if bmi <= 0:
        return "Bilinmiyor"
    if bmi < 18.5:
        return "Zayıf"
    if bmi < 25.0:
        return "Normal"
    if bmi < 30.0:
        return "Fazla Kilolu"
    if bmi < 35.0:
        return "Obez (Sınıf I)"
    if bmi < 40.0:
        return "Obez (Sınıf II)"
    return "Morbid Obez (Sınıf III)"


def calculate_bmr_with_formula(
    weight_kg: float, height_cm: float, age_years: int, gender: str
) -> Tuple[float, str]:
    """
    Calculate BMR using clinical formula switch (aligned with diet_app):
    - Revised Harris-Benedict (Roza & Shizgal, 1984) for BMI < 30
    - Mifflin-St Jeor for BMI >= 30 (obese individuals, WHO clinical threshold)
    """
    bmi = calculate_bmi(weight_kg, height_cm)
    is_male = gender.lower() == "male"

    if bmi >= 30.0:
        # Mifflin-St Jeor (BKİ >= 30 kg/m² için hastanın kendi ağırlığı ile BMH)
        if is_male:
            bmr = (10 * weight_kg) + (6.25 * height_cm) - (5 * age_years) + 5
        else:
            bmr = (10 * weight_kg) + (6.25 * height_cm) - (5 * age_years) - 161
        return round(bmr, 2), "mifflin_st_jeor"
    else:
        # Revised Harris-Benedict (BKİ < 30 mevcut ağırlık için)
        if is_male:
            bmr = 88.362 + (13.397 * weight_kg) + (4.799 * height_cm) - (5.677 * age_years)
        else:
            bmr = 447.593 + (9.247 * weight_kg) + (3.098 * height_cm) - (4.330 * age_years)
        return round(bmr, 2), "revised_harris_benedict"


def calculate_bmr(weight_kg: float, height_cm: float, age_years: int, gender: str) -> float:
    """Calculate BMR value (kcal/day)."""
    bmr, _ = calculate_bmr_with_formula(weight_kg, height_cm, age_years, gender)
    return bmr


def calculate_practical_bmr(weight_kg: float, gender: str) -> float:
    """
    Pratik BMH formülü (diet_app — İdeal ağırlık veya BKİ >= 30 için düzeltilmiş ağırlık ile):
    - Kadın: 24 × 0.95 × ağırlık
    - Erkek: 24 × 1.0 × ağırlık
    """
    if weight_kg <= 0:
        return 0.0
    factor = 1.0 if gender.lower() == "male" else 0.95
    return round(24.0 * factor * weight_kg, 2)


def calculate_tdee(bmr: float, activity_factor: float) -> float:
    """Calculate TDEE based on BMR and activity factor (1.2 to 1.9)."""
    return round(bmr * activity_factor, 2)


def get_ideal_bmi_info(age_years: int) -> Tuple[int, str]:
    """Yaşa göre hedef ideal BKİ değeri ve yaş aralığı etiketini döndürür (diet_app 65+ dahil)."""
    if age_years <= 24:
        return 21, "19-24 yaş"
    elif age_years <= 34:
        return 22, "25-34 yaş"
    elif age_years <= 44:
        return 23, "35-44 yaş"
    elif age_years <= 54:
        return 24, "45-54 yaş"
    elif age_years <= 64:
        return 25, "55-64 yaş"
    else:
        return 26, "65+ yaş"


def get_ideal_bmi_for_age(age_years: int) -> int:
    """Yaşa göre hedef BKİ (Ideal BMI) değerini döndürür (21-26)."""
    bmi, _ = get_ideal_bmi_info(age_years)
    return bmi


def calculate_ideal_weight(height_cm: float, age_years: int) -> float:
    """Yaşa uygun hedef BKİ ile ideal kiloyu (kg) hesaplar."""
    if height_cm <= 0:
        return 0.0
    ideal_bmi = get_ideal_bmi_for_age(age_years)
    height_m = height_cm / 100.0
    return round(ideal_bmi * (height_m ** 2), 2)


def calculate_adjusted_weight(current_weight_kg: float, ideal_weight_kg: float) -> float:
    """
    BKİ >= 30 için düzeltilmiş ağırlık (Adjusted Body Weight) hesaplar:
    Düzeltilmiş Ağırlık = (Güncel Ağırlık - İdeal Ağırlık) × 0.25 + İdeal Ağırlık
    """
    return round(((current_weight_kg - ideal_weight_kg) * 0.25) + ideal_weight_kg, 2)


def calculate_water_recommendation_ml(weight_kg: float) -> int:
    """Günlük su tüketimi önerisi: Güncel kilo × 35 ml (diet_app)."""
    if weight_kg <= 0:
        return 2000
    return int(round(weight_kg * 35.0))


def resolve_activity_from_sports(
    activity_level: Optional[str] = "sedentary",
    activity_factor: Optional[float] = None,
    does_sports: Optional[bool] = None,
    sports_days_per_week: Optional[int] = None,
) -> Tuple[str, float]:
    """
    Determines the user's activity_level key and numeric multiplier (1.2 - 1.9).
    Priority:
    1. Explicit numeric `activity_factor` (e.g. 1.55 from clinical dropdown)
    2. Onboarding sports questions (`does_sports` & `sports_days_per_week`)
    3. Named `activity_level` string ("sedentary", "light", "moderate", "active", "very_active")
    """
    if activity_factor is not None and 1.0 <= activity_factor <= 2.5:
        closest_level = min(
            ACTIVITY_MULTIPLIERS.keys(),
            key=lambda k: abs(ACTIVITY_MULTIPLIERS[k] - activity_factor),
        )
        return closest_level, round(activity_factor, 3)

    if does_sports is not None or sports_days_per_week is not None:
        if does_sports is False or (sports_days_per_week is not None and sports_days_per_week <= 0):
            return "sedentary", ACTIVITY_MULTIPLIERS["sedentary"]
        days = sports_days_per_week if sports_days_per_week is not None else 2
        if days <= 2:
            return "light", ACTIVITY_MULTIPLIERS["light"]
        elif days <= 4:
            return "moderate", ACTIVITY_MULTIPLIERS["moderate"]
        elif days <= 6:
            return "active", ACTIVITY_MULTIPLIERS["active"]
        else:
            return "very_active", ACTIVITY_MULTIPLIERS["very_active"]

    level_key = (activity_level or "sedentary").lower()
    factor = ACTIVITY_MULTIPLIERS.get(level_key, 1.2)
    return level_key if level_key in ACTIVITY_MULTIPLIERS else "sedentary", factor


def calculate_anthropometrics_summary(
    weight_kg: float,
    height_cm: float,
    age_years: int,
    gender: str,
    activity_factor: float = 1.2,
) -> Dict[str, Any]:
    """
    Returns full dual-card anthropometric calculation breakdown (matching diet_app):
    - Card 1: Current weight (Harris-Benedict if BMI < 30, Mifflin-St Jeor if BMI >= 30)
    - Card 2: Ideal Weight (BMI < 30) or Adjusted Weight (BMI >= 30) via Practical BMR
    """
    bmi = calculate_bmi(weight_kg, height_cm)
    is_obese = bmi >= 30.0
    is_male = gender.lower() == "male"
    factor_str = "1" if is_male else "0.95"

    current_bmr, formula_code = calculate_bmr_with_formula(weight_kg, height_cm, age_years, gender)
    current_tdee = calculate_tdee(current_bmr, activity_factor)
    current_formula = "Mifflin-St Jeor" if is_obese else "Harris-Benedict"

    ideal_bmi, ideal_age_range = get_ideal_bmi_info(age_years)
    ideal_weight = calculate_ideal_weight(height_cm, age_years)

    if is_obese:
        adjusted_weight: Optional[float] = calculate_adjusted_weight(weight_kg, ideal_weight)
        second_bmr = calculate_practical_bmr(adjusted_weight, gender)
        second_formula = f"24 × {factor_str} × Düzeltilmiş Kilo"
    else:
        adjusted_weight = None
        second_bmr = calculate_practical_bmr(ideal_weight, gender)
        second_formula = f"24 × {factor_str} × İdeal Kilo"

    second_tdee = calculate_tdee(second_bmr, activity_factor)

    return {
        "bmi": bmi,
        "bmi_category": get_bmi_category(bmi),
        "is_obese": is_obese,
        "current_weight": weight_kg,
        "current_bmr": current_bmr,
        "current_tdee": current_tdee,
        "current_formula": current_formula,
        "current_formula_code": formula_code,
        "ideal_bmi": ideal_bmi,
        "ideal_bmi_age_range": ideal_age_range,
        "ideal_weight": ideal_weight,
        "adjusted_weight": adjusted_weight,
        "second_bmr": second_bmr,
        "second_tdee": second_tdee,
        "second_formula": second_formula,
        "recommended_water_ml": calculate_water_recommendation_ml(weight_kg),
    }


def calculate_full_anthropometrics(
    weight_kg: float,
    height_cm: float,
    age: int,
    gender: str,
    activity_level: str = "sedentary",
    activity_factor: Optional[float] = None,
    does_sports: Optional[bool] = None,
    sports_days_per_week: Optional[int] = None,
    goal: str = "maintenance",
    calculation_basis: str = "current",
    clinical_risks: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Executes the full clinical calculation pipeline (upgraded with diet_app):
    1. Current BMI & WHO classification
    2. Current BMR (Revised Harris-Benedict for BMI < 30, Mifflin-St Jeor for BMI >= 30)
    3. Resolved Activity Level & Factor (from sports questionnaire or direct input)
    4. Current TDEE
    5. Age-adjusted Ideal BMI (21-26), Ideal Weight (kg), Ideal BMR/TDEE
    6. Adjusted Body Weight (when BMI >= 30) & Practical BMR/TDEE (24 × factor × ref_weight)
    7. Daily Hydration Recommendation (35 ml/kg) & Active Clinical Risk Notes
    8. Goal-adjusted Target Calories & Daily Macro Targets (30% Protein, 40% Carbs, 30% Fat)
    """
    resolved_level, resolved_factor = resolve_activity_from_sports(
        activity_level=activity_level,
        activity_factor=activity_factor,
        does_sports=does_sports,
        sports_days_per_week=sports_days_per_week,
    )

    summary = calculate_anthropometrics_summary(
        weight_kg=weight_kg,
        height_cm=height_cm,
        age_years=age,
        gender=gender,
        activity_factor=resolved_factor,
    )

    bmi = summary["bmi"]
    is_obese = summary["is_obese"]
    bmr = summary["current_bmr"]
    formula_used = summary["current_formula_code"]
    tdee = summary["current_tdee"]

    ideal_bmi = summary["ideal_bmi"]
    ideal_weight_kg = summary["ideal_weight"]
    ideal_bmr, _ = calculate_bmr_with_formula(ideal_weight_kg, height_cm, age, gender)
    ideal_tdee = calculate_tdee(ideal_bmr, resolved_factor)

    adjusted_weight_kg = summary["adjusted_weight"]
    practical_bmr = summary["second_bmr"]
    practical_tdee = summary["second_tdee"]
    practical_bmr_formula = summary["second_formula"]

    # Choose base TDEE ("current" vs "ideal" vs "adjusted" / Card 2)
    normalized_basis = calculation_basis
    if calculation_basis == "adjusted":
        base_tdee = practical_tdee
    elif calculation_basis == "ideal":
        # Backward-compatible: non-obese ideal uses ideal_tdee; if user picks Card 2 explicitly,
        # they can choose "adjusted" (or "ideal" when non-obese).
        base_tdee = ideal_tdee
    else:
        normalized_basis = "current"
        base_tdee = tdee

    # Adjust target calories based on user goal
    if goal == "weight_loss":
        target_calories = base_tdee - 400.0
    elif goal == "muscle_gain":
        target_calories = base_tdee + 300.0
    else:
        target_calories = base_tdee

    # Ethical safety floor: never recommend dangerously low shock diets (< 1200 kcal)
    target_calories = max(round(target_calories, 2), 1200.0)

    # Standard macro distribution (30% Protein, 40% Carbs, 30% Fat)
    protein_g = round((target_calories * 0.30) / 4.0, 1)
    carbs_g = round((target_calories * 0.40) / 4.0, 1)
    fat_g = round((target_calories * 0.30) / 9.0, 1)

    risk_notes: List[str] = [d["quick_note"] for d in get_active_risk_descriptors(clinical_risks)]

    return {
        "bmi": bmi,
        "bmi_category": summary["bmi_category"],
        "is_obese": is_obese,
        "bmr_formula_used": formula_used,
        "bmr": bmr,
        "tdee": tdee,
        "activity_level": resolved_level,
        "activity_factor": resolved_factor,
        "ideal_bmi_for_age": ideal_bmi,
        "ideal_bmi_age_range": summary["ideal_bmi_age_range"],
        "ideal_weight_kg": ideal_weight_kg,
        "ideal_bmr": ideal_bmr,
        "ideal_tdee": ideal_tdee,
        "adjusted_weight_kg": adjusted_weight_kg,
        "practical_bmr": practical_bmr,
        "practical_tdee": practical_tdee,
        "practical_bmr_formula": practical_bmr_formula,
        "recommended_water_ml": summary["recommended_water_ml"],
        "clinical_risk_notes": risk_notes,
        "calculation_basis": normalized_basis,
        "target_calories": target_calories,
        "recommended_protein_g": protein_g,
        "recommended_carbs_g": carbs_g,
        "recommended_fat_g": fat_g,
    }


def calculate_exchanges_total(
    exchange_counts: Dict[str, float],
    custom_macros: Optional[Dict[str, Dict[str, float]]] = None,
) -> Dict[str, float]:
    """
    Given a dict of exchange counts (e.g., {'milk': 2, 'bread': 4, ...}),
    return total kcal, carb, protein, fat.
    """
    detailed = calculate_exchanges_detailed(exchange_counts, custom_macros=custom_macros)
    return {
        "kcal": detailed["kcal"],
        "carb": detailed["carb"],
        "protein": detailed["protein"],
        "fat": detailed["fat"],
    }
