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
from app.services.prompt_builder import build_system_prompt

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

    for target in (1200, 1400, 1500, 1600, 1800, 2000, 2200):
        fb_res = client.post("/api/v1/diet-plan/generate", json={"target_kcal": target})
        assert fb_res.status_code == 200
        fb_plan = fb_res.json()
        assert fb_plan["ai_available"] is False
        assert fb_plan["model"] == "deterministic-exchange-mapper"
        assert fb_plan["preset_kcal"] == target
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
