from pydantic import BaseModel, Field
from typing import Dict, List, Optional


class NutritionalInfo(BaseModel):
    calories: float = Field(..., description="Estimated total calories in kcal")
    proteinGrams: float = Field(..., description="Estimated protein in grams")
    carbsGrams: float = Field(..., description="Estimated carbohydrates in grams")
    fatGrams: float = Field(..., description="Estimated fats in grams")
    fiberGrams: Optional[float] = 0.0


class IngredientEstimate(BaseModel):
    name: str
    grams: float
    calories: Optional[float] = None


class FoodItemDetection(BaseModel):
    id: str
    foodName: str
    portionGrams: float
    confidenceScore: float
    nutrition: NutritionalInfo
    allergens: Optional[List[str]] = None
    ingredients: Optional[List[IngredientEstimate]] = None
    nutritionSource: Optional[str] = None


# ~10 MB decoded image is plenty for a phone photo; protects the API from huge payloads.
MAX_IMAGE_BASE64_CHARS = 14_000_000


class PhotoAnalysisRequest(BaseModel):
    image_base64: str = Field(
        ...,
        max_length=MAX_IMAGE_BASE64_CHARS,
        description="Raw base64 (a `data:image/...;base64,` prefix is also accepted and stripped)",
    )
    meal_type: Optional[str] = Field(
        default=None,
        pattern="^(breakfast|lunch|dinner|snack)$",
        description="Optional hint forwarded to the AI service",
    )


class RecognitionResponse(BaseModel):
    timestamp: str
    plateName: Optional[str] = None
    detectedFoods: List[FoodItemDetection]
    totalNutrition: NutritionalInfo
    disclaimer: str = "Tüm porsiyon ve besin hesaplamaları yapay zekâ tahmini olup tıbbi teşhis niteliği taşımaz."


class MealPlanDay(BaseModel):
    """Matches `MealPlanDay` in mobile/src/types/index.ts (GET /nutrition/meal-plan)."""

    dayName: str
    breakfast: str
    lunch: str
    dinner: str
    snacks: List[str]
    targetCalories: int


# ==============================================================================
# FRONTEND INTEGRATION GUIDE — POST-SIGNUP ONBOARDING & BMR/TDEE CALCULATOR
# ==============================================================================
# When a user registers and opens the app for the first time (`user.is_onboarded == False`),
# the Mobile Frontend should display an Onboarding Questionnaire and send the following
# information to `POST /api/v1/nutrition/calculate-bmr`:
#
# 1. REQUIRED BODY METRICS (Must be collected from the user):
#    - `weight_kg` (float): Current weight in kg (e.g., 70.0)
#    - `height_cm` (float): Height in cm (e.g., 170.0)
#    - `age` (int): Age in years (e.g., 30) -> Used for BMR AND age-adjusted Ideal BMI (21-25)
#    - `gender` (str): Biological sex ("male" or "female")
#
# 2. SPORTS / PHYSICAL ACTIVITY (Frontend can send ANY ONE of these 3 options):
#    - Option A (Onboarding Question - Recommended for Mobile UX):
#      Ask "Spor yapıyor musunuz?" (`does_sports`: bool) and if True,
#      "Haftada kaç gün spor yapıyorsunuz?" (`sports_days_per_week`: int, 0-7).
#      Backend automatically maps days/week -> activity_level & multiplier:
#        * 0 days (or does_sports=False) -> "sedentary" (1.2)
#        * 1-2 days/week                 -> "light" (1.375)
#        * 3-4 days/week                 -> "moderate" (1.55)
#        * 5-6 days/week                 -> "active" (1.725)
#        * 7 days/week                   -> "very_active" (1.9)
#    - Option B (Category String):
#      `activity_level`: "sedentary" | "light" | "moderate" | "active" | "very_active"
#    - Option C (Direct Clinical Multiplier):
#      `activity_factor`: 1.2 | 1.375 | 1.55 | 1.725 | 1.9
#
# 3. GOAL & CLINICAL PREFERENCES (Optional, defaults provided):
#    - `goal` (str): "weight_loss" (-400 kcal) | "muscle_gain" (+300 kcal) | "maintenance"
#    - `calculation_basis` (str):
#        * "current" (default): Calculates target_calories from current weight TDEE
#        * "ideal": Calculates target_calories from age-adjusted ideal weight TDEE
#    - `has_diabetes`, `has_cholesterol`, `has_hypertension` (bool): Clinical risk flags
# ==============================================================================


class BMRCalculationRequest(BaseModel):
    # Required anthropometric inputs
    weight_kg: float = Field(..., gt=0, description="User's current weight in kilograms (e.g. 70.0)")
    height_cm: float = Field(..., gt=0, description="User's height in centimeters (e.g. 170.0)")
    age: int = Field(..., gt=0, le=120, description="User's age in years (e.g. 30)")
    gender: str = Field(..., pattern="^(male|female)$", description="Biological sex: 'male' or 'female'")

    # Activity / Sports onboarding inputs (Frontend can send sports questions OR activity_level)
    does_sports: Optional[bool] = Field(
        default=None,
        description="Onboarding question: Does the user exercise/play sports regularly?",
    )
    sports_days_per_week: Optional[int] = Field(
        default=None,
        ge=0,
        le=7,
        description="Onboarding question: Number of days per week the user exercises (0-7)",
    )
    activity_level: str = Field(
        default="sedentary",
        description="sedentary (1.2), light (1.375), moderate (1.55), active (1.725), very_active (1.9)",
    )
    activity_factor: Optional[float] = Field(
        default=None,
        ge=1.0,
        le=2.5,
        description="Optional direct PAL multiplier (e.g. 1.2, 1.375, 1.55, 1.725, 1.9)",
    )

    # Goal & clinical calculation basis
    goal: str = Field(
        default="maintenance",
        pattern="^(weight_loss|muscle_gain|maintenance)$",
        description="weight_loss, muscle_gain, or maintenance",
    )
    calculation_basis: str = Field(
        default="current",
        pattern="^(current|ideal|adjusted)$",
        description="'current' uses current weight TDEE; 'ideal' uses age-adjusted ideal weight TDEE; 'adjusted' uses Practical BMR TDEE (Adjusted Weight if BMI >= 30, Ideal Weight otherwise)",
    )

    # Optional clinical risk & micronutrient deficiency flags from onboarding / diet_app
    has_diabetes: bool = Field(default=False, description="Diabetes / Insulin resistance flag")
    has_cholesterol: bool = Field(default=False, description="Cholesterol / Hyperlipidemia flag")
    has_hypertension: bool = Field(default=False, description="Hypertension flag")
    has_b12_deficiency: bool = Field(default=False, description="Vitamin B12 deficiency flag")
    has_iron_deficiency: bool = Field(default=False, description="Iron deficiency flag")
    has_magnesium_deficiency: bool = Field(default=False, description="Magnesium deficiency flag")


class BMRCalculationResponse(BaseModel):
    # Current weight calculations
    bmi: float = Field(..., description="Body Mass Index (kg/m^2)")
    bmi_category: str = Field(default="Normal", description="WHO clinical BMI classification label")
    is_obese: bool = Field(default=False, description="True when BMI >= 30.0")
    bmr_formula_used: str = Field(
        ...,
        description="'revised_harris_benedict' (BMI < 30) or 'mifflin_st_jeor' (BMI >= 30)",
    )
    bmr: float = Field(..., description="Basal Metabolic Rate for current weight (kcal/day)")
    tdee: float = Field(..., description="Total Daily Energy Expenditure for current weight (kcal/day)")

    # Resolved activity info
    activity_level: str = Field(..., description="Resolved activity level category")
    activity_factor: float = Field(..., description="Numeric PAL activity multiplier used")

    # Age-adjusted Ideal Weight, Adjusted Weight (BMI >= 30) & Practical BMR (from diet_app)
    ideal_bmi_for_age: int = Field(..., description="Target BMI based on age bracket (21-26)")
    ideal_bmi_age_range: str = Field(default="", description="Age bracket label (e.g. '25-34 yaş', '65+ yaş')")
    ideal_weight_kg: float = Field(..., description="Ideal weight in kg for user's height and age")
    ideal_bmr: float = Field(..., description="BMR calculated using ideal weight (kcal/day)")
    ideal_tdee: float = Field(..., description="TDEE calculated using ideal weight (kcal/day)")
    adjusted_weight_kg: Optional[float] = Field(
        default=None,
        description="Adjusted body weight when BMI >= 30: ((current - ideal) * 0.25) + ideal",
    )
    practical_bmr: float = Field(
        default=0.0,
        description="Practical BMR (24 * (1.0 male | 0.95 female) * adjusted_or_ideal_weight)",
    )
    practical_tdee: float = Field(default=0.0, description="TDEE using Practical BMR")
    practical_bmr_formula: str = Field(default="", description="Human-readable Practical BMR formula string")
    recommended_water_ml: int = Field(default=2000, description="Daily hydration target (weight_kg * 35 ml)")
    clinical_risk_notes: List[str] = Field(default_factory=list, description="Active clinical & deficiency notes")

    # Final daily calorie & macro targets
    calculation_basis: str = Field(
        ...,
        description="Whether target_calories was based on 'current', 'ideal', or 'adjusted' TDEE",
    )
    target_calories: float = Field(..., description="Recommended daily calorie intake (kcal/day)")
    recommended_protein_g: float = Field(..., description="Recommended daily protein (grams)")
    recommended_carbs_g: float = Field(..., description="Recommended daily carbohydrates (grams)")
    recommended_fat_g: float = Field(..., description="Recommended daily fats (grams)")


class ClinicalRisksPayload(BaseModel):
    diabetes: bool = False
    cholesterol: bool = False
    hypertension: bool = False
    b12: bool = False
    iron: bool = False
    magnesium: bool = False


class FoodExchangeWarning(BaseModel):
    food_id: str
    text: str
    is_positive: bool


class CustomFoodMacro(BaseModel):
    label: Optional[str] = None
    carb: float = Field(..., ge=0)
    protein: float = Field(..., ge=0)
    fat: float = Field(..., ge=0)
    kcal: Optional[float] = Field(default=None, ge=0)
    color_hex: Optional[str] = None


class ExchangeCalculationRequest(BaseModel):
    exchange_counts: Dict[str, float] = Field(
        ...,
        description="Mapping of exchange group IDs to portion counts (e.g. {'milk': 2, 'bread': 3, 'meat': 4})",
    )
    custom_macros: Optional[Dict[str, CustomFoodMacro]] = Field(
        default=None,
        description="Optional custom food exchange macro definitions",
    )
    clinical_risks: Optional[ClinicalRisksPayload] = Field(
        default=None,
        description="Optional active clinical risks & deficiencies for warning generation",
    )
    target_kcal: Optional[float] = Field(default=None, gt=0, description="Optional daily calorie target for delta")


class ExchangeCalculationResponse(BaseModel):
    kcal: float
    carb: float
    protein: float
    fat: float
    carb_kcal: float = 0.0
    protein_kcal: float = 0.0
    fat_kcal: float = 0.0
    carb_pct: float = 0.0
    protein_pct: float = 0.0
    fat_pct: float = 0.0
    remaining_kcal: Optional[float] = None
    warnings: List[FoodExchangeWarning] = Field(default_factory=list)


class FoodExchangeItem(BaseModel):
    id: str
    label: str
    category: str
    carb: float
    protein: float
    fat: float
    kcal: float
    color_hex: str


class MealSlotInfo(BaseModel):
    id: str
    short_label: str
    full_label: str
    default_time: str


class CaloriePresetInfo(BaseModel):
    kcal: int
    label: str
    exchange_counts: Dict[str, float]


class ClinicalRiskDescriptor(BaseModel):
    id: str
    label: str
    quick_note: str
    is_deficiency: bool


class FoodsCatalogResponse(BaseModel):
    foods: List[FoodExchangeItem]
    meal_slots: List[MealSlotInfo]
    calorie_presets: List[CaloriePresetInfo]
    clinical_risks: List[ClinicalRiskDescriptor]


class MealDistributionRequest(BaseModel):
    exchange_counts: Dict[str, float] = Field(
        default_factory=dict,
        description="Daily exchange counts per food ID",
    )
    meal_matrix: Optional[Dict[str, Dict[str, float]]] = Field(
        default=None,
        description="Optional manual 6-slot matrix; if omitted or auto_distribute=True, Largest Remainder auto-distribution runs",
    )
    auto_distribute: bool = Field(
        default=True,
        description="When True (or meal_matrix is omitted), deterministically distributes 100% of exchange_counts across 6 meal slots",
    )
    custom_macros: Optional[Dict[str, CustomFoodMacro]] = None


class MealSlotFoodItem(BaseModel):
    food_id: str
    label: str
    portions: float
    percentage: float
    kcal: float
    color_hex: str


class MealSlotBreakdown(BaseModel):
    slot_id: str
    short_label: str
    full_label: str
    default_time: str
    total_portions: float
    total_kcal: float
    items: List[MealSlotFoodItem]


class MealDistributionTotals(BaseModel):
    kcal: float
    carb: float
    protein: float
    fat: float


class MealDistributionResponse(BaseModel):
    meal_matrix: Dict[str, Dict[str, float]]
    slots: List[MealSlotBreakdown]
    remaining_pool: Dict[str, float]
    totals: MealDistributionTotals


class BarcodeScanRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=2048, description="Raw barcode digits or QR code payload/URL")


class BarcodeScanResponse(BaseModel):
    barcode: str
    resolved_code: str
    source: str
    imageUrl: Optional[str] = None
    detection: FoodItemDetection
    disclaimer: str = "Barkod/QR besin değerleri Open Food Facts ve ürün etiket verilerine dayanmaktadır; tıbbi tavsiye değildir."


class MealFoodItemCreate(BaseModel):
    food_name: str = Field(..., min_length=1, max_length=120)
    portion_grams: float = Field(default=100.0, ge=0)
    confidence_score: float = Field(default=1.0, ge=0.0, le=1.0)
    calories: float = Field(default=0.0, ge=0)
    protein_grams: float = Field(default=0.0, ge=0)
    carbs_grams: float = Field(default=0.0, ge=0)
    fat_grams: float = Field(default=0.0, ge=0)
    fiber_grams: float = Field(default=0.0, ge=0)


class MealLogCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    meal_type: str = Field(default="general", min_length=1, max_length=32)
    portion_grams: float = Field(default=100.0, ge=0)
    calories: float = Field(..., ge=0)
    protein_grams: float = Field(..., ge=0)
    carbs_grams: float = Field(..., ge=0)
    fat_grams: float = Field(..., ge=0)
    fiber_grams: float = Field(default=0.0, ge=0)
    items: Optional[List[MealFoodItemCreate]] = None


class MealLogRead(BaseModel):
    id: int
    name: str
    meal_type: str
    portion_grams: float
    total_calories: float
    total_protein_g: float
    total_carbs_g: float
    total_fat_g: float
    total_fiber_g: float
    logged_at: str


class TodayMealsResponse(BaseModel):
    date: str
    meals: List[MealLogRead]
    totals: NutritionalInfo


class MealDeleteResponse(BaseModel):
    deleted: bool = True
    id: int


class FoodSearchItem(BaseModel):
    id: str
    name: str
    category: str
    default_grams: float
    calories_per_100g: float
    protein_per_100g: float
    carbs_per_100g: float
    fat_per_100g: float
    fiber_per_100g: float = 0.0
    allergens: List[str] = Field(default_factory=list)
    source: str


class FoodSearchResponse(BaseModel):
    query: str
    items: List[FoodSearchItem]
