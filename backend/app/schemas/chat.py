"""
Chat API contracts.

Field names intentionally mirror the mobile app's TypeScript types
(`UserDietContext`, `ChatMessage`, `SuggestedMealAction` in mobile/src/types/index.ts),
which is why some fields are camelCase.
"""

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

SESSION_ID_PATTERN = r"^[A-Za-z0-9_-]{8,64}$"


class ActivePlanSlotContext(BaseModel):
    """Single meal slot snapshot from the user's active daily diet plan."""

    model_config = ConfigDict(extra="ignore")

    slotId: str
    label: str
    time: str
    instructions: List[str] = Field(default_factory=list)
    targetKcal: float
    done: bool = False


class ActivePlanContext(BaseModel):
    """Active daily diet plan summary sent alongside chat messages."""

    model_config = ConfigDict(extra="ignore")

    title: str
    targetKcal: float
    slots: List[ActivePlanSlotContext] = Field(default_factory=list)


class UserDietContext(BaseModel):
    """Today's live diet state, computed on the phone and sent with every chat message."""

    model_config = ConfigDict(extra="ignore")

    targetCalories: Optional[float] = None
    consumedCalories: Optional[float] = None
    remainingCalories: Optional[float] = None
    consumedProtein: Optional[float] = None
    targetProtein: Optional[float] = None
    consumedCarbs: Optional[float] = None
    targetCarbs: Optional[float] = None
    consumedFat: Optional[float] = None
    targetFat: Optional[float] = None
    waterIntakeMl: Optional[float] = None
    waterGoalMl: Optional[float] = None
    goal: Optional[str] = Field(default=None, max_length=32)
    currentWeightKg: Optional[float] = None
    targetWeightKg: Optional[float] = None
    bmr: Optional[float] = None
    recentMealNames: Optional[List[str]] = Field(default=None, max_length=20)
    activePlan: Optional[ActivePlanContext] = None


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    user_context: Optional[UserDietContext] = None
    session_id: Optional[str] = Field(
        default=None,
        pattern=SESSION_ID_PATTERN,
        description=(
            "Conversation id returned by a previous response. Send it back to keep the "
            "conversation memory. Omit it (guest) or send a new one to start a fresh chat."
        ),
    )


class SuggestedMeal(BaseModel):
    """Optional structured meal suggestion the AI service may return (mobile: SuggestedMealAction)."""

    name: str = Field(..., min_length=1, max_length=120)
    portionGrams: float = Field(..., ge=0.0, le=5000.0)
    mealType: Literal["breakfast", "lunch", "dinner", "snack"]
    calories: float = Field(..., ge=0.0, le=10000.0)
    proteinGrams: float = Field(..., ge=0.0, le=1000.0)
    carbsGrams: float = Field(..., ge=0.0, le=1000.0)
    fatGrams: float = Field(..., ge=0.0, le=1000.0)
    fiberGrams: Optional[float] = Field(default=None, ge=0.0, le=500.0)
    sugarGrams: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    sodiumMg: Optional[float] = Field(default=None, ge=0.0, le=50000.0)


class PlanSwapSuggestion(BaseModel):
    """Optional structured active-plan slot swap emitted via `[PLAN_SWAP]` tag."""

    slotId: Literal["breakfast", "snack1", "lunch", "snack2", "dinner", "snack3"]
    instructions: List[str] = Field(..., min_length=1, max_length=15)
    reason: Optional[str] = Field(default=None, max_length=300)

    @field_validator("instructions")
    @classmethod
    def _validate_non_empty_instructions(cls, v: List[str]) -> List[str]:
        cleaned = [str(item).strip() for item in v if str(item).strip()]
        if not cleaned:
            raise ValueError("instructions must contain at least one non-empty item")
        return cleaned


class ChatResponse(BaseModel):
    id: str
    sender: Literal["assistant"] = "assistant"
    content: str
    timestamp: str
    session_id: str
    safety_flag_triggered: bool = False
    isMedicalWarning: bool = False
    suggestedMeal: Optional[SuggestedMeal] = None
    planSwap: Optional[PlanSwapSuggestion] = None
    model: Optional[str] = None
    ai_available: bool = True


class ChatHistoryMessage(BaseModel):
    id: str
    sender: Literal["user", "assistant"]
    content: str
    timestamp: str
    safety_flag_triggered: bool = False
    isMedicalWarning: bool = False


class ChatHistoryResponse(BaseModel):
    session_id: Optional[str] = None
    messages: List[ChatHistoryMessage]


class ChatDeleteResponse(BaseModel):
    deleted_turns: int


class MenuPolishRequest(BaseModel):
    meal_matrix: Dict[str, Dict[str, float]] = Field(
        ...,
        description="6-slot exchange matrix (breakfast, snack1, lunch, snack2, dinner, snack3)",
    )
    slot_id: Optional[Literal["breakfast", "snack1", "lunch", "snack2", "dinner", "snack3"]] = Field(
        default=None,
        description="Optional single meal slot to regenerate; omit to polish the full day",
    )
    target_kcal: Optional[float] = None
    gender: Optional[Literal["male", "female"]] = None
    age: Optional[int] = Field(default=None, gt=0, le=120)
    clinical_risks: Optional[Dict[str, bool]] = None
    custom_style_note: Optional[str] = Field(default=None, max_length=500)


class MenuPolishResponse(BaseModel):
    meals: Dict[str, List[str]]
    suggested_notes: Optional[str] = None
    model: str
    ai_available: bool = True


class ExtractProfileRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=1000)


class ExtractProfileResponse(BaseModel):
    full_name: Optional[str] = None
    gender: Optional[Literal["male", "female"]] = None
    age: Optional[int] = None
    weight_kg: Optional[float] = None
    height_cm: Optional[float] = None
    activity_factor: Optional[float] = None
    goal: Optional[Literal["weight_loss", "muscle_gain", "maintenance"]] = None
    has_diabetes: bool = False
    has_cholesterol: bool = False
    has_hypertension: bool = False
    has_b12_deficiency: bool = False
    has_iron_deficiency: bool = False
    has_magnesium_deficiency: bool = False
    model: str = "regex-fallback"
    ai_available: bool = True
