from app.services.calculations import (
    calculate_adjusted_weight,
    calculate_anthropometrics_summary,
    calculate_bmi,
    calculate_bmr,
    calculate_exchanges_total,
    calculate_full_anthropometrics,
    calculate_ideal_weight,
    calculate_practical_bmr,
    calculate_tdee,
    calculate_water_recommendation_ml,
    get_ideal_bmi_for_age,
    resolve_activity_from_sports,
)
from app.services.exchanges import (
    CALORIE_PRESETS,
    auto_distribute_exchanges,
    calculate_exchanges_detailed,
    compute_meal_distribution,
)


def test_calculate_bmi():
    assert calculate_bmi(70, 170) == 24.22
    assert calculate_bmi(0, 170) == 0.0


def test_ideal_bmi_includes_65_plus():
    assert get_ideal_bmi_for_age(20) == 21
    assert get_ideal_bmi_for_age(30) == 22
    assert get_ideal_bmi_for_age(40) == 23
    assert get_ideal_bmi_for_age(50) == 24
    assert get_ideal_bmi_for_age(60) == 25
    assert get_ideal_bmi_for_age(65) == 26
    assert get_ideal_bmi_for_age(72) == 26


def test_calculate_bmr_formula_switch():
    # BMI < 30: Revised Harris-Benedict
    assert calculate_bmr(70, 170, 30, "male") == 1671.67
    assert calculate_bmr(60, 160, 25, "female") == 1389.84
    # BMI >= 30 (Obese): Mifflin-St Jeor (including exact boundary BMI = 30.0)
    assert calculate_bmr(100, 170, 30, "male") == 1917.5
    # 75 kg at 158.11 cm -> BMI = 30.00 -> Mifflin-St Jeor
    assert calculate_bmr(75, 158.11, 30, "female") == round((10 * 75) + (6.25 * 158.11) - (5 * 30) - 161, 2)


def test_practical_bmr_adjusted_weight_and_water():
    assert calculate_practical_bmr(60, "female") == 1368.0
    assert calculate_practical_bmr(70, "male") == 1680.0
    assert calculate_adjusted_weight(100, 60) == 70.0
    assert calculate_water_recommendation_ml(70) == 2450


def test_anthropometrics_summary_obese_and_non_obese():
    res_normal = calculate_anthropometrics_summary(60, 165, 30, "female", 1.2)
    assert res_normal["is_obese"] is False
    assert res_normal["adjusted_weight"] is None
    assert res_normal["ideal_bmi"] == 22
    assert res_normal["second_bmr"] == calculate_practical_bmr(res_normal["ideal_weight"], "female")

    res_obese = calculate_anthropometrics_summary(95, 165, 66, "female", 1.2)
    assert res_obese["is_obese"] is True
    assert res_obese["ideal_bmi"] == 26
    expected_ideal = calculate_ideal_weight(165, 66)
    expected_adj = calculate_adjusted_weight(95, expected_ideal)
    assert res_obese["adjusted_weight"] == expected_adj
    assert res_obese["second_bmr"] == calculate_practical_bmr(expected_adj, "female")


def test_calculate_tdee_and_ideal_weight():
    assert calculate_tdee(1000, 1.2) == 1200.0
    assert calculate_ideal_weight(170, 30) == 63.58


def test_resolve_activity_from_sports_onboarding():
    assert resolve_activity_from_sports(does_sports=False) == ("sedentary", 1.2)
    assert resolve_activity_from_sports(does_sports=True, sports_days_per_week=2) == ("light", 1.375)
    assert resolve_activity_from_sports(does_sports=True, sports_days_per_week=4) == ("moderate", 1.55)
    assert resolve_activity_from_sports(does_sports=True, sports_days_per_week=6) == ("active", 1.725)
    assert resolve_activity_from_sports(does_sports=True, sports_days_per_week=7) == ("very_active", 1.9)


def test_calculate_full_anthropometrics():
    res = calculate_full_anthropometrics(
        weight_kg=70,
        height_cm=170,
        age=30,
        gender="male",
        does_sports=True,
        sports_days_per_week=3,
        goal="weight_loss",
        calculation_basis="current",
        clinical_risks={"iron": True, "b12": True},
    )
    assert res["bmi"] == 24.22
    assert res["is_obese"] is False
    assert res["bmr_formula_used"] == "revised_harris_benedict"
    assert res["bmr"] == 1671.67
    assert res["activity_level"] == "moderate"
    assert res["activity_factor"] == 1.55
    assert res["ideal_bmi_for_age"] == 22
    assert res["ideal_weight_kg"] == 63.58
    assert res["recommended_water_ml"] == 2450
    assert len(res["clinical_risk_notes"]) == 2


def test_calculate_exchanges_total_and_warnings():
    counts = {
        "milk": 2,    # 2 * 114 = 228
        "bread": 3,   # 3 * 68 = 204
        "meat": 2,    # 2 * 69 = 138
    }
    totals = calculate_exchanges_total({"milk": 2, "bread": 3, "meat": 0})
    assert totals["kcal"] == 432.0
    assert totals["carb"] == 63.0
    assert totals["protein"] == 18.0

    detailed = calculate_exchanges_detailed(counts, clinical_risks={"iron": True}, target_kcal=600)
    assert detailed["kcal"] == 570.0
    assert detailed["remaining_kcal"] == 30.0
    assert any(w["food_id"] == "milk" and not w["is_positive"] for w in detailed["warnings"])
    assert any(w["food_id"] == "meat" and w["is_positive"] for w in detailed["warnings"])


def test_auto_distribute_exchanges_zero_remainder():
    preset_1800 = next(p for p in CALORIE_PRESETS if p["kcal"] == 1800)["exchange_counts"]
    expected_totals = calculate_exchanges_total(preset_1800)
    matrix = auto_distribute_exchanges(preset_1800)
    dist = compute_meal_distribution(matrix, exchange_counts=preset_1800)
    assert dist["remaining_pool"] == {}
    assert len(dist["slots"]) == 6
    assert dist["totals"]["kcal"] == expected_totals["kcal"] == 1689.0
