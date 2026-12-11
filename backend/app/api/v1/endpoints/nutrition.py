import base64
import binascii
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_optional_user
from app.core.config import settings
from app.core.middleware import get_request_id
from app.models.database import get_db
from app.models.nutrition import MealFoodItem, MealLog
from app.models.user import User
from app.schemas.nutrition import (
    BMRCalculationRequest,
    BMRCalculationResponse,
    BarcodeScanRequest,
    BarcodeScanResponse,
    ExchangeCalculationRequest,
    ExchangeCalculationResponse,
    FoodItemDetection,
    FoodSearchItem,
    FoodSearchResponse,
    FoodsCatalogResponse,
    IngredientEstimate,
    MealDeleteResponse,
    MealDistributionRequest,
    MealDistributionResponse,
    MealLogCreate,
    MealLogRead,
    MealPlanDay,
    NutritionalInfo,
    PhotoAnalysisRequest,
    RecognitionResponse,
    TodayMealsResponse,
)
from app.services import ai_client, barcode_service
from app.services.exchanges import (
    CALORIE_PRESETS,
    CLINICAL_RISK_DESCRIPTORS,
    DEFAULT_FOODS,
    MEAL_SLOTS,
    auto_distribute_exchanges,
    calculate_exchanges_detailed,
    compute_meal_distribution,
)
from app.services.meal_plan import build_weekly_meal_plan
from app.services.profile_service import calculate_metrics, upsert_profile

logger = logging.getLogger("dietai.nutrition")

router = APIRouter()

PHOTO_DISCLAIMER = "Yapay zekâ modeli besin ve porsiyon tahmini sunmaktadır. Tıbbi teşhis içermez."

# Returned only when the AI service is down AND AI_MOCK_FALLBACK=true (development).
DEMO_DETECTION: Dict[str, Any] = {
    "plate_name": "Izgara Tavuk & Kinoa Tabağı",
    "detected_items": [
        {
            "food_name": "Izgara Tavuk Göğsü",
            "estimated_grams": 180,
            "confidence": 0.94,
            "calories": 297,
            "protein": 55.8,
            "carbs": 0.0,
            "fat": 6.5,
            "ingredients": [
                {"name": "Tavuk Göğsü", "grams": 170, "calories": 272},
                {"name": "Zeytinyağı & Baharat", "grams": 10, "calories": 25},
            ],
        },
        {
            "food_name": "Kinoa & Akdeniz Salatası",
            "estimated_grams": 150,
            "confidence": 0.88,
            "calories": 185,
            "protein": 5.2,
            "carbs": 28.4,
            "fat": 6.1,
            "ingredients": [
                {"name": "Haşlanmış Kinoa", "grams": 80, "calories": 96},
                {"name": "Domates & Salatalık", "grams": 55, "calories": 10},
                {"name": "Zeytinyağı & Limon Sosu", "grams": 15, "calories": 79},
            ],
        },
    ],
}


def _clean_base64(image: str) -> str:
    cleaned = image.strip()
    if cleaned.startswith("data:") and "," in cleaned:
        cleaned = cleaned.split(",", 1)[1]
    return "".join(cleaned.split())  # remove line breaks / spaces


def _num(item: Dict[str, Any], *keys: str) -> float:
    for key in keys:
        value = item.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return float(value)
    return 0.0


def _map_ingredients(raw: Any) -> Optional[List[IngredientEstimate]]:
    if not isinstance(raw, list):
        return None
    mapped: List[IngredientEstimate] = []
    for entry in raw:
        if not isinstance(entry, dict):
            continue
        ing_name = entry.get("name") or entry.get("ingredient_name")
        if not isinstance(ing_name, str) or not ing_name.strip():
            continue
        grams = round(_num(entry, "grams", "estimated_grams"), 1)
        raw_kcal = entry.get("calories")
        kcal: Optional[float] = None
        if isinstance(raw_kcal, (int, float)) and not isinstance(raw_kcal, bool):
            kcal = round(float(raw_kcal), 1)
        mapped.append(IngredientEstimate(name=ing_name.strip(), grams=grams, calories=kcal))
    return mapped or None


def map_detection_to_response(data: Dict[str, Any], disclaimer: str = PHOTO_DISCLAIMER) -> RecognitionResponse:
    """Converts the AI service's snake_case detection JSON into the mobile app's RecognitionResponse."""
    foods: List[FoodItemDetection] = []
    for index, item in enumerate(data.get("detected_items") or []):
        if not isinstance(item, dict):
            continue
        name = item.get("food_name") or item.get("name")
        if not isinstance(name, str) or not name.strip():
            continue
        allergens = item.get("allergens")
        raw_source = item.get("nutrition_source") or item.get("nutritionSource")
        nutrition_source = str(raw_source).strip() if isinstance(raw_source, str) and raw_source.strip() else None
        foods.append(
            FoodItemDetection(
                id=f"f-{index + 1}",
                foodName=name.strip(),
                portionGrams=round(_num(item, "estimated_grams", "portion_grams"), 1),
                confidenceScore=round(min(max(_num(item, "confidence"), 0.0), 1.0), 3),
                nutrition=NutritionalInfo(
                    calories=round(_num(item, "calories"), 1),
                    proteinGrams=round(_num(item, "protein", "protein_g"), 1),
                    carbsGrams=round(_num(item, "carbs", "carbs_g"), 1),
                    fatGrams=round(_num(item, "fat", "fat_g"), 1),
                    fiberGrams=round(_num(item, "fiber", "fiber_g"), 1),
                ),
                allergens=[str(a) for a in allergens] if isinstance(allergens, list) else None,
                ingredients=_map_ingredients(item.get("ingredients")),
                nutritionSource=nutrition_source,
            )
        )

    raw_plate = data.get("plate_name") or data.get("plateName")
    plate_name = raw_plate.strip() if isinstance(raw_plate, str) and raw_plate.strip() else None

    # Totals are always recomputed here so they can never disagree with the items.
    total = NutritionalInfo(
        calories=round(sum(f.nutrition.calories for f in foods), 1),
        proteinGrams=round(sum(f.nutrition.proteinGrams for f in foods), 1),
        carbsGrams=round(sum(f.nutrition.carbsGrams for f in foods), 1),
        fatGrams=round(sum(f.nutrition.fatGrams for f in foods), 1),
        fiberGrams=round(sum(f.nutrition.fiberGrams or 0.0 for f in foods), 1),
    )
    return RecognitionResponse(
        timestamp=datetime.now(timezone.utc).isoformat(),
        plateName=plate_name,
        detectedFoods=foods,
        totalNutrition=total,
        disclaimer=disclaimer,
    )


@router.post("/analyze-photo", response_model=RecognitionResponse, tags=["Nutrition"])
async def analyze_photo(payload: PhotoAnalysisRequest, request: Request):
    """
    Receives a food photo (Base64), forwards it to the AI service (`POST /api/v1/cv/detect`)
    and returns detected foods, portions and macros in the mobile app's format.

    If the AI service is down: demo data when AI_MOCK_FALLBACK=true, otherwise HTTP 503.
    """
    image_b64 = _clean_base64(payload.image_base64)
    if not image_b64:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image data is required")
    try:
        base64.b64decode(image_b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="image_base64 is not valid base64")

    request_id = get_request_id(request)
    ai_payload: Dict[str, Any] = {"image_base64": image_b64, "request_id": request_id}
    if payload.meal_type:
        ai_payload["meal_type"] = payload.meal_type

    try:
        detection = await ai_client.request_food_detection(ai_payload, request_id=request_id)
    except ai_client.AIServiceError as exc:
        logger.warning("Food detection failed [%s]: %s", request_id, exc)
        if not settings.AI_MOCK_FALLBACK:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=ai_client.format_ai_service_error_tr(exc),
            )
        return map_detection_to_response(
            DEMO_DETECTION,
            disclaimer="DEMO VERİSİ: AI servisine ulaşılamadı, örnek sonuç gösteriliyor. " + PHOTO_DISCLAIMER,
        )

    return map_detection_to_response(detection)


@router.post("/calculate-bmr", response_model=BMRCalculationResponse, tags=["Nutrition"])
def calculate_bmr_endpoint(
    req: BMRCalculationRequest,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """
    Clinical BMR, TDEE, BMI, and Age-Adjusted Ideal Weight Calculator.

    Works WITHOUT login (pure calculation). If the request has a valid
    `Authorization: Bearer <access_token>`, the answers and results are ALSO saved
    to the user's profile in PostgreSQL and `is_onboarded` becomes true.

    What Frontend needs to send (during Post-Signup Onboarding or Profile Update):
    - Required: `weight_kg`, `height_cm`, `age`, `gender` ("male" | "female")
    - Activity (any one of):
        * Onboarding sports questions: `does_sports` (bool) & `sports_days_per_week` (0-7)
        * Category string: `activity_level` ("sedentary", "light", "moderate", "active", "very_active")
        * Numeric multiplier: `activity_factor` (1.2, 1.375, 1.55, 1.725, 1.9)
    - Optional:
        * `goal`: "weight_loss" | "muscle_gain" | "maintenance"
        * `calculation_basis`: "current" (default) | "ideal" (uses ideal weight TDEE)

    Formula Logic:
    - BMI <= 30: Revised Harris-Benedict (Roza & Shizgal, 1984)
    - BMI > 30: Mifflin-St Jeor (obesity-adjusted clinical formula)
    """
    result = calculate_metrics(req)
    if current_user is not None:
        upsert_profile(db, current_user, req, metrics=result)
    return BMRCalculationResponse(**result)


@router.get("/foods", response_model=FoodsCatalogResponse, tags=["Nutrition"])
def get_foods_catalog():
    """
    Returns canonical Turkish food exchange definitions, 6 daily meal slots,
    clinical calorie presets (1200-2200 kcal), and all 6 clinical risk descriptors.
    """
    return FoodsCatalogResponse(
        foods=DEFAULT_FOODS,
        meal_slots=MEAL_SLOTS,
        calorie_presets=CALORIE_PRESETS,
        clinical_risks=list(CLINICAL_RISK_DESCRIPTORS.values()),
    )


@router.post("/calculate-exchanges", response_model=ExchangeCalculationResponse, tags=["Nutrition"])
def calculate_exchanges_endpoint(req: ExchangeCalculationRequest):
    """
    Calculates total kcal, carbohydrate, protein, fat grams, macro energy percentages,
    calorie delta, and clinical risk warnings from food exchange counts.
    """
    custom_macros = (
        {k: v.model_dump(exclude_none=True) for k, v in req.custom_macros.items()}
        if req.custom_macros
        else None
    )
    risks = req.clinical_risks.model_dump() if req.clinical_risks else None
    detailed = calculate_exchanges_detailed(
        req.exchange_counts,
        custom_macros=custom_macros,
        clinical_risks=risks,
        target_kcal=req.target_kcal,
    )
    return ExchangeCalculationResponse(**detailed)


@router.post("/distribute-meals", response_model=MealDistributionResponse, tags=["Nutrition"])
def distribute_meals_endpoint(req: MealDistributionRequest):
    """
    Deterministically distributes 100% of daily food exchange counts across 6 meal slots
    (breakfast, snack1, lunch, snack2, dinner, snack3) in 0.5-portion increments using
    Largest Remainder allocation, OR evaluates a manually provided 6-slot matrix.
    """
    custom_macros = (
        {k: v.model_dump(exclude_none=True) for k, v in req.custom_macros.items()}
        if req.custom_macros
        else None
    )
    if req.auto_distribute or not req.meal_matrix:
        matrix = auto_distribute_exchanges(req.exchange_counts, custom_macros=custom_macros)
    else:
        matrix = req.meal_matrix

    breakdown = compute_meal_distribution(
        matrix,
        exchange_counts=req.exchange_counts or None,
        custom_macros=custom_macros,
    )
    return MealDistributionResponse(**breakdown)


@router.get("/meal-plan", response_model=List[MealPlanDay], tags=["Nutrition"])
def get_meal_plan(current_user: Optional[User] = Depends(get_optional_user)):
    """
    7-day meal plan (mobile: apiService.getMealPlan). Uses the logged-in user's
    `target_calories` if onboarded, otherwise 2000 kcal. Login optional.
    """
    target = None
    if current_user is not None and current_user.profile is not None:
        target = current_user.profile.target_calories
    return build_weekly_meal_plan(target)


def _format_barcode_response(result: Dict[str, Any]) -> BarcodeScanResponse:
    return BarcodeScanResponse(
        barcode=result["barcode"],
        resolved_code=result["resolved_code"],
        source=result["source"],
        imageUrl=result.get("image_url"),
        detection=FoodItemDetection(
            id=f"barcode-{result['resolved_code']}",
            foodName=result["food_name"],
            portionGrams=result["portion_grams"],
            confidenceScore=0.99,
            nutrition=NutritionalInfo(
                calories=result["calories"],
                proteinGrams=result["protein"],
                carbsGrams=result["carbs"],
                fatGrams=result["fat"],
                fiberGrams=result.get("fiber", 0.0),
            ),
            allergens=result.get("allergens"),
        ),
        disclaimer=barcode_service.BARCODE_DISCLAIMER,
    )


@router.get("/barcode/{code}", response_model=BarcodeScanResponse, tags=["Nutrition"])
async def lookup_barcode_get(code: str):
    """
    Looks up a product barcode (EAN-13/EAN-8/UPC) via Turkish catalog + Open Food Facts v2 with server-side caching.
    """
    try:
        result = await barcode_service.lookup_barcode_or_qr(code)
    except barcode_service.BarcodeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return _format_barcode_response(result)


@router.post("/scan-code", response_model=BarcodeScanResponse, tags=["Nutrition"])
async def scan_barcode_or_qr(payload: BarcodeScanRequest):
    """
    Universal Barcode & QR Code scanner endpoint.
    Accepts numeric barcodes (EAN-13/UPC), GS1 Digital Link QR URLs, or structured JSON QR nutrition payloads.
    """
    try:
        result = await barcode_service.lookup_barcode_or_qr(payload.code)
    except barcode_service.BarcodeNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return _format_barcode_response(result)


@router.get("/search", response_model=FoodSearchResponse, tags=["Nutrition"])
async def search_foods_endpoint(
    q: str = Query(default="", max_length=120, description="Turkish or packaged food search query"),
    limit: int = Query(default=10, ge=1, le=50, description="Maximum number of results to return"),
):
    """
    Searches the local Turkish foods catalog first (Turkish-normalized matching),
    and supplements with cached Open Food Facts results when fewer than `limit` matches exist.
    """
    items = await barcode_service.search_foods(q, limit=limit)
    return FoodSearchResponse(
        query=q.strip(),
        items=[FoodSearchItem(**item) for item in items],
    )


def _meal_log_to_read(meal: MealLog, explicit_name: Optional[str] = None) -> MealLogRead:
    items = meal.detected_items or []
    if explicit_name and explicit_name.strip():
        name = explicit_name.strip()
    elif getattr(meal, "name", None) and str(meal.name).strip():
        name = str(meal.name).strip()
    elif len(items) == 1:
        name = items[0].food_name
    elif len(items) > 1:
        name = ", ".join(it.food_name for it in items)
    else:
        name = meal.meal_type.capitalize()

    portion_grams = round(sum(float(it.portion_grams) for it in items), 1) if items else 0.0
    logged_at = meal.logged_at
    if logged_at.tzinfo is None:
        logged_at = logged_at.replace(tzinfo=timezone.utc)

    return MealLogRead(
        id=meal.id,
        name=name,
        meal_type=meal.meal_type,
        portion_grams=portion_grams,
        total_calories=round(float(meal.total_calories), 1),
        total_protein_g=round(float(meal.total_protein_g), 1),
        total_carbs_g=round(float(meal.total_carbs_g), 1),
        total_fat_g=round(float(meal.total_fat_g), 1),
        total_fiber_g=round(float(meal.total_fiber_g), 1),
        logged_at=logged_at.isoformat(),
    )


@router.post("/meals", response_model=MealLogRead, status_code=status.HTTP_201_CREATED, tags=["Nutrition"])
def create_meal_log(
    payload: MealLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Persists a logged meal (`MealLog` + `MealFoodItem`(s)) in PostgreSQL for the authenticated user.
    """
    meal = MealLog(
        user_id=current_user.id,
        meal_type=payload.meal_type.strip(),
        name=payload.name.strip()[:120] if payload.name and payload.name.strip() else None,
        total_calories=round(float(payload.calories), 1),
        total_protein_g=round(float(payload.protein_grams), 1),
        total_carbs_g=round(float(payload.carbs_grams), 1),
        total_fat_g=round(float(payload.fat_grams), 1),
        total_fiber_g=round(float(payload.fiber_grams), 1),
    )

    if payload.items:
        for item in payload.items:
            meal.detected_items.append(
                MealFoodItem(
                    food_name=item.food_name.strip()[:120],
                    portion_grams=round(float(item.portion_grams), 1),
                    confidence_score=round(float(item.confidence_score), 3),
                    calories=round(float(item.calories), 1),
                    protein_grams=round(float(item.protein_grams), 1),
                    carbs_grams=round(float(item.carbs_grams), 1),
                    fat_grams=round(float(item.fat_grams), 1),
                    fiber_grams=round(float(item.fiber_grams), 1),
                )
            )
    else:
        meal.detected_items.append(
            MealFoodItem(
                food_name=payload.name.strip()[:120],
                portion_grams=round(float(payload.portion_grams), 1),
                confidence_score=1.0,
                calories=round(float(payload.calories), 1),
                protein_grams=round(float(payload.protein_grams), 1),
                carbs_grams=round(float(payload.carbs_grams), 1),
                fat_grams=round(float(payload.fat_grams), 1),
                fiber_grams=round(float(payload.fiber_grams), 1),
            )
        )

    db.add(meal)
    db.commit()
    db.refresh(meal)
    return _meal_log_to_read(meal, explicit_name=payload.name)


@router.get("/meals/today", response_model=TodayMealsResponse, tags=["Nutrition"])
def get_today_meals(
    tz_offset_minutes: int = Query(default=0, ge=-720, le=840),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns today's meal logs for the authenticated user (newest first) along with daily macro totals.
    """
    offset = timedelta(minutes=tz_offset_minutes)
    local_now = datetime.now(timezone.utc) + offset
    local_day_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    day_start = local_day_start - offset
    day_end = day_start + timedelta(days=1)

    logs = (
        db.query(MealLog)
        .options(joinedload(MealLog.detected_items))
        .filter(
            MealLog.user_id == current_user.id,
            MealLog.logged_at >= day_start,
            MealLog.logged_at < day_end,
        )
        .order_by(MealLog.logged_at.desc(), MealLog.id.desc())
        .all()
    )

    meals = [_meal_log_to_read(m) for m in logs]
    totals = NutritionalInfo(
        calories=round(sum(m.total_calories for m in meals), 1),
        proteinGrams=round(sum(m.total_protein_g for m in meals), 1),
        carbsGrams=round(sum(m.total_carbs_g for m in meals), 1),
        fatGrams=round(sum(m.total_fat_g for m in meals), 1),
        fiberGrams=round(sum(m.total_fiber_g for m in meals), 1),
    )
    return TodayMealsResponse(
        date=local_day_start.date().isoformat(),
        meals=meals,
        totals=totals,
    )


@router.delete("/meals/{meal_id}", response_model=MealDeleteResponse, tags=["Nutrition"])
def delete_meal_log(
    meal_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Deletes a meal log owned by the authenticated user. Returns 404 if not found or owned by another user.
    """
    meal = (
        db.query(MealLog)
        .filter(MealLog.id == meal_id, MealLog.user_id == current_user.id)
        .first()
    )
    if meal is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Meal log not found")

    db.delete(meal)
    db.commit()
    return MealDeleteResponse(deleted=True, id=meal_id)
