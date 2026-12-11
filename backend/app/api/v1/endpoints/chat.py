import json
import logging
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from app.api.deps import UserSnapshot, get_optional_user_snapshot
from app.core.config import settings
from app.core.middleware import get_request_id
from app.schemas.chat import (
    SESSION_ID_PATTERN,
    ChatDeleteResponse,
    ChatHistoryMessage,
    ChatHistoryResponse,
    ChatRequest,
    ChatResponse,
    ExtractProfileRequest,
    ExtractProfileResponse,
    MenuPolishRequest,
    MenuPolishResponse,
    PlanSwapSuggestion,
    SuggestedMeal,
    UserDietContext,
)
from app.services import ai_client
from app.services.chat_history import (
    ChatHistoryStore,
    ChatTurn,
    NewChatTurn,
    get_chat_store,
    new_session_id,
)
from app.services.guardrails import (
    MEDICAL_REFUSAL_MESSAGE,
    check_response_safety,
    evaluate_message,
)
from app.services.prompt_builder import (
    build_chat_payload,
    build_deterministic_menu_fallback,
    build_extract_profile_payload,
    build_menu_polish_payload,
    extract_json_object,
    extract_plan_swap_from_text,
    extract_profile_deterministic,
    extract_suggested_meal_from_text,
    parse_polished_menu_response,
)

logger = logging.getLogger("dietai.chat")

router = APIRouter(tags=["Chat"])


def _offline_fallback_reply(message: str, diet: Optional[UserDietContext], profile: Optional[dict]) -> str:
    """Used only when the local AI service is unreachable and AI_MOCK_FALLBACK=true."""
    target = (
        (diet.targetCalories if diet and diet.targetCalories is not None else None)
        or (profile.get("target_calories") if profile else None)
        or 2000
    )
    remaining = diet.remainingCalories if diet and diet.remainingCalories is not None else None
    budget_note = (
        f"Günlük {int(round(target))} kcal hedefinizde kalan {int(round(remaining))} kcal "
        if remaining is not None
        else f"Günlük {int(round(target))} kcal hedefiniz "
    )
    return (
        f"{budget_note}doğrultusunda '{message}' için porsiyon kontrolüne dikkat etmeniz, "
        "tabağınızda lif ve protein dengesini korumanız ve yeterli su tüketmeniz önerilir. "
        "(Not: Yerel AI servisine şu anda ulaşılamadığı için çevrimdışı yedek yanıt gösteriliyor.)"
    )


async def _resolve_session_id(
    requested_session_id: Optional[str],
    user: Optional[UserSnapshot],
    store: ChatHistoryStore,
) -> str:
    """
    1. If the client sent a `session_id`, use it.
    2. Otherwise, if the user is logged in, reuse their latest session in MongoDB
       (so the current mobile app — which doesn't send `session_id` yet — still
       gets conversation memory automatically once logged in).
    3. Otherwise, start a new session.
    """
    if requested_session_id:
        return requested_session_id
    if user is not None:
        latest = await store.get_latest_session_id(user.user_id)
        if latest:
            return latest
    return new_session_id()


_SUGGESTED_MEAL_OPEN = "[SUGGESTED_MEAL]"
_PLAN_SWAP_OPEN = "[PLAN_SWAP]"
_STRUCTURED_TAG_MARKERS = (_SUGGESTED_MEAL_OPEN, _PLAN_SWAP_OPEN)


def _partial_tag_prefix_len(text: str, marker: str = _SUGGESTED_MEAL_OPEN) -> int:
    """Returns the length of the longest suffix of `text` that starts `marker` (case-insensitive)."""
    upper = text.upper()
    max_len = min(len(upper), len(marker) - 1)
    for k in range(max_len, 0, -1):
        if upper.endswith(marker[:k]):
            return k
    return 0


def _parse_suggested_meal(raw: Optional[dict]) -> Optional[SuggestedMeal]:
    if not raw:
        return None
    try:
        return SuggestedMeal.model_validate(raw)
    except ValidationError:
        logger.warning("Ignoring invalid suggested_meal from AI service: %s", raw)
        return None


def _parse_plan_swap(raw: Optional[dict]) -> Optional[PlanSwapSuggestion]:
    if not raw:
        return None
    try:
        return PlanSwapSuggestion.model_validate(raw)
    except ValidationError:
        logger.warning("Ignoring invalid plan_swap from AI service: %s", raw)
        return None


def _extract_structured_tags(text: str):
    """Extracts both [SUGGESTED_MEAL] and [PLAN_SWAP] tags while returning clean visible text."""
    clean_text, extracted_meal = extract_suggested_meal_from_text(text)
    clean_text, extracted_swap = extract_plan_swap_from_text(clean_text)
    return clean_text, extracted_meal, extracted_swap


@router.post("/message", response_model=ChatResponse)
async def send_chat_message(
    payload: ChatRequest,
    request: Request,
    user: Optional[UserSnapshot] = Depends(get_optional_user_snapshot),
    store: ChatHistoryStore = Depends(get_chat_store),
):
    """
    Main chat middleware between the Mobile App and the Local AI Service.

    Steps:
      1. Guardrail check (blocks medical diagnosis/prescription requests immediately).
      2. Load the user's profile from PostgreSQL (if logged in) + today's live
         `user_context` sent by the mobile app.
      3. Load the last `CHAT_HISTORY_LIMIT` turns of this conversation from MongoDB.
      4. Build `system_prompt` + `messages` and POST them to the local AI service
         (`{AI_SERVICE_URL}/api/v1/llm/chat`).
      5. Save the new turn to MongoDB and return the reply to the mobile app.
    """
    started = time.perf_counter()
    request_id = get_request_id(request)
    user_id = user.user_id if user is not None else None
    profile = user.profile if user is not None else None
    diet_dict = payload.user_context.model_dump(exclude_none=True) if payload.user_context else None

    session_id = await _resolve_session_id(payload.session_id, user, store)
    verdict = evaluate_message(payload.message)

    # 1. Hard medical block -> do NOT call the AI service
    if verdict.blocked:
        saved = await store.save_turn(
            NewChatTurn(
                session_id=session_id,
                user_id=user_id,
                user_message=payload.message,
                assistant_response=MEDICAL_REFUSAL_MESSAGE,
                safety_flag_triggered=True,
                triggered_keywords=verdict.matched_keywords,
                user_context_snapshot=diet_dict,
                model_name="guardrail",
                latency_ms=round((time.perf_counter() - started) * 1000, 1),
            )
        )
        return ChatResponse(
            id=saved.id,
            content=MEDICAL_REFUSAL_MESSAGE,
            timestamp=saved.created_at.isoformat(),
            session_id=session_id,
            safety_flag_triggered=True,
            isMedicalWarning=True,
            model="guardrail",
            ai_available=True,
        )

    # 2. Load recent chat turns from MongoDB and build the AI service request
    history: List[ChatTurn] = await store.get_recent_turns(
        session_id=session_id,
        user_id=user_id,
        limit=settings.CHAT_HISTORY_LIMIT,
    )
    ai_payload = build_chat_payload(
        request_id=request_id,
        session_id=session_id,
        user_id=user_id,
        message=payload.message,
        history=history,
        profile=profile,
        diet_today=diet_dict,
        verdict=verdict,
    )

    # 3. Call the local AI service
    suggested_meal: Optional[SuggestedMeal] = None
    plan_swap: Optional[PlanSwapSuggestion] = None
    ai_available = True
    try:
        completion = await ai_client.request_chat_completion(ai_payload)
        clean_text, extracted_meal, extracted_swap = _extract_structured_tags(completion.text)
        suggested_meal = _parse_suggested_meal(completion.suggested_meal or extracted_meal)
        plan_swap = _parse_plan_swap(extracted_swap)
        if not clean_text and suggested_meal is not None:
            clean_text = (
                f"{suggested_meal.name} ({int(round(suggested_meal.portionGrams))} g, "
                f"{int(round(suggested_meal.calories))} kcal) öneriyorum."
            )
        elif not clean_text and plan_swap is not None:
            clean_text = f"Planındaki öğün için önerilen değişiklik: {', '.join(plan_swap.instructions)}"
        reply_text = clean_text or completion.text
        model_name = completion.model
        safety_flag = verdict.flagged or completion.safety_flag or check_response_safety(reply_text)
    except ai_client.AIServiceError as exc:
        logger.warning("AI chat service failed [%s]: %s", request_id, exc)
        if not settings.AI_MOCK_FALLBACK:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=ai_client.format_ai_service_error_tr(exc),
            )
        reply_text = _offline_fallback_reply(payload.message, payload.user_context, profile)
        model_name = "offline-fallback"
        safety_flag = verdict.flagged
        ai_available = False

    # 4. Save this turn to MongoDB so the next message remembers it
    saved = await store.save_turn(
        NewChatTurn(
            session_id=session_id,
            user_id=user_id,
            user_message=payload.message,
            assistant_response=reply_text,
            safety_flag_triggered=safety_flag,
            triggered_keywords=verdict.matched_keywords,
            user_context_snapshot=diet_dict,
            model_name=model_name,
            latency_ms=round((time.perf_counter() - started) * 1000, 1),
        )
    )

    return ChatResponse(
        id=saved.id,
        content=reply_text,
        timestamp=saved.created_at.isoformat(),
        session_id=session_id,
        safety_flag_triggered=safety_flag,
        isMedicalWarning=safety_flag,
        suggestedMeal=suggested_meal,
        planSwap=plan_swap,
        model=model_name,
        ai_available=ai_available,
    )


@router.post("/stream")
async def stream_chat_message(
    payload: ChatRequest,
    request: Request,
    user: Optional[UserSnapshot] = Depends(get_optional_user_snapshot),
    store: ChatHistoryStore = Depends(get_chat_store),
):
    """
    Server-Sent Events (SSE) streaming version of `POST /api/v1/chat/message`.
    Emits `data: {"delta": "...", "session_id": "...", "model": "..."}\\n\\n` as LM Studio/Ollama
    generates tokens, saves the completed turn to MongoDB, and finishes with
    `data: {"done": true, "id": "...", "session_id": "...", "safety_flag_triggered": ...}\\n\\n`.
    """
    started = time.perf_counter()
    request_id = get_request_id(request)
    user_id = user.user_id if user is not None else None
    profile = user.profile if user is not None else None
    diet_dict = payload.user_context.model_dump(exclude_none=True) if payload.user_context else None

    session_id = await _resolve_session_id(payload.session_id, user, store)
    verdict = evaluate_message(payload.message)

    async def sse_generator():
        # 1. Hard medical guardrail block -> emit immediately without calling AI service
        if verdict.blocked:
            saved = await store.save_turn(
                NewChatTurn(
                    session_id=session_id,
                    user_id=user_id,
                    user_message=payload.message,
                    assistant_response=MEDICAL_REFUSAL_MESSAGE,
                    safety_flag_triggered=True,
                    triggered_keywords=verdict.matched_keywords,
                    user_context_snapshot=diet_dict,
                    model_name="guardrail",
                    latency_ms=round((time.perf_counter() - started) * 1000, 1),
                )
            )
            yield f"data: {json.dumps({'delta': MEDICAL_REFUSAL_MESSAGE, 'session_id': session_id, 'model': 'guardrail'}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'done': True, 'id': saved.id, 'session_id': session_id, 'timestamp': saved.created_at.isoformat(), 'safety_flag_triggered': True, 'isMedicalWarning': True, 'model': 'guardrail', 'ai_available': True}, ensure_ascii=False)}\n\n"
            return

        history: List[ChatTurn] = await store.get_recent_turns(
            session_id=session_id,
            user_id=user_id,
            limit=settings.CHAT_HISTORY_LIMIT,
        )
        ai_payload = build_chat_payload(
            request_id=request_id,
            session_id=session_id,
            user_id=user_id,
            message=payload.message,
            history=history,
            profile=profile,
            diet_today=diet_dict,
            verdict=verdict,
        )

        raw_chunks: List[str] = []
        pending = ""
        suppressing = False
        emitted_any = False
        model_name = "local-llm"
        ai_available = True

        try:
            async for delta, used_model in ai_client.stream_chat_completion(ai_payload):
                raw_chunks.append(delta)
                model_name = used_model
                if suppressing:
                    continue
                pending += delta
                upper_pending = pending.upper()
                earliest_idx = -1
                for marker in _STRUCTURED_TAG_MARKERS:
                    pos = upper_pending.find(marker)
                    if pos != -1 and (earliest_idx == -1 or pos < earliest_idx):
                        earliest_idx = pos
                if earliest_idx != -1:
                    safe_prefix = pending[:earliest_idx].rstrip()
                    if safe_prefix:
                        emitted_any = True
                        yield f"data: {json.dumps({'delta': safe_prefix, 'session_id': session_id, 'model': used_model}, ensure_ascii=False)}\n\n"
                    pending = ""
                    suppressing = True
                    continue

                hold = max(_partial_tag_prefix_len(pending, m) for m in _STRUCTURED_TAG_MARKERS)
                if hold:
                    to_emit = pending[:-hold]
                    pending = pending[-hold:]
                else:
                    to_emit = pending
                    pending = ""

                if to_emit:
                    emitted_any = True
                    yield f"data: {json.dumps({'delta': to_emit, 'session_id': session_id, 'model': used_model}, ensure_ascii=False)}\n\n"
        except ai_client.AIServiceError as exc:
            logger.warning("AI chat stream failed [%s]: %s", request_id, exc)
            if not raw_chunks:
                try:
                    completion = await ai_client.request_chat_completion(ai_payload)
                    model_name = completion.model
                    raw_chunks.append(completion.text)
                    clean_fb, _, _ = _extract_structured_tags(completion.text)
                    if clean_fb:
                        emitted_any = True
                        yield f"data: {json.dumps({'delta': clean_fb, 'session_id': session_id, 'model': model_name}, ensure_ascii=False)}\n\n"
                except ai_client.AIServiceError as non_stream_exc:
                    logger.warning("AI non-stream fallback also failed [%s]: %s", request_id, non_stream_exc)
                    ai_available = False
                    if not settings.AI_MOCK_FALLBACK:
                        yield f"data: {json.dumps({'error': ai_client.format_ai_service_error_tr(non_stream_exc)}, ensure_ascii=False)}\n\n"
                        return
                    fallback = _offline_fallback_reply(payload.message, payload.user_context, profile)
                    raw_chunks.append(fallback)
                    model_name = "offline-fallback"
                    emitted_any = True
                    yield f"data: {json.dumps({'delta': fallback, 'session_id': session_id, 'model': model_name}, ensure_ascii=False)}\n\n"
            else:
                ai_available = False
                yield f"data: {json.dumps({'error': 'AI stream interrupted'}, ensure_ascii=False)}\n\n"
                return

        if not suppressing and pending:
            emitted_any = True
            yield f"data: {json.dumps({'delta': pending, 'session_id': session_id, 'model': model_name}, ensure_ascii=False)}\n\n"

        raw_full = "".join(raw_chunks)
        clean_text, extracted_meal, extracted_swap = _extract_structured_tags(raw_full)
        suggested_meal = _parse_suggested_meal(extracted_meal)
        plan_swap = _parse_plan_swap(extracted_swap)

        if not clean_text and suggested_meal is not None:
            clean_text = (
                f"{suggested_meal.name} ({int(round(suggested_meal.portionGrams))} g, "
                f"{int(round(suggested_meal.calories))} kcal) öneriyorum."
            )
            if not emitted_any:
                yield f"data: {json.dumps({'delta': clean_text, 'session_id': session_id, 'model': model_name}, ensure_ascii=False)}\n\n"
        elif not clean_text and plan_swap is not None:
            clean_text = f"Planındaki öğün için önerilen değişiklik: {', '.join(plan_swap.instructions)}"
            if not emitted_any:
                yield f"data: {json.dumps({'delta': clean_text, 'session_id': session_id, 'model': model_name}, ensure_ascii=False)}\n\n"

        if not clean_text:
            clean_text = _offline_fallback_reply(payload.message, payload.user_context, profile)
            model_name = "offline-fallback"
            ai_available = False
            yield f"data: {json.dumps({'delta': clean_text, 'session_id': session_id, 'model': model_name}, ensure_ascii=False)}\n\n"

        safety_flag = verdict.flagged or check_response_safety(clean_text)

        saved = await store.save_turn(
            NewChatTurn(
                session_id=session_id,
                user_id=user_id,
                user_message=payload.message,
                assistant_response=clean_text,
                safety_flag_triggered=safety_flag,
                triggered_keywords=verdict.matched_keywords,
                user_context_snapshot=diet_dict,
                model_name=model_name,
                latency_ms=round((time.perf_counter() - started) * 1000, 1),
            )
        )
        done_payload: Dict[str, Any] = {
            "done": True,
            "id": saved.id,
            "session_id": session_id,
            "timestamp": saved.created_at.isoformat(),
            "safety_flag_triggered": safety_flag,
            "isMedicalWarning": safety_flag,
            "model": model_name,
            "ai_available": ai_available,
        }
        if suggested_meal is not None:
            done_payload["suggestedMeal"] = suggested_meal.model_dump(exclude_none=True)
        if plan_swap is not None:
            done_payload["planSwap"] = plan_swap.model_dump(exclude_none=True)
        yield f"data: {json.dumps(done_payload, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        sse_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/history", response_model=ChatHistoryResponse)
async def get_chat_history(
    session_id: Optional[str] = Query(default=None, pattern=SESSION_ID_PATTERN),
    limit: int = Query(default=20, ge=1, le=100, description="Number of turns (user+assistant pairs) to return"),
    user: Optional[UserSnapshot] = Depends(get_optional_user_snapshot),
    store: ChatHistoryStore = Depends(get_chat_store),
):
    """
    Returns recent messages of a conversation (oldest -> newest).
    Guests must pass `session_id`; logged-in users default to their latest session.
    """
    user_id = user.user_id if user is not None else None
    resolved_session = session_id or (await store.get_latest_session_id(user_id) if user_id is not None else None)
    if not resolved_session:
        return ChatHistoryResponse(session_id=None, messages=[])

    turns = await store.get_recent_turns(session_id=resolved_session, user_id=user_id, limit=limit)
    messages: List[ChatHistoryMessage] = []
    for turn in turns:
        ts = turn.created_at.isoformat()
        messages.append(
            ChatHistoryMessage(id=f"{turn.id}-user", sender="user", content=turn.user_message, timestamp=ts)
        )
        messages.append(
            ChatHistoryMessage(
                id=turn.id,
                sender="assistant",
                content=turn.assistant_response,
                timestamp=ts,
                safety_flag_triggered=turn.safety_flag_triggered,
                isMedicalWarning=turn.safety_flag_triggered,
            )
        )
    return ChatHistoryResponse(session_id=resolved_session, messages=messages)


@router.delete("/history", response_model=ChatDeleteResponse)
async def clear_chat_history(
    session_id: Optional[str] = Query(default=None, pattern=SESSION_ID_PATTERN),
    user: Optional[UserSnapshot] = Depends(get_optional_user_snapshot),
    store: ChatHistoryStore = Depends(get_chat_store),
):
    """
    Deletes chat history in MongoDB (powers the mobile app's 'Sohbeti Sıfırla' button).
    - Logged-in user: deletes the given `session_id`, or ALL of their sessions if omitted.
    - Guest: `session_id` is required.
    """
    if user is None and session_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pass `session_id` (or log in) to clear chat history",
        )
    user_id = user.user_id if user is not None else None
    deleted = await store.delete_turns(user_id=user_id, session_id=session_id)
    return ChatDeleteResponse(deleted_turns=deleted)


@router.post("/polish-menu", response_model=MenuPolishResponse)
async def polish_menu(
    payload: MenuPolishRequest,
    request: Request,
    user: Optional[UserSnapshot] = Depends(get_optional_user_snapshot),
):
    """
    Ported from DietAssist Pro (diet_app): converts a 6-slot food exchange matrix
    into natural Turkish home-cookable meal items without altering portion counts.
    Supports full-day polishing or single-slot regeneration (`slot_id`).
    """
    request_id = get_request_id(request)
    profile = user.profile if user is not None else None
    risks = payload.clinical_risks or profile
    ai_payload = build_menu_polish_payload(
        request_id=request_id,
        meal_matrix=payload.meal_matrix,
        target_kcal=payload.target_kcal or (profile.get("target_calories") if profile else None),
        gender=payload.gender or (profile.get("gender") if profile else None),
        age=payload.age or (profile.get("age") if profile else None),
        clinical_risks=risks,
        slot_id=payload.slot_id,
        custom_style_note=payload.custom_style_note,
    )

    try:
        completion = await ai_client.request_chat_completion(ai_payload)
        parsed = parse_polished_menu_response(
            completion.text,
            meal_matrix=payload.meal_matrix,
            slot_id=payload.slot_id,
        )
        if parsed is not None:
            return MenuPolishResponse(
                meals=parsed["meals"],
                suggested_notes=parsed["suggested_notes"],
                model=completion.model,
                ai_available=True,
            )
        logger.warning("Menu polish response was not valid JSON [%s]; using deterministic fallback.", request_id)
    except ai_client.AIServiceError as exc:
        logger.warning("AI menu polish failed [%s]: %s", request_id, exc)
        if not settings.AI_MOCK_FALLBACK:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=ai_client.format_ai_service_error_tr(exc),
            )

    fallback = build_deterministic_menu_fallback(payload.meal_matrix, clinical_risks=risks)
    meals = {payload.slot_id: fallback["meals"].get(payload.slot_id, [])} if payload.slot_id else fallback["meals"]
    return MenuPolishResponse(
        meals=meals,
        suggested_notes=fallback["suggested_notes"],
        model="deterministic-exchange-mapper",
        ai_available=False,
    )


@router.post("/extract-profile", response_model=ExtractProfileResponse)
async def extract_profile_from_text(
    payload: ExtractProfileRequest,
    request: Request,
):
    """
    Ported from DietAssist Pro (diet_app): extracts structured anthropometric & clinical risk
    fields from free-form Turkish text (e.g. 'Kadın, 28 yaş, 65 kg, 168 cm, B12 eksikliği var').
    """
    request_id = get_request_id(request)
    deterministic = extract_profile_deterministic(payload.text)
    ai_payload = build_extract_profile_payload(request_id=request_id, text=payload.text)

    try:
        completion = await ai_client.request_chat_completion(ai_payload)
        obj = extract_json_object(completion.text)
        if obj:
            merged = dict(deterministic)
            for key in (
                "full_name", "gender", "age", "weight_kg", "height_cm", "activity_factor", "goal",
                "has_diabetes", "has_cholesterol", "has_hypertension",
                "has_b12_deficiency", "has_iron_deficiency", "has_magnesium_deficiency",
            ):
                val = obj.get(key)
                if val is not None and val != "":
                    if key == "height_cm" and isinstance(val, (int, float)) and 0 < val < 3.0:
                        val = round(val * 100.0, 1)
                    if key == "gender" and str(val).lower() not in ("male", "female"):
                        continue
                    if key == "goal" and str(val).lower() not in ("weight_loss", "muscle_gain", "maintenance"):
                        continue
                    merged[key] = val
            return ExtractProfileResponse(**merged, model=completion.model, ai_available=True)
    except (ai_client.AIServiceError, Exception) as exc:
        logger.warning("AI profile extract failed [%s]: %s", request_id, exc)

    return ExtractProfileResponse(**deterministic, model="regex-fallback", ai_available=False)
