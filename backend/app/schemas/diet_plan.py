from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field

DietPlanSlotId = Literal["breakfast", "snack1", "lunch", "snack2", "dinner", "snack3"]


class DietPlanExchange(BaseModel):
    food_id: str
    label: str
    portions: float = Field(..., ge=0.0)


class DietPlanSlot(BaseModel):
    slot_id: DietPlanSlotId
    label: str
    time: str
    target_kcal: float = Field(..., ge=0.0)
    protein_g: float = Field(..., ge=0.0)
    carbs_g: float = Field(..., ge=0.0)
    fat_g: float = Field(..., ge=0.0)
    exchanges: List[DietPlanExchange] = Field(default_factory=list)
    instructions: List[str] = Field(default_factory=list)


class DietPlan(BaseModel):
    id: str
    created_at: str
    title: str
    target_kcal: float = Field(..., gt=0.0)
    preset_kcal: int = Field(..., gt=0)
    summary: str
    tips: List[str] = Field(default_factory=list)
    style_note: Optional[str] = None
    slots: List[DietPlanSlot] = Field(..., min_length=6, max_length=6)
    ai_available: bool
    model: str


class DietPlanGenerateRequest(BaseModel):
    target_kcal: Optional[float] = Field(default=None, gt=0.0, le=10000.0)
    style_note: Optional[str] = Field(default=None, max_length=200)
    gender: Optional[Literal["male", "female"]] = None
    age: Optional[int] = Field(default=None, gt=0, le=120)
    clinical_risks: Optional[Dict[str, bool]] = None


class DietPlanRegenerateSlotRequest(BaseModel):
    plan: DietPlan
    slot_id: DietPlanSlotId
    style_note: Optional[str] = Field(default=None, max_length=200)
