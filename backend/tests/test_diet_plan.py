"""
Tests for Daily 6-Slot Clinical Diet Plan API, persistence, single-slot regeneration,
and chat system prompt activePlan integration.

Uses an in-memory SQLite database, InMemoryChatHistoryStore, and monkeypatched ai_client.
"""

import json
from typing import Any, Dict, List

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models.diet_plan  # noqa: F401
import app.models.nutrition  # noqa: F401
import app.models.user  # noqa: F401
from app.main import app
from app.models.database import Base, get_db
from app.models.diet_plan import DietPlanRecord
from app.services import ai_client
from app.services.ai_client import AIServiceError, ChatCompletion
from app.services.chat_history import InMemoryChatHistoryStore, get_chat_store
from app.services.guardrails import GuardrailVerdict
from app.services.prompt_builder import (
    EXCHANGE_REFERENCE_TABLE,
    build_extract_profile_payload,
    build_menu_polish_payload,
    build_system_prompt,
    extract_plan_swap_from_text,
    strip_think_tags,
)

EXPECTED_SLOT_CONTRACT = [
    ("breakfast", "Sabah Kahvaltısı", "08:00"),
    ("snack1", "Ara Öğün 1", "10:30"),
    ("lunch", "Öğle Yemeği", "13:00"),
    ("snack2", "Ara Öğün 2", "16:00"),
    ("dinner", "Akşam Yemeği", "19:00"),
    ("snack3", "Gece Ara Öğünü", "21:30"),
]


@pytest.fixture()
def test_env(monkeypatch: pytest.MonkeyPatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    monkeypatch.setattr("app.main.init_postgres_db", lambda: None)
    chat_store = InMemoryChatHistoryStore()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_chat_store] = lambda: chat_store

    with TestClient(app) as client:
        yield client, TestingSessionLocal

    app.dependency_overrides.clear()


def _register_and_onboard(client: TestClient, username: str, email: str) -> Dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"username": username, "email": email, "password": "strongpassword123"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    prof = client.put(
        "/api/v1/users/me/profile",
        json={
            "full_name": "Test Kullanıcı",
            "weight_kg": 72.0,
            "height_cm": 175.0,
            "age": 26,
            "gender": "male",
            "does_sports": True,
            "sports_days_per_week": 3,
            "goal": "weight_loss",
            "calculation_basis": "current",
            "has_diabetes": False,
            "has_cholesterol": True,
            "has_hypertension": False,
        },
        headers=headers,
    )
    assert prof.status_code == 200
    return headers


def test_unauthenticated_generate_mocked_ai_and_deterministic_fallback(
    test_env, monkeypatch: pytest.MonkeyPatch
):
    client, _ = test_env
    ai_calls: List[Dict[str, Any]] = []

    async def fake_ai_plan(payload: Dict[str, Any]) -> ChatCompletion:
        ai_calls.append(payload)
        return ChatCompletion(
            text=json.dumps(
                {
                    "title": "Dengeli 1800 kcal Akdeniz Planı",
                    "summary": "Evde kolay hazırlanan dengeli 6 öğünlük plan.",
                    "tips": [
                        "Günde en az 2.5 litre su için.",
                        "Salatalara 1 tatlı kaşığı zeytinyağı ve limon ekleyin.",
                        "Akşam yemeğinden sonra 20 dakika yürüyüş yapın.",
                    ],
                    "slots": {
                        "breakfast": [
                            "2 haşlanmış yumurta veya yağsız omlet",
                            "2 ince dilim tam buğday ekmeği (50 g)",
                            "1 su bardağı yarım yağlı süt",
                        ],
                        "snack1": ["1 orta boy elma", "1 tam ceviz"],
                        "lunch": [
                            "2 köfte kadar (60 g) ızgara tavuk göğsü",
                            "6 yemek kaşığı zeytinyağlı sebze yemeği",
                            "2 ince dilim ekşi mayalı ekmek",
                        ],
                        "snack2": ["1 porsiyon armut", "6 adet çiğ badem"],
                        "dinner": [
                            "2 köfte kadar (60 g) fırın somon",
                            "1 kase bol yeşillikli salata",
                            "3 yemek kaşığı bulgur pilavı",
                        ],
                        "snack3": ["1 su bardağı sade kefir", "1 porsiyon portakal"],
                    },
                },
                ensure_ascii=False,
            ),
            model="qwen2.5-7b-local",
        )

    monkeypatch.setattr(ai_client, "request_chat_completion", fake_ai_plan)

    res = client.post(
        "/api/v1/diet-plan/generate",
        json={
            "target_kcal": 1820,
            "style_note": "Balık severim, laktozsuz tercih ederim",
            "gender": "female",
            "age": 29,
            "clinical_risks": {"iron": True},
        },
    )
    assert res.status_code == 200
    plan = res.json()

    # Single AI call for all 6 slots
    assert len(ai_calls) == 1
    assert plan["ai_available"] is True
    assert plan["model"] == "qwen2.5-7b-local"
    assert plan["title"] == "Dengeli 1800 kcal Akdeniz Planı"
    assert plan["preset_kcal"] == 1800
    assert plan["target_kcal"] == 1820.0
    assert plan["style_note"] == "Balık severim, laktozsuz tercih ederim"
    assert len(plan["tips"]) == 3
    assert len(plan["slots"]) == 6

    for slot, (exp_id, exp_label, exp_time) in zip(plan["slots"], EXPECTED_SLOT_CONTRACT):
        assert slot["slot_id"] == exp_id
        assert slot["label"] == exp_label
        assert slot["time"] == exp_time
        assert len(slot["exchanges"]) > 0
        assert len(slot["instructions"]) > 0

    slot_kcal_sum = sum(s["target_kcal"] for s in plan["slots"])
    assert abs(slot_kcal_sum - plan["preset_kcal"]) / plan["preset_kcal"] <= 0.05

    # Deterministic fallback when AI fails
    async def fail_ai(payload: Dict[str, Any]) -> ChatCompletion:
        raise AIServiceError("connection refused")

    monkeypatch.setattr(ai_client, "request_chat_completion", fail_ai)

    for target in (1200, 1400, 1500, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000):
        fb_res = client.post("/api/v1/diet-plan/generate", json={"target_kcal": target})
        assert fb_res.status_code == 200
        fb_plan = fb_res.json()
        assert fb_plan["ai_available"] is False
        assert fb_plan["model"] == "deterministic-exchange-mapper"
        assert fb_plan["preset_kcal"] == target
        assert fb_plan["intensity"] == "moderate"
        assert fb_plan["protein_level"] == "standard"
        assert len(fb_plan["slots"]) == 6
        assert len(fb_plan["tips"]) == 3
        total_kcal = sum(s["target_kcal"] for s in fb_plan["slots"])
        assert abs(total_kcal - fb_plan["preset_kcal"]) / fb_plan["preset_kcal"] <= 0.05

    # Invalid JSON from AI also triggers deterministic fallback cleanly
    async def bad_json_ai(payload: Dict[str, Any]) -> ChatCompletion:
        return ChatCompletion(text="bu bir json degildir", model="broken-local")

    monkeypatch.setattr(ai_client, "request_chat_completion", bad_json_ai)
    bad_res = client.post("/api/v1/diet-plan/generate", json={})
    assert bad_res.status_code == 200
    bad_plan = bad_res.json()
    assert bad_plan["ai_available"] is False
    assert bad_plan["preset_kcal"] == 2000
    assert len(bad_plan["slots"]) == 6


def test_authenticated_generate_persists_active_and_deactivates_previous(
    test_env, monkeypatch: pytest.MonkeyPatch
):
    client, TestingSessionLocal = test_env

    # Unauthenticated GET /active -> 401
    assert client.get("/api/v1/diet-plan/active").status_code == 401

    headers = _register_and_onboard(client, "plan_user", "plan@example.com")

    # Authenticated user with no plan yet -> 404
    assert client.get("/api/v1/diet-plan/active", headers=headers).status_code == 404

    async def fail_ai(payload: Dict[str, Any]) -> ChatCompletion:
        raise AIServiceError("offline")

    monkeypatch.setattr(ai_client, "request_chat_completion", fail_ai)

    # First generate (no target_kcal -> uses profile.target_calories)
    r1 = client.post("/api/v1/diet-plan/generate", json={"style_note": "İlk plan"}, headers=headers)
    assert r1.status_code == 200
    plan1 = r1.json()
    assert plan1["style_note"] == "İlk plan"

    active1 = client.get("/api/v1/diet-plan/active", headers=headers)
    assert active1.status_code == 200
    assert active1.json()["id"] == plan1["id"]

    # Second generate -> replaces active and deactivates first
    r2 = client.post(
        "/api/v1/diet-plan/generate",
        json={"target_kcal": 1600, "style_note": "İkinci plan"},
        headers=headers,
    )
    assert r2.status_code == 200
    plan2 = r2.json()
    assert plan2["id"] != plan1["id"]
    assert plan2["preset_kcal"] == 1600

    active2 = client.get("/api/v1/diet-plan/active", headers=headers)
    assert active2.status_code == 200
    assert active2.json()["id"] == plan2["id"]
    assert active2.json()["style_note"] == "İkinci plan"

    # Verify DB state directly: plan1 is_active=False, plan2 is_active=True
    with TestingSessionLocal() as db:
        rec1 = db.get(DietPlanRecord, plan1["id"])
        rec2 = db.get(DietPlanRecord, plan2["id"])
        assert rec1 is not None and rec1.is_active is False
        assert rec2 is not None and rec2.is_active is True


def test_regenerate_slot_preserves_exchanges_and_updates_db_when_active(
    test_env, monkeypatch: pytest.MonkeyPatch
):
    client, _ = test_env
    headers = _register_and_onboard(client, "regen_user", "regen@example.com")

    async def fail_ai(payload: Dict[str, Any]) -> ChatCompletion:
        raise AIServiceError("offline")

    monkeypatch.setattr(ai_client, "request_chat_completion", fail_ai)

    plan = client.post(
        "/api/v1/diet-plan/generate",
        json={"target_kcal": 2000},
        headers=headers,
    ).json()
    orig_dinner = next(s for s in plan["slots"] if s["slot_id"] == "dinner")

    # 1. Regenerate dinner with mocked AI
    async def fake_slot_ai(payload: Dict[str, Any]) -> ChatCompletion:
        return ChatCompletion(
            text=json.dumps(
                {
                    "items": [
                        "2 köfte kadar (60 g) fırın levrek",
                        "6 yemek kaşığı zeytinyağlı kabak yemeği",
                        "3 yemek kaşığı esmer bulgur pilavı",
                    ]
                },
                ensure_ascii=False,
            ),
            model="qwen2.5-7b-local",
        )

    monkeypatch.setattr(ai_client, "request_chat_completion", fake_slot_ai)

    regen_res = client.post(
        "/api/v1/diet-plan/regenerate-slot",
        json={"plan": plan, "slot_id": "dinner", "style_note": "Balıklı olsun"},
        headers=headers,
    )
    assert regen_res.status_code == 200
    new_dinner = regen_res.json()

    assert new_dinner["slot_id"] == "dinner"
    assert new_dinner["exchanges"] == orig_dinner["exchanges"]
    assert new_dinner["target_kcal"] == orig_dinner["target_kcal"]
    assert new_dinner["protein_g"] == orig_dinner["protein_g"]
    assert new_dinner["carbs_g"] == orig_dinner["carbs_g"]
    assert new_dinner["fat_g"] == orig_dinner["fat_g"]
    assert new_dinner["instructions"] == [
        "2 köfte kadar (60 g) fırın levrek",
        "6 yemek kaşığı zeytinyağlı kabak yemeği",
        "3 yemek kaşığı esmer bulgur pilavı",
    ]

    # DB active plan must reflect the updated dinner slot
    active_after = client.get("/api/v1/diet-plan/active", headers=headers).json()
    saved_dinner = next(s for s in active_after["slots"] if s["slot_id"] == "dinner")
    assert saved_dinner["instructions"] == new_dinner["instructions"]
    assert saved_dinner["exchanges"] == orig_dinner["exchanges"]

    # 2. Unauthenticated fallback regenerate also preserves exchanges & produces fresh instructions
    monkeypatch.setattr(ai_client, "request_chat_completion", fail_ai)
    orig_lunch = next(s for s in plan["slots"] if s["slot_id"] == "lunch")
    fb_regen = client.post(
        "/api/v1/diet-plan/regenerate-slot",
        json={"plan": plan, "slot_id": "lunch"},
    )
    assert fb_regen.status_code == 200
    new_lunch = fb_regen.json()
    assert new_lunch["exchanges"] == orig_lunch["exchanges"]
    assert len(new_lunch["instructions"]) == len(orig_lunch["exchanges"])
    assert new_lunch["instructions"] != orig_lunch["instructions"]


def test_chat_prompt_builder_and_endpoint_include_active_plan(
    test_env, monkeypatch: pytest.MonkeyPatch
):
    client, _ = test_env
    active_plan_ctx = {
        "title": "1800 kcal Dengeli Plan",
        "targetKcal": 1800,
        "slots": [
            {
                "slotId": "breakfast",
                "label": "Sabah Kahvaltısı",
                "time": "08:00",
                "instructions": ["2 haşlanmış yumurta", "2 dilim tam buğday ekmeği"],
                "targetKcal": 420,
                "done": True,
            },
            {
                "slotId": "dinner",
                "label": "Akşam Yemeği",
                "time": "19:00",
                "instructions": ["2 köfte kadar fırın balık", "1 kase salata"],
                "targetKcal": 480,
                "done": False,
            },
        ],
    }

    # 1. Direct unit check on build_system_prompt
    prompt = build_system_prompt(
        profile=None,
        diet_today={"targetCalories": 1800, "activePlan": active_plan_ctx},
        verdict=GuardrailVerdict(blocked=False, sensitive=False, matched_keywords=[]),
    )
    assert "AKTİF DİYET PLANI" in prompt
    assert "[✓] 08:00 Sabah Kahvaltısı" in prompt
    assert "2 haşlanmış yumurta" in prompt
    assert "[✗] 19:00 Akşam Yemeği" in prompt
    assert "2 köfte kadar fırın balık" in prompt
    assert "eşdeğer" in prompt.lower()
    assert "çelişme" in prompt.lower()

    # 2. End-to-end POST /api/v1/chat/message passes activePlan into AI system_prompt
    captured: List[Dict[str, Any]] = []

    async def fake_chat(payload: Dict[str, Any]) -> ChatCompletion:
        captured.append(payload)
        return ChatCompletion(text="Akşam yemeğinde fırın balık yerine ızgara tavuk seçebilirsiniz.", model="local-llm")

    monkeypatch.setattr(ai_client, "request_chat_completion", fake_chat)

    res = client.post(
        "/api/v1/chat/message",
        json={
            "message": "Akşam yemeğimi değiştirebilir miyim?",
            "user_context": {
                "targetCalories": 1800,
                "consumedCalories": 420,
                "remainingCalories": 1380,
                "activePlan": active_plan_ctx,
            },
        },
    )
    assert res.status_code == 200
    assert len(captured) == 1
    assert "AKTİF DİYET PLANI" in captured[0]["system_prompt"]
    assert "[✓] 08:00 Sabah Kahvaltısı" in captured[0]["system_prompt"]
    assert "[✗] 19:00 Akşam Yemeği" in captured[0]["system_prompt"]
    assert "[PLAN_SWAP]" in captured[0]["system_prompt"]
    assert EXCHANGE_REFERENCE_TABLE in captured[0]["system_prompt"]

    # Generic message without swap/plan/portion keywords omits the bulky exchange table
    short_prompt = build_system_prompt(
        profile=None,
        diet_today={"targetCalories": 1800},
        verdict=GuardrailVerdict(blocked=False, sensitive=False, matched_keywords=[]),
        user_message="Merhaba, günde ne kadar su içmeliyim?",
    )
    assert EXCHANGE_REFERENCE_TABLE not in short_prompt


def test_patch_diet_plan_slot_endpoint(test_env, monkeypatch: pytest.MonkeyPatch):
    client, _ = test_env

    # 1. Unauthenticated -> 401
    unauth = client.patch(
        "/api/v1/diet-plan/slot",
        json={"slot_id": "dinner", "instructions": ["150g fırında somon"]},
    )
    assert unauth.status_code == 401

    headers = _register_and_onboard(client, "patch_user", "patch@example.com")

    # 2. No active plan -> 404
    missing = client.patch(
        "/api/v1/diet-plan/slot",
        json={"slot_id": "dinner", "instructions": ["150g fırında somon"]},
        headers=headers,
    )
    assert missing.status_code == 404

    async def fail_ai(payload: Dict[str, Any]) -> ChatCompletion:
        raise AIServiceError("offline")

    monkeypatch.setattr(ai_client, "request_chat_completion", fail_ai)
    plan = client.post("/api/v1/diet-plan/generate", json={"target_kcal": 1800}, headers=headers).json()
    orig_dinner = next(s for s in plan["slots"] if s["slot_id"] == "dinner")

    # 3. Empty instructions or invalid slot_id -> 422
    assert (
        client.patch(
            "/api/v1/diet-plan/slot",
            json={"slot_id": "dinner", "instructions": ["   "]},
            headers=headers,
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/v1/diet-plan/slot",
            json={"slot_id": "midnight", "instructions": ["Elma"]},
            headers=headers,
        ).status_code
        == 422
    )

    # 4. Valid PATCH updates instructions while preserving exchanges & macros
    new_inst = [
        "150g fırında somon",
        "Bol roka salatası (1 tatlı kaşığı zeytinyağı)",
    ]
    res = client.patch(
        "/api/v1/diet-plan/slot",
        json={"plan_id": plan["id"], "slot_id": "dinner", "instructions": new_inst},
        headers=headers,
    )
    assert res.status_code == 200
    patched = res.json()
    assert patched["slot_id"] == "dinner"
    assert patched["instructions"] == new_inst
    assert patched["exchanges"] == orig_dinner["exchanges"]
    assert patched["target_kcal"] == orig_dinner["target_kcal"]
    assert patched["protein_g"] == orig_dinner["protein_g"]
    assert patched["carbs_g"] == orig_dinner["carbs_g"]
    assert patched["fat_g"] == orig_dinner["fat_g"]

    # Persisted in active plan DB record
    active = client.get("/api/v1/diet-plan/active", headers=headers).json()
    saved_dinner = next(s for s in active["slots"] if s["slot_id"] == "dinner")
    assert saved_dinner["instructions"] == new_inst
    assert saved_dinner["exchanges"] == orig_dinner["exchanges"]


def test_extract_plan_swap_and_think_tags_unit():
    assert strip_think_tags("<thought>gizli</thought>Merhaba<|thought|>devam") == "Merhaba"

    raw = (
        "Akşam için somon harika bir eşdeğer değişimdir.\n"
        '[PLAN_SWAP]{"slotId":"dinner","instructions":["150g fırında somon","Bol roka salatası"],'
        '"reason":"Eşdeğer protein ve yağ değişimi"}[/PLAN_SWAP]'
    )
    clean, parsed = extract_plan_swap_from_text(raw)
    assert clean == "Akşam için somon harika bir eşdeğer değişimdir."
    assert parsed == {
        "slotId": "dinner",
        "instructions": ["150g fırında somon", "Bol roka salatası"],
        "reason": "Eşdeğer protein ve yağ değişimi",
    }

    unclosed = 'Öneri:[PLAN_SWAP]{"slotId":"snack1","instructions":["1 elma","2 ceviz"]}'
    clean_u, parsed_u = extract_plan_swap_from_text(unclosed)
    assert clean_u == "Öneri:"
    assert parsed_u is not None and parsed_u["slotId"] == "snack1"

    plain_clean, plain_parsed = extract_plan_swap_from_text("Sadece normal yanıt.")
    assert plain_clean == "Sadece normal yanıt."
    assert plain_parsed is None

    # Verify json_mode=True on structured JSON helper payloads
    polish_payload = build_menu_polish_payload(request_id="req-1", meal_matrix={"breakfast": {"bread": 2}})
    assert polish_payload["options"]["json_mode"] is True
    extract_payload = build_extract_profile_payload(request_id="req-2", text="Erkek 25 yaş 75 kg")
    assert extract_payload["options"]["json_mode"] is True


def test_chat_message_and_stream_plan_swap_and_safety(test_env, monkeypatch: pytest.MonkeyPatch):
    client, _ = test_env

    # 1. Non-streaming POST /chat/message extracts planSwap & strips tag
    async def fake_chat(payload: Dict[str, Any]) -> ChatCompletion:
        return ChatCompletion(
            text=(
                "Akşam yemeğini fırında somonla değiştirebilirsin.\n"
                '[PLAN_SWAP]{"slotId":"dinner","instructions":["150g fırında somon","Bol roka salatası (1 tatlı kaşığı zeytinyağı)"],'
                '"reason":"Eşdeğer protein ve yağ değişimi"}[/PLAN_SWAP]'
            ),
            model="gemma-4-4b-it",
        )

    monkeypatch.setattr(ai_client, "request_chat_completion", fake_chat)

    res = client.post("/api/v1/chat/message", json={"message": "Akşam yemeğini balıkla değiştir"})
    assert res.status_code == 200
    body = res.json()
    assert "[PLAN_SWAP]" not in body["content"]
    assert "fırında somon" in body["content"]
    assert body["planSwap"] == {
        "slotId": "dinner",
        "instructions": ["150g fırında somon", "Bol roka salatası (1 tatlı kaşığı zeytinyağı)"],
        "reason": "Eşdeğer protein ve yağ değişimi",
    }

    # 2. Streaming POST /chat/stream suppresses split [PLAN_SWAP] & emits planSwap on done
    async def fake_stream(payload: Dict[str, Any]):
        yield "Akşam için somon öneririm.\n[PLA", "gemma-4-4b-it"
        yield 'N_SWAP]{"slotId":"dinner","instructions":["150g fırında somon","Roka salatası"],', "gemma-4-4b-it"
        yield '"reason":"Eşdeğer değişim"}[/PLAN_SWAP]', "gemma-4-4b-it"

    monkeypatch.setattr(ai_client, "stream_chat_completion", fake_stream)
    stream_res = client.post("/api/v1/chat/stream", json={"message": "Akşamı somonla değiştir"})
    assert stream_res.status_code == 200

    events = [
        json.loads(line[5:].strip())
        for line in stream_res.text.splitlines()
        if line.startswith("data:")
    ]
    deltas = "".join(ev["delta"] for ev in events if "delta" in ev)
    assert deltas.strip() == "Akşam için somon öneririm."
    assert "PLAN_SWAP" not in deltas
    done_events = [ev for ev in events if ev.get("done") is True]
    assert len(done_events) == 1
    assert done_events[0]["planSwap"] == {
        "slotId": "dinner",
        "instructions": ["150g fırında somon", "Roka salatası"],
        "reason": "Eşdeğer değişim",
    }

    # 3. Mid-stream error emits error event and returns immediately WITHOUT emitting done
    async def failing_mid_stream(payload: Dict[str, Any]):
        yield "Başlangıç metni ", "gemma-4-4b-it"
        raise AIServiceError("AI stream interrupted")

    monkeypatch.setattr(ai_client, "stream_chat_completion", failing_mid_stream)
    err_res = client.post("/api/v1/chat/stream", json={"message": "Test akışı"})
    err_events = [
        json.loads(line[5:].strip())
        for line in err_res.text.splitlines()
        if line.startswith("data:")
    ]
    assert any(ev.get("error") for ev in err_events)
    assert not any(ev.get("done") for ev in err_events)

    # 4. Post-stream calorie/medication safety check flags unsafe response
    async def unsafe_stream(payload: Dict[str, Any]):
        yield "Günde 800 kcal diyet uygulayın.", "gemma-4-4b-it"

    monkeypatch.setattr(ai_client, "stream_chat_completion", unsafe_stream)
    unsafe_res = client.post("/api/v1/chat/stream", json={"message": "Hızlı kilo vermek istiyorum"})
    unsafe_events = [
        json.loads(line[5:].strip())
        for line in unsafe_res.text.splitlines()
        if line.startswith("data:")
    ]
    unsafe_done = [ev for ev in unsafe_events if ev.get("done") is True]
    assert len(unsafe_done) == 1
    assert unsafe_done[0]["safety_flag_triggered"] is True
    assert unsafe_done[0]["isMedicalWarning"] is True


def test_rich_health_endpoint_and_actionable_503(test_env, monkeypatch: pytest.MonkeyPatch):
    from app.api.v1.endpoints import health as health_endpoint
    from app.core.config import settings

    client, _ = test_env

    async def fake_health_details():
        return {
            "ai_service_reachable": True,
            "llm_server_reachable": True,
            "has_loaded_model": True,
            "loaded_models": ["gemma-4-4b-it"],
            "active_chat_model": "gemma-4-4b-it",
            "active_vision_model": "gemma-4-4b-it",
            "base_api_url": "http://127.0.0.1:1234/v1",
            "ai_latency_ms": 14.2,
        }

    monkeypatch.setattr(health_endpoint, "get_ai_service_health_details", fake_health_details)
    monkeypatch.setattr(settings, "AI_MOCK_FALLBACK", False)

    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "online"
    assert body["ai_service_reachable"] is True
    assert body["llm_server_reachable"] is True
    assert body["has_loaded_model"] is True
    assert body["loaded_models"] == ["gemma-4-4b-it"]
    assert body["active_chat_model"] == "gemma-4-4b-it"
    assert body["active_vision_model"] == "gemma-4-4b-it"
    assert body["base_api_url"] == "http://127.0.0.1:1234/v1"
    assert body["ai_latency_ms"] == 14.2
    assert body["ai_mock_fallback"] is False

    # Actionable Turkish 503 when NO_MODEL_LOADED propagates
    async def no_model_chat(payload: Dict[str, Any]) -> ChatCompletion:
        raise AIServiceError("AI service returned HTTP 503: NO_MODEL_LOADED: LM Studio/Ollama sunucusunda yüklü model yok.")

    monkeypatch.setattr(ai_client, "request_chat_completion", no_model_chat)
    err = client.post("/api/v1/chat/message", json={"message": "Merhaba"})
    assert err.status_code == 503
    assert "yüklü" in err.json()["detail"].lower()


def test_auto_target_kcal_intensity_goal_floors_and_cap(
    test_env, monkeypatch: pytest.MonkeyPatch
):
    from app.services.diet_plan import compute_auto_target_kcal

    # 1. Direct unit checks: moderate, light, aggressive across all goals
    assert compute_auto_target_kcal(None, "maintain", "moderate", None) == 2000.0
    assert compute_auto_target_kcal(0, "maintain", "moderate", "female") == 2000.0
    assert compute_auto_target_kcal(2000, "lose_weight", "moderate", "female") == 2000.0
    assert compute_auto_target_kcal(2000, "lose_weight", "light", "female") == 2150.0
    assert compute_auto_target_kcal(2000, "lose_weight", "aggressive", "female") == 1750.0
    assert compute_auto_target_kcal(2000, "gain_muscle", "light", "male") == 1900.0
    assert compute_auto_target_kcal(2000, "gain_muscle", "aggressive", "male") == 2250.0
    assert compute_auto_target_kcal(2000, "maintain", "light", "female") == 2000.0
    assert compute_auto_target_kcal(2000, "maintain", "aggressive", "female") == 1850.0

    # Profile goal aliases map cleanly too
    assert compute_auto_target_kcal(2000, "weight_loss", "aggressive", "female") == 1750.0
    assert compute_auto_target_kcal(2000, "muscle_gain", "aggressive", "male") == 2250.0
    assert compute_auto_target_kcal(2000, "maintenance", "aggressive", "female") == 1850.0

    # Clinical floors (1500 male, 1200 female) and 3000 kcal cap
    assert compute_auto_target_kcal(1600, "lose_weight", "aggressive", "male") == 1500.0
    assert compute_auto_target_kcal(1300, "lose_weight", "aggressive", "female") == 1200.0
    assert compute_auto_target_kcal(2900, "gain_muscle", "aggressive", "male") == 3000.0
    assert compute_auto_target_kcal(3400, "maintain", "moderate", "male") == 3000.0

    # 2. End-to-end API checks: 2900 + aggressive gain_muscle caps at 3000
    client, _ = test_env

    async def fail_ai(payload: Dict[str, Any]) -> ChatCompletion:
        raise AIServiceError("offline")

    monkeypatch.setattr(ai_client, "request_chat_completion", fail_ai)

    cap_res = client.post(
        "/api/v1/diet-plan/generate",
        json={
            "target_kcal": 2900,
            "goal": "gain_muscle",
            "intensity": "aggressive",
            "protein_level": "high",
            "gender": "male",
        },
    )
    assert cap_res.status_code == 200
    cap_plan = cap_res.json()
    assert cap_plan["target_kcal"] == 3000.0
    assert cap_plan["preset_kcal"] == 3000
    assert cap_plan["intensity"] == "aggressive"
    assert cap_plan["protein_level"] == "high"
    assert "Yoğun" in cap_plan["title"]
    assert "Yüksek Protein" in cap_plan["title"]

    # Male floor via API: 1550 + aggressive lose_weight -> 1500 kcal
    floor_res = client.post(
        "/api/v1/diet-plan/generate",
        json={
            "target_kcal": 1550,
            "goal": "lose_weight",
            "intensity": "aggressive",
            "gender": "male",
        },
    )
    assert floor_res.status_code == 200
    assert floor_res.json()["target_kcal"] == 1500.0
    assert floor_res.json()["preset_kcal"] == 1500


def test_protein_level_monotonicity_calibration_prompt_and_persistence(
    test_env, monkeypatch: pytest.MonkeyPatch
):
    from app.services.diet_plan import (
        _calibrate_exchange_counts,
        apply_protein_level_to_exchanges,
    )
    from app.services.exchanges import CALORIE_PRESETS, calculate_exchanges_detailed

    # 1. All 11 presets (1200-3000) x 3 protein levels stay within ±5% and strictly increase protein
    assert len(CALORIE_PRESETS) == 11
    for preset in CALORIE_PRESETS:
        pk = int(preset["kcal"])
        base = _calibrate_exchange_counts(preset["exchange_counts"], pk)
        totals_by_level = {}
        for level in ("standard", "high", "extra_high"):
            adjusted = apply_protein_level_to_exchanges(base, level, pk)
            detail = calculate_exchanges_detailed(adjusted)
            assert abs(detail["kcal"] - pk) / pk <= 0.05, (
                f"Preset {pk} {level} drifted: {detail['kcal']}"
            )
            totals_by_level[level] = detail["protein"]
        assert (
            totals_by_level["standard"]
            < totals_by_level["high"]
            < totals_by_level["extra_high"]
        ), f"Protein not monotonic at {pk}: {totals_by_level}"

    # 2. API check at 2000 and 2800 kcal: strict protein monotonicity + ±5% kcal + prompt/DB
    client, _ = test_env
    captured_payloads: List[Dict[str, Any]] = []

    async def fail_and_capture(payload: Dict[str, Any]) -> ChatCompletion:
        captured_payloads.append(payload)
        raise AIServiceError("offline")

    monkeypatch.setattr(ai_client, "request_chat_completion", fail_and_capture)

    for target in (2000, 2800):
        protein_totals = {}
        for level in ("standard", "high", "extra_high"):
            res = client.post(
                "/api/v1/diet-plan/generate",
                json={"target_kcal": target, "protein_level": level},
            )
            assert res.status_code == 200
            plan = res.json()
            assert plan["preset_kcal"] == target
            assert plan["protein_level"] == level
            total_kcal = sum(s["target_kcal"] for s in plan["slots"])
            total_protein = sum(s["protein_g"] for s in plan["slots"])
            assert abs(total_kcal - target) / target <= 0.05
            protein_totals[level] = total_protein
        assert (
            protein_totals["standard"]
            < protein_totals["high"]
            < protein_totals["extra_high"]
        ), f"API protein not monotonic at {target}: {protein_totals}"

    # Verify AI prompt includes Turkish intensity & protein guidance
    last_prompt = captured_payloads[-1]["prompt"]
    assert "Ekstra Yüksek Protein" in last_prompt
    assert "Program Temposu" in last_prompt

    # Verify authenticated persistence preserves intensity & protein_level
    headers = _register_and_onboard(client, "pro_user", "pro@example.com")
    gen = client.post(
        "/api/v1/diet-plan/generate",
        json={"intensity": "aggressive", "protein_level": "extra_high"},
        headers=headers,
    )
    assert gen.status_code == 200
    gen_plan = gen.json()
    assert gen_plan["intensity"] == "aggressive"
    assert gen_plan["protein_level"] == "extra_high"

    active = client.get("/api/v1/diet-plan/active", headers=headers)
    assert active.status_code == 200
    active_plan = active.json()
    assert active_plan["id"] == gen_plan["id"]
    assert active_plan["intensity"] == "aggressive"
    assert active_plan["protein_level"] == "extra_high"
