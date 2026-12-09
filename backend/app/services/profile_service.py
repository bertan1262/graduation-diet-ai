"""Saving the onboarding questionnaire + calculated clinical metrics to PostgreSQL."""

from typing import Optional

from sqlalchemy.orm import Session

from app.models.user import User, UserProfile
from app.schemas.nutrition import BMRCalculationRequest
from app.services.calculations import calculate_full_anthropometrics


def calculate_metrics(req: BMRCalculationRequest) -> dict:
    return calculate_full_anthropometrics(
        weight_kg=req.weight_kg,
        height_cm=req.height_cm,
        age=req.age,
        gender=req.gender,
        activity_level=req.activity_level,
        activity_factor=req.activity_factor,
        does_sports=req.does_sports,
        sports_days_per_week=req.sports_days_per_week,
        goal=req.goal,
        calculation_basis=req.calculation_basis,
        clinical_risks={
            "diabetes": req.has_diabetes,
            "cholesterol": req.has_cholesterol,
            "hypertension": req.has_hypertension,
            "b12": req.has_b12_deficiency,
            "iron": req.has_iron_deficiency,
            "magnesium": req.has_magnesium_deficiency,
        },
    )


_PROFILE_METRIC_COLUMNS = {
    "bmi",
    "is_obese",
    "bmr_formula_used",
    "bmr",
    "tdee",
    "activity_level",
    "activity_factor",
    "ideal_bmi_for_age",
    "ideal_weight_kg",
    "ideal_bmr",
    "ideal_tdee",
    "adjusted_weight_kg",
    "practical_bmr",
    "practical_tdee",
    "recommended_water_ml",
    "calculation_basis",
    "target_calories",
    "recommended_protein_g",
    "recommended_carbs_g",
    "recommended_fat_g",
}


def upsert_profile(
    db: Session,
    user: User,
    req: BMRCalculationRequest,
    metrics: Optional[dict] = None,
    full_name: Optional[str] = None,
) -> UserProfile:
    """
    Creates or updates the user's profile row and marks the user as onboarded.
    `metrics` can be passed if they were already calculated (avoids doing it twice).
    """
    metrics = metrics or calculate_metrics(req)

    if req.does_sports is not None:
        does_sports = req.does_sports
    else:
        does_sports = bool(req.sports_days_per_week)
    sports_days = (req.sports_days_per_week or 0) if does_sports else 0

    profile = user.profile
    if profile is None:
        profile = UserProfile()
        user.profile = profile  # cascade adds it to the session and sets user_id

    if full_name is not None:
        profile.full_name = full_name

    profile.weight_kg = req.weight_kg
    profile.height_cm = req.height_cm
    profile.age = req.age
    profile.gender = req.gender
    profile.does_sports = does_sports
    profile.sports_days_per_week = sports_days
    profile.goal = req.goal
    profile.has_diabetes = req.has_diabetes
    profile.has_cholesterol = req.has_cholesterol
    profile.has_hypertension = req.has_hypertension
    profile.has_b12_deficiency = req.has_b12_deficiency
    profile.has_iron_deficiency = req.has_iron_deficiency
    profile.has_magnesium_deficiency = req.has_magnesium_deficiency

    # Calculated fields (only persist columns that exist on UserProfile)
    for key, value in metrics.items():
        if key in _PROFILE_METRIC_COLUMNS:
            setattr(profile, key, value)

    user.is_onboarded = True
    db.commit()
    db.refresh(profile)
    return profile
