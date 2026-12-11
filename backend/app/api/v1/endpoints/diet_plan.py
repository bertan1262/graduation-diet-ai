from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_user
from app.core.middleware import get_request_id
from app.models.database import get_db
from app.models.user import User
from app.schemas.diet_plan import (
    DietPlan,
    DietPlanGenerateRequest,
    DietPlanPatchSlotRequest,
    DietPlanRegenerateSlotRequest,
    DietPlanSlot,
)
from app.services.diet_plan import (
    generate_daily_diet_plan,
    get_active_diet_plan,
    patch_active_diet_plan_slot,
    regenerate_diet_plan_slot,
)

router = APIRouter(tags=["Diet Plan"])


@router.post("/generate", response_model=DietPlan)
async def generate_diet_plan_endpoint(
    request: Request,
    payload: DietPlanGenerateRequest = Body(default_factory=DietPlanGenerateRequest),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> DietPlan:
    """
    Generates a clinical 6-slot daily diet plan anchored to Turkish Food Exchange presets.
    Uses a single AI call for natural Turkish household-measure instructions, title, summary,
    and 3 tips, falling back deterministically if the AI service is offline or returns invalid JSON.
    Persists as the active plan when the caller is authenticated.
    """
    request_id = get_request_id(request)
    return await generate_daily_diet_plan(
        request_id=request_id,
        target_kcal=payload.target_kcal,
        style_note=payload.style_note,
        gender=payload.gender,
        age=payload.age,
        clinical_risks=payload.clinical_risks,
        intensity=payload.intensity,
        protein_level=payload.protein_level,
        goal=payload.goal,
        user=user,
        db=db,
    )


@router.get("/active", response_model=DietPlan)
def get_active_diet_plan_endpoint(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DietPlan:
    """Returns the authenticated user's currently active daily diet plan (404 if none)."""
    plan = get_active_diet_plan(db, user.id)
    if plan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active diet plan found for this user",
        )
    return plan


@router.post("/regenerate-slot", response_model=DietPlanSlot)
async def regenerate_slot_endpoint(
    payload: DietPlanRegenerateSlotRequest,
    request: Request,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> DietPlanSlot:
    """
    Regenerates natural Turkish meal instructions for a single slot while keeping
    its food exchanges and macro targets identical. Updates the saved active plan
    in PostgreSQL when authenticated and `plan.id` matches the active plan.
    """
    request_id = get_request_id(request)
    updated_slot = await regenerate_diet_plan_slot(
        request_id=request_id,
        plan=payload.plan,
        slot_id=payload.slot_id,
        style_note=payload.style_note,
        user=user,
        db=db,
    )
    if updated_slot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Slot '{payload.slot_id}' not found in provided diet plan",
        )
    return updated_slot


@router.patch("/slot", response_model=DietPlanSlot)
def patch_slot_endpoint(
    payload: DietPlanPatchSlotRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DietPlanSlot:
    """
    Directly updates a single slot's `instructions` in the authenticated user's active
    daily diet plan while preserving its exchanges and macro targets (404 if no active plan).
    """
    updated_slot = patch_active_diet_plan_slot(
        db=db,
        user_id=user.id,
        slot_id=payload.slot_id,
        instructions=payload.instructions,
        plan_id=payload.plan_id,
    )
    if updated_slot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active diet plan found for this user",
        )
    return updated_slot
