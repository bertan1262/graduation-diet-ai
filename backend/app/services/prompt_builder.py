"""
Builds what the backend sends to the local AI service for:
  1. Conversational dietary chat (`build_chat_payload`)
  2. AI Turkish Menu Polisher for 6-slot exchange matrices (`build_menu_polish_payload`)
  3. Free-text Turkish profile extraction (`build_extract_profile_payload`)

Upgraded with clinical prompt engineering ported from DietAssist Pro (diet_app):
- Turkish Food Exchange Reference Table (Türkiye Besin Değişim Listesi)
- 6-Risk & Micronutrient Clinical Guidance Rules
- Deterministic No-Math-By-LLM guardrail (`HESAPLAMA YASAĞI`)
- Robust `<think>` stripping & JSON extraction
"""

import json
import re
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import settings
from app.services.chat_history import ChatTurn
from app.services.exchanges import (
    DEFAULT_FOODS,
    MEAL_SLOTS,
    compute_meal_distribution,
    format_portion,
    normalize_clinical_risks,
)
from app.services.guardrails import GuardrailVerdict

EXCHANGE_REFERENCE_TABLE = """TÜRKİYE BESİN DEĞİŞİM LİSTESİ KARŞILIKLARI (1 PORSİYON):
- Süt / Süt (YY): 1 su bardağı süt, yoğurt veya sade kefir (200 ml) / 2 su bardağı ayran
- Ekmek / EYG: 1 ince dilim tam buğday/ekşi mayalı ekmek (25 g) / 3 yk bulgur veya pirinç pilavı / 1 küçük kase unsuz çorba / 2 yk haşlanmış kurubaklagil
- Et: 1 köfte kadar (30 g) ızgara, haşlama veya fırın kırmızı et, tavuk veya balık
- Yumurta/Peynir: 1 haşlanmış yumurta veya yağsız omlet YA DA 1 dilim / 2 parmak az yağlı peynir (30 g)
- Sebze: 6 yk az yağlı sebze yemeği VEYA bol yağsız yeşillik / 1 kase salata
- Meyve: 1 orta boy elma, armut, portakal veya 1 porsiyon taze meyve
- Yağ: 1 tatlı kaşığı zeytinyağı / 5 adet zeytin / 2 tam ceviz / 1/4 avokado
- Yağlı Tohum: 2 tam ceviz veya 6-8 adet çiğ badem/fındık (0.5 porsiyon = yarısı)"""

GOLD_MENU_FEW_SHOT = """ÖRNEK DÖNÜŞÜM (SADECE STİL VE SADIKLIK ÖRNEĞİDİR):
Beklenen JSON Çıktısı:
{
  "breakfast": [
    "1 haşlanmış yumurta veya yağsız omlet",
    "2 parmak kalınlığında az yağlı beyaz peynir (30 g)",
    "bol yağsız yeşillik ve söğüş mevsim sebzeleri",
    "1 ince dilim tam buğday ekmeği (25 g)"
  ],
  "snack1": ["1 orta boy elma", "1 tam ceviz veya 3-4 çiğ badem"],
  "lunch": ["2 köfte kadar (60 g) ızgara tavuk", "6 yemek kaşığı az yağlı sebze yemeği", "1 ince dilim tam buğday ekmeği"],
  "snack2": ["1 su bardağı sade kefir", "1 porsiyon taze meyve"],
  "dinner": ["2 köfte kadar (60 g) fırın balık", "1 kase 1 tatlı kaşığı zeytinyağlı salata", "3 yemek kaşığı bulgur pilavı"],
  "snack3": ["1 su bardağı az yağlı yoğurt"],
  "notes": "Demir emilimi için yemeklerle birlikte çay/kahve tüketmeyiniz; salatalara limon ekleyiniz."
}"""

BASE_SYSTEM_PROMPT = """Sen "DietAI" adında, bilimsel ve sağlıklı beslenme rehberliği sunan bir yapay zekâ beslenme asistanısın.

GÖREVLERİN:
1. Dengeli makro besin alımı, Türk besin değişim listesi karşılıkları, porsiyon kontrolü, hidrasyon ve sağlıklı yemek alternatifleri hakkında bilgi vermek.
2. Aşağıdaki KULLANICI PROFİLİ ve BUGÜNKÜ DURUM bilgilerini kullanarak kişiselleştirilmiş, motive edici ve uygulanabilir öneriler sunmak.
3. Önceki mesajları (sohbet geçmişi) hatırlayarak tutarlı cevaplar vermek.

KESİN ETİK, KLİNİK VE YASAL KURALLAR:
- ASLA tıbbi teşhis koyma (diyabet, böbrek yetmezliği, kanser, tiroid vb.).
- ASLA reçeteli/reçetesiz ilaç, doz veya takviye tedavisi önerme.
- ASLA günlük {calorie_floor} kcal altında beslenme veya sağlığı riske atan şok diyet önerme.
- HESAPLAMA YASAĞI: BKİ, BMH, TDEE, düzeltilmiş kilo veya hedef kaloriyi kendin baştan hesaplayıp uydurma; aşağıdaki deterministik profil değerlerini kullan.
- Kullanıcı bir hastalık, tıbbi semptom veya tahlil sonucu sorarsa kibarca bir hekime veya klinik diyetisyene yönlendir.

CEVAP STİLİ:
- Türkçe, samimi ve kısa cevap ver (en fazla birkaç paragraf veya madde listesi).
- Bağlamda olmayan bir bilgi gerekiyorsa tahmin etme, kullanıcıya sor.
- ÖĞÜN ÖNERİ KARTI (OPSİYONEL): YALNIZCA kullanıcıya gramajı ve kalorisi belli, somut ve tek bir öğün veya ara öğün önerdiğinde (genel beslenme sohbetinde veya tıbbi uyarılarda DEĞİL), yanıtının EN SONUNA şu etiketi ekleyebilirsin (mealType: "breakfast" | "lunch" | "dinner" | "snack"):
  [SUGGESTED_MEAL]{{"name":"...","portionGrams":200,"mealType":"dinner","calories":380,"proteinGrams":35,"carbsGrams":15,"fatGrams":18}}[/SUGGESTED_MEAL]"""

_EXCHANGE_TABLE_KEYWORDS: Tuple[str, ...] = (
    "degis",
    "değiş",
    "yerine",
    "alternatif",
    "swap",
    "plan",
    "porsiyon",
    "ogun",
    "öğün",
    "kahvalti",
    "kahvaltı",
    "ogle",
    "öğle",
    "aksam",
    "akşam",
    "menu",
    "menü",
    "dilim",
    "kasik",
    "kaşık",
    "bardak",
    "gram",
)


def _should_include_exchange_table(user_message: str) -> bool:
    if not user_message:
        return False
    lower = user_message.replace("İ", "i").replace("I", "ı").lower()
    return any(kw in lower for kw in _EXCHANGE_TABLE_KEYWORDS)

SENSITIVE_TOPIC_INSTRUCTION = """
EK GÜVENLİK TALİMATI (bu mesaj için):
Kullanıcının mesajı tıbbi bir konuya değiniyor ({keywords}). Yalnızca genel beslenme bilgisi ver,
teşhis/tedavi/ilaç önerisi yapma ve cevabının sonunda mutlaka bir hekime veya klinik diyetisyene
danışmasını öner."""

GOAL_LABELS = {
    "weight_loss": "Kilo verme",
    "muscle_gain": "Kas kazanımı",
    "maintenance": "Kilo koruma",
}

GENDER_LABELS = {"male": "Erkek", "female": "Kadın"}

ACTIVITY_LABELS = {
    "sedentary": "Hareketsiz",
    "light": "Az hareketli",
    "moderate": "Orta hareketli",
    "active": "Çok hareketli",
    "very_active": "Aşırı hareketli",
}


def _fmt(value: Any, unit: str = "") -> str:
    if isinstance(value, float):
        value = round(value, 1)
        if value == int(value):
            value = int(value)
    return f"{value}{(' ' + unit) if unit else ''}"


def render_clinical_guidance(risks: Optional[Dict[str, Any]]) -> str:
    norm = normalize_clinical_risks(risks)
    rules: List[str] = []
    if norm["diabetes"]:
        rules.append("- Diyabet / İnsülin Direnci: Ekşi mayalı/tam buğday ekmek, düşük glisemik indeksli meyveler (elma, armut, portakal) tercih et; basit şekerden kaçın.")
    if norm["cholesterol"]:
        rules.append("- Kolesterol / Hiperlipidemi: Az yağlı süt/peynir, ızgara/haşlama balık veya tavuk ve zeytinyağı tercih et; doymuş yağdan kaçın.")
    if norm["hypertension"]:
        rules.append("- Hipertansiyon: Peyniri mutlaka 'az tuzlu' belirt; salamura/zeytin yerine tuzsuz ceviz/avokado alternatifleri sun.")
    if norm["b12"]:
        rules.append("- B12 Eksikliği: Et, yumurta, peynir ve kefir/yoğurt porsiyonlarını net vurgula.")
    if norm["iron"]:
        rules.append("- Demir Eksikliği: Et/yumurta öğünlerinde C vitamini (limon, biber, yeşillik) eşleştir; et öğünleriyle süt/yoğurt/çay birlikte önerme.")
    if norm["magnesium"]:
        rules.append("- Magnezyum Eksikliği: Koyu yeşil yapraklı sebzeler, çiğ badem/ceviz ve tam tahıl/bulgur seçeneklerini öne çıkar.")
    if not rules:
        return "- Özel ek klinik kısıt yok; dengeli ve anlaşılır Türk mutfağı ifadeleri kullan."
    return "\n".join(rules)


def _render_profile(profile: Optional[Dict[str, Any]]) -> str:
    if not profile:
        return "KULLANICI PROFİLİ: Bilinmiyor (misafir kullanıcı veya profil oluşturulmamış)."

    lines = ["KULLANICI PROFİLİ (veritabanından):"]
    if profile.get("full_name"):
        lines.append(f"- İsim: {profile['full_name']}")
    lines.append(f"- Cinsiyet: {GENDER_LABELS.get(profile.get('gender'), profile.get('gender'))}")
    lines.append(f"- Yaş: {profile.get('age')}")
    lines.append(f"- Boy: {_fmt(profile.get('height_cm'), 'cm')}, Kilo: {_fmt(profile.get('weight_kg'), 'kg')}")
    lines.append(f"- BKİ (BMI): {_fmt(profile.get('bmi'))}")
    lines.append(f"- İdeal kilo: {_fmt(profile.get('ideal_weight_kg'), 'kg')}")
    if profile.get("adjusted_weight_kg"):
        lines.append(f"- Düzeltilmiş kilo (BKİ ≥ 30): {_fmt(profile.get('adjusted_weight_kg'), 'kg')}")
    lines.append(f"- Hedef: {GOAL_LABELS.get(profile.get('goal'), profile.get('goal'))}")
    activity = ACTIVITY_LABELS.get(profile.get("activity_level"), profile.get("activity_level"))
    if profile.get("does_sports"):
        lines.append(f"- Aktivite: {activity} (haftada {profile.get('sports_days_per_week')} gün spor)")
    else:
        lines.append(f"- Aktivite: {activity}")
    lines.append(f"- BMR: {_fmt(profile.get('bmr'), 'kcal')}, TDEE: {_fmt(profile.get('tdee'), 'kcal')}")
    if profile.get("practical_tdee"):
        lines.append(f"- Pratik TDEE (İdeal/Düzeltilmiş): {_fmt(profile.get('practical_tdee'), 'kcal')}")
    if profile.get("recommended_water_ml"):
        lines.append(f"- Günlük su hedefi (35 ml/kg): {_fmt(profile.get('recommended_water_ml'), 'ml')}")
    lines.append(
        f"- Günlük hedef: {_fmt(profile.get('target_calories'), 'kcal')} | "
        f"Protein {_fmt(profile.get('recommended_protein_g'), 'g')}, "
        f"Karbonhidrat {_fmt(profile.get('recommended_carbs_g'), 'g')}, "
        f"Yağ {_fmt(profile.get('recommended_fat_g'), 'g')}"
    )

    conditions = [
        label
        for key, label in (
            ("has_diabetes", "Diyabet / insülin direnci"),
            ("has_cholesterol", "Yüksek kolesterol"),
            ("has_hypertension", "Hipertansiyon"),
            ("has_b12_deficiency", "B12 eksikliği"),
            ("has_iron_deficiency", "Demir eksikliği"),
            ("has_magnesium_deficiency", "Magnezyum eksikliği"),
        )
        if profile.get(key)
    ]
    if conditions:
        lines.append(
            f"- Kullanıcının beyan ettiği durumlar: {', '.join(conditions)} "
            "(öneriler buna uygun olmalı, ama tedavi önerme)"
        )
        lines.append("KLİNİK BESLENME KURALLARI:")
        lines.append(render_clinical_guidance(profile))
    return "\n".join(lines)


def _render_diet_today(diet: Optional[Dict[str, Any]]) -> str:
    if not diet:
        return "BUGÜNKÜ DURUM: Uygulamadan bilgi gelmedi."

    def pair(consumed_key: str, target_key: str, unit: str) -> str:
        consumed = diet.get(consumed_key)
        target = diet.get(target_key)
        if consumed is None and target is None:
            return "bilinmiyor"
        return f"{_fmt(consumed if consumed is not None else '?')} / {_fmt(target if target is not None else '?')} {unit}"

    lines = ["BUGÜNKÜ DURUM (uygulamadan, anlık):"]
    lines.append(f"- Kalori (tüketilen / hedef): {pair('consumedCalories', 'targetCalories', 'kcal')}")
    if diet.get("remainingCalories") is not None:
        lines.append(f"- Kalan kalori: {_fmt(diet['remainingCalories'], 'kcal')}")
    lines.append(f"- Protein: {pair('consumedProtein', 'targetProtein', 'g')}")
    lines.append(f"- Karbonhidrat: {pair('consumedCarbs', 'targetCarbs', 'g')}")
    lines.append(f"- Yağ: {pair('consumedFat', 'targetFat', 'g')}")
    lines.append(f"- Su: {pair('waterIntakeMl', 'waterGoalMl', 'ml')}")
    if diet.get("currentWeightKg") is not None:
        weight_line = f"- Güncel kilo: {_fmt(diet['currentWeightKg'], 'kg')}"
        if diet.get("targetWeightKg") is not None:
            weight_line += f", hedef kilo: {_fmt(diet['targetWeightKg'], 'kg')}"
        lines.append(weight_line)
    if diet.get("goal"):
        lines.append(f"- Hedef: {GOAL_LABELS.get(diet['goal'], diet['goal'])}")
    meals = diet.get("recentMealNames") or []
    lines.append(f"- Bugün yenenler: {', '.join(meals) if meals else 'henüz kayıt yok'}")
    return "\n".join(lines)


def _render_active_plan(active_plan: Optional[Dict[str, Any]]) -> str:
    if not active_plan or not isinstance(active_plan, dict):
        return ""

    title = str(active_plan.get("title") or "Günlük Diyet Planı").strip()
    target_kcal = active_plan.get("targetKcal")
    header = f"AKTİF DİYET PLANI ({title}"
    if target_kcal is not None:
        header += f" — {_fmt(target_kcal, 'kcal')}"
    header += "):"

    lines = [header]
    slots = active_plan.get("slots") or []
    for slot in slots:
        if not isinstance(slot, dict):
            continue
        done_mark = "✓" if slot.get("done") else "✗"
        time_str = str(slot.get("time") or "").strip()
        slot_id = str(slot.get("slotId") or "").strip()
        label = str(slot.get("label") or slot_id or "Öğün").strip()
        slot_kcal = slot.get("targetKcal")
        kcal_suffix = f" ({_fmt(slot_kcal, 'kcal')})" if slot_kcal is not None else ""
        slot_id_suffix = f" [{slot_id}]" if slot_id else ""
        raw_inst = slot.get("instructions") or []
        inst_text = "; ".join(str(item).strip() for item in raw_inst if str(item).strip())
        if not inst_text:
            inst_text = "Belirtilmemiş"
        time_prefix = f"{time_str} " if time_str else ""
        lines.append(f"- [{done_mark}] {time_prefix}{label}{slot_id_suffix}{kcal_suffix}: {inst_text}")

    lines.append(
        "PLAN REHBERLİĞİ:\n"
        "- Kullanıcının bugünkü planı, öğünleri veya saatleri hakkındaki sorularını doğrudan yukarıdaki AKTİF DİYET PLANI bölümünden yanıtla.\n"
        "- Kullanıcı bir öğünü veya besini değiştirmek isterse Türkiye Besin Değişim Listesi'ne göre aynı porsiyon ve kaloride eşdeğer alternatifler öner.\n"
        "- Tamamlanan (✓) öğünleri takdir edip kalan (✗) öğünleri hatırlatarak plana uyumu motive edici biçimde teşvik et.\n"
        "- Plandaki değişim porsiyonlarıyla asla çelişme.\n"
        "- ÖĞÜN DEĞİŞTİRME KARTI (PLAN_SWAP): Kullanıcı aktif plandaki belirli bir öğünü değiştirmek veya yerine alternatif koymak isterse, açıklamanın EN SONUNA mutlaka şu etiketi ekle (slotId: \"breakfast\" | \"snack1\" | \"lunch\" | \"snack2\" | \"dinner\" | \"snack3\"):\n"
        '  [PLAN_SWAP]{"slotId":"dinner","instructions":["150g fırında somon","Bol roka salatası (1 tatlı kaşığı zeytinyağı)"],"reason":"Eşdeğer protein ve yağ değişimi"}[/PLAN_SWAP]'
    )
    return "\n".join(lines)


def _calorie_floor(profile: Optional[Dict[str, Any]]) -> int:
    if profile and profile.get("gender") == "male":
        return 1500
    return 1200


def build_system_prompt(
    profile: Optional[Dict[str, Any]],
    diet_today: Optional[Dict[str, Any]],
    verdict: GuardrailVerdict,
    user_message: str = "",
) -> str:
    parts = [
        BASE_SYSTEM_PROMPT.format(
            calorie_floor=_calorie_floor(profile),
        ),
    ]
    if _should_include_exchange_table(user_message):
        parts.append(EXCHANGE_REFERENCE_TABLE)
    parts.append(_render_profile(profile))
    parts.append(_render_diet_today(diet_today))
    active_plan_section = _render_active_plan(
        diet_today.get("activePlan") if isinstance(diet_today, dict) else None
    )
    if active_plan_section:
        parts.append(active_plan_section)
    if verdict.sensitive:
        parts.append(SENSITIVE_TOPIC_INSTRUCTION.format(keywords=", ".join(verdict.matched_keywords)).strip())
    return "\n\n".join(parts)


def build_messages(history: List[ChatTurn], current_message: str) -> List[Dict[str, str]]:
    """History turns (oldest first) + current message, in OpenAI/Ollama chat format (no system message)."""
    messages: List[Dict[str, str]] = []
    for turn in history:
        messages.append({"role": "user", "content": turn.user_message})
        messages.append({"role": "assistant", "content": turn.assistant_response})
    messages.append({"role": "user", "content": current_message})
    return messages


def build_chat_payload(
    *,
    request_id: str,
    session_id: str,
    user_id: Optional[int],
    message: str,
    history: List[ChatTurn],
    profile: Optional[Dict[str, Any]],
    diet_today: Optional[Dict[str, Any]],
    verdict: GuardrailVerdict,
) -> Dict[str, Any]:
    """The exact JSON body POSTed to `{AI_SERVICE_URL}{AI_CHAT_PATH}`."""
    return {
        "request_id": request_id,
        "session_id": session_id,
        "user_id": user_id,
        "system_prompt": build_system_prompt(profile, diet_today, verdict, user_message=message),
        "messages": build_messages(history, message),
        "prompt": message,
        "user_context": {
            "profile": profile,
            "diet_today": diet_today,
        },
        "safety": {
            "sensitive_topic": verdict.sensitive,
            "matched_keywords": list(verdict.matched_keywords),
        },
        "options": {
            "temperature": settings.AI_TEMPERATURE,
            "max_tokens": settings.AI_MAX_TOKENS,
            "language": "tr",
        },
    }


# ==============================================================================
# DIET_APP PORT: AI TURKISH MENU POLISHER & FREE-TEXT PROFILE EXTRACTOR
# ==============================================================================

_THINK_RE = re.compile(
    r"(?:<think>[\s\S]*?</think>|<thought>[\s\S]*?</thought>|<\|thought\|>[\s\S]*?<\|/thought\|>)",
    re.IGNORECASE,
)
_UNCLOSED_THINK_RE = re.compile(
    r"(?:<think>|<thought>|<\|thought\|>)[\s\S]*$",
    re.IGNORECASE,
)
_SUGGESTED_MEAL_RE = re.compile(
    r"\[SUGGESTED_MEAL\]([\s\S]*?)\[/SUGGESTED_MEAL\]",
    re.IGNORECASE,
)
_SUGGESTED_MEAL_OPEN_RE = re.compile(r"\[SUGGESTED_MEAL\]([\s\S]*)$", re.IGNORECASE)
_PLAN_SWAP_RE = re.compile(
    r"\[PLAN_SWAP\]([\s\S]*?)\[/PLAN_SWAP\]",
    re.IGNORECASE,
)
_PLAN_SWAP_OPEN_RE = re.compile(r"\[PLAN_SWAP\]([\s\S]*)$", re.IGNORECASE)


def strip_think_tags(raw: str) -> str:
    cleaned = _THINK_RE.sub("", raw or "")
    cleaned = _UNCLOSED_THINK_RE.sub("", cleaned)
    return cleaned.strip()


def extract_json_object(raw: str) -> Optional[Dict[str, Any]]:
    text = strip_think_tags(raw)
    text = re.sub(r"```(?:json)?", "", text, flags=re.IGNORECASE).replace("```", "").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        return None
    try:
        parsed = json.loads(text[start : end + 1])
        return parsed if isinstance(parsed, dict) else None
    except ValueError:
        return None


def extract_suggested_meal_from_text(text: str) -> Tuple[str, Optional[Dict[str, Any]]]:
    """
    Strips an optional `[SUGGESTED_MEAL]{...}[/SUGGESTED_MEAL]` tag block from an LLM reply
    and returns `(clean_visible_text, parsed_meal_dict_or_None)`.
    """
    raw = text or ""
    match = _SUGGESTED_MEAL_RE.search(raw)
    if match:
        inner = match.group(1)
        cleaned = (raw[: match.start()] + raw[match.end() :]).strip()
        cleaned = _SUGGESTED_MEAL_RE.sub("", cleaned).strip()
        return cleaned, extract_json_object(inner)

    open_match = _SUGGESTED_MEAL_OPEN_RE.search(raw)
    if open_match:
        inner = open_match.group(1)
        cleaned = raw[: open_match.start()].strip()
        return cleaned, extract_json_object(inner)

    return raw.strip(), None


def extract_plan_swap_from_text(text: str) -> Tuple[str, Optional[Dict[str, Any]]]:
    """
    Strips an optional `[PLAN_SWAP]{...}[/PLAN_SWAP]` tag block from an LLM reply
    and returns `(clean_visible_text, parsed_plan_swap_dict_or_None)`.
    """
    raw = text or ""
    match = _PLAN_SWAP_RE.search(raw)
    if match:
        inner = match.group(1)
        cleaned = (raw[: match.start()] + raw[match.end() :]).strip()
        cleaned = _PLAN_SWAP_RE.sub("", cleaned).strip()
        return cleaned, extract_json_object(inner)

    open_match = _PLAN_SWAP_OPEN_RE.search(raw)
    if open_match:
        inner = open_match.group(1)
        cleaned = raw[: open_match.start()].strip()
        return cleaned, extract_json_object(inner)

    return raw.strip(), None


def _clean_bullet(line: str) -> str:
    return re.sub(r"^[\s•\-\*]+", "", str(line or "")).strip()


def build_menu_polish_payload(
    *,
    request_id: str,
    meal_matrix: Dict[str, Dict[str, float]],
    target_kcal: Optional[float] = None,
    gender: Optional[str] = None,
    age: Optional[int] = None,
    clinical_risks: Optional[Dict[str, Any]] = None,
    slot_id: Optional[str] = None,
    custom_style_note: Optional[str] = None,
) -> Dict[str, Any]:
    """Builds a stateless 2-message payload for AI Turkish menu polishing (full day or single slot)."""
    dist = compute_meal_distribution(meal_matrix)
    slots_by_id = {s["slot_id"]: s for s in dist["slots"]}

    def format_slot(sid: str) -> str:
        s = slots_by_id[sid]
        if not s["items"]:
            return f"- {sid} ({s['full_label']}): BOŞ (0 porsiyon -> JSON'da [] döndür)"
        desc = ", ".join(f"{it['label']}: {format_portion(it['portions'])} porsiyon" for it in s["items"])
        return f"- {sid} ({s['full_label']}): {desc}"

    guidance = render_clinical_guidance(clinical_risks)
    style_block = f"\nEK KLİNİK NOT:\n{custom_style_note.strip()[:500]}" if custom_style_note and custom_style_note.strip() else ""

    if slot_id and slot_id in slots_by_id:
        system_prompt = (
            "Sen bir Türk klinik diyetisyen asistanısın.\n"
            "Sana verilen tek bir öğünün besin değişimlerini, porsiyon sayısını değiştirmeden ve yeni besin eklemeden, "
            "doğal ve pratik Türkçe yemek cümlelerine dönüştür.\n"
            'SADECE geçerli JSON döndür: {"items": ["..."]}\n\n'
            f"{EXCHANGE_REFERENCE_TABLE}"
        )
        user_prompt = (
            f"ÖĞÜN: {slots_by_id[slot_id]['full_label']}\n"
            f"KLİNİK RİSKLER:\n{guidance}{style_block}\n\n"
            f"DEĞİŞİMLER (BİREBİR KORU):\n{format_slot(slot_id)}\n\n"
            'SADECE {"items": ["..."]} JSON döndür.'
        )
    else:
        meal_lines = "\n".join(format_slot(s["id"]) for s in MEAL_SLOTS)
        system_prompt = (
            "Sen bir Türk klinik diyetisyen asistanısın.\n"
            "GÖREVİN: Sana verilen öğün bazlı besin değişimlerini (porsiyon sayılarını) HİÇBİR DEĞİŞİKLİK YAPMADAN "
            "evde uygulanabilir doğal Türkçe yemek cümlelerine dönüştürmektir.\n"
            "KESİN KURALLAR:\n"
            "1. YENİ DİYET YAZMA, KALORİ HESAPLAMA, DEĞİŞİM EKLEME VEYA ÇIKARMA.\n"
            "2. 'BOŞ' yazan öğünler için mutlaka boş dizi [] döndür.\n"
            "3. SADECE geçerli tek bir JSON nesnesi döndür; açıklama veya markdown yazma.\n\n"
            f"{EXCHANGE_REFERENCE_TABLE}\n\n{GOLD_MENU_FEW_SHOT}"
        )
        user_prompt = (
            f"DANIŞAN: Cinsiyet={GENDER_LABELS.get(gender or '', gender or '-')}, "
            f"Yaş={age or '-'}, Hedef Kalori={int(round(target_kcal)) if target_kcal else '-'} kcal\n"
            f"KLİNİK RİSK FAKTÖRLERİ:\n{guidance}{style_block}\n\n"
            f"ÖĞÜN DEĞİŞİM DAĞILIMI (BİREBİR KORU):\n{meal_lines}\n\n"
            'İSTENEN JSON ŞEMASI:\n'
            '{"breakfast": ["..."], "snack1": ["..."], "lunch": ["..."], '
            '"snack2": ["..."], "dinner": ["..."], "snack3": ["..."], "notes": "..."}'
        )

    return {
        "request_id": request_id,
        "system_prompt": system_prompt,
        "messages": [{"role": "user", "content": user_prompt}],
        "prompt": user_prompt,
        "options": {"temperature": 0.25, "max_tokens": 900, "language": "tr", "json_mode": True},
    }


_DETERMINISTIC_FOOD_PHRASES: Dict[str, str] = {
    "milk": "su bardağı tam yağlı süt veya yoğurt (200 ml)",
    "milk_yy": "su bardağı yarım yağlı süt, yoğurt veya sade kefir (200 ml)",
    "bread": "ince dilim tam buğday / ekşi mayalı ekmek (25 g) veya 3 yk bulgur",
    "meat": "köfte kadar (30 g) ızgara/haşlama et, tavuk veya balık",
    "egg_cheese": "adet haşlanmış yumurta veya 1 dilim az yağlı beyaz peynir (30 g)",
    "vegetable": "porsiyon (6 yk) az yağlı sebze yemeği veya bol söğüş salata",
    "fruit": "orta boy taze mevsim meyvesi (elma/armut/portakal)",
    "fat": "tatlı kaşığı zeytinyağı veya 5 adet zeytin",
    "oil_seed": "porsiyon (2 tam ceviz veya 6-8 çiğ badem/fındık)",
}


def build_deterministic_menu_fallback(
    meal_matrix: Dict[str, Dict[str, float]],
    clinical_risks: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Guaranteed portion-faithful Turkish menu builder when local LLM is offline or returns malformed JSON."""
    dist = compute_meal_distribution(meal_matrix)
    meals: Dict[str, List[str]] = {}
    for slot in dist["slots"]:
        items: List[str] = []
        for it in slot["items"]:
            phrase = _DETERMINISTIC_FOOD_PHRASES.get(it["food_id"], f"porsiyon {it['label']}")
            items.append(f"{format_portion(it['portions'])} {phrase}")
        meals[slot["slot_id"]] = items

    norm = normalize_clinical_risks(clinical_risks)
    notes_list = []
    if norm["iron"]:
        notes_list.append("Demir emilimi için yemeklerle çay/kahve içmeyiniz, salatalara limon ekleyiniz.")
    if norm["hypertension"]:
        notes_list.append("Günlük tuz tüketimini 5 g altında tutunuz ve az tuzlu peynir tercih ediniz.")
    if norm["diabetes"]:
        notes_list.append("Öğün saatlerine düzenli uyunuz ve basit şekerden kaçınınız.")
    return {
        "meals": meals,
        "suggested_notes": " ".join(notes_list) if notes_list else "Öğünlerinizi bol su ve düzenli yürüyüş ile destekleyiniz.",
    }


def parse_polished_menu_response(
    raw: str,
    meal_matrix: Dict[str, Dict[str, float]],
    slot_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    obj = extract_json_object(raw)
    if not obj:
        return None

    dist = compute_meal_distribution(meal_matrix)
    slots_by_id = {s["slot_id"]: s for s in dist["slots"]}

    if slot_id and slot_id in slots_by_id:
        if not slots_by_id[slot_id]["items"]:
            return {"meals": {slot_id: []}, "suggested_notes": None}
        items_raw = obj.get("items") or obj.get(slot_id)
        if not isinstance(items_raw, list):
            for val in obj.values():
                if isinstance(val, list):
                    items_raw = val
                    break
        if not isinstance(items_raw, list):
            return None
        cleaned = [_clean_bullet(x) for x in items_raw if _clean_bullet(x)]
        return {"meals": {slot_id: cleaned}, "suggested_notes": None}

    meals: Dict[str, List[str]] = {}
    any_non_empty = False
    for s_meta in MEAL_SLOTS:
        sid = s_meta["id"]
        if not slots_by_id[sid]["items"]:
            meals[sid] = []
            continue
        raw_slot = obj.get(sid)
        if isinstance(raw_slot, list):
            cleaned = [_clean_bullet(x) for x in raw_slot if _clean_bullet(x)]
        elif isinstance(raw_slot, str):
            cleaned = [_clean_bullet(x) for x in raw_slot.splitlines() if _clean_bullet(x)]
        else:
            cleaned = []
        if cleaned:
            any_non_empty = True
        meals[sid] = cleaned

    if not any_non_empty:
        return None

    notes = obj.get("notes")
    suggested_notes = notes.strip() if isinstance(notes, str) and notes.strip() else None
    return {"meals": meals, "suggested_notes": suggested_notes}


def build_extract_profile_payload(*, request_id: str, text: str) -> Dict[str, Any]:
    system_prompt = """Sen bir Türkçe veri çıkarma asistanısın. Verilen serbest metinden kullanıcı profil bilgilerini ayıkla ve SADECE geçerli JSON döndür:
{
  "full_name": "Ad Soyad veya null",
  "gender": "male" veya "female" veya null,
  "age": tam sayı veya null,
  "weight_kg": sayı (kg) veya null,
  "height_cm": sayı (cm) veya null,
  "activity_factor": 1.2 | 1.375 | 1.55 | 1.725 | 1.9 | null,
  "goal": "weight_loss" | "muscle_gain" | "maintenance" | null,
  "has_diabetes": false,
  "has_cholesterol": false,
  "has_hypertension": false,
  "has_b12_deficiency": false,
  "has_iron_deficiency": false,
  "has_magnesium_deficiency": false
}
Belirtilmeyen alanları tahmin etme, null veya false bırak."""
    return {
        "request_id": request_id,
        "system_prompt": system_prompt,
        "messages": [{"role": "user", "content": f"METİN:\n{text}"}],
        "prompt": text,
        "options": {"temperature": 0.1, "max_tokens": 300, "language": "tr", "json_mode": True},
    }


def extract_profile_deterministic(text: str) -> Dict[str, Any]:
    """Fast regex-based Turkish profile extractor (also serves as offline fallback)."""
    lower = text.replace("İ", "i").lower()
    result: Dict[str, Any] = {
        "full_name": None,
        "gender": None,
        "age": None,
        "weight_kg": None,
        "height_cm": None,
        "activity_factor": None,
        "goal": None,
        "has_diabetes": any(k in lower for k in ("diyabet", "şeker hastal", "seker hastal", "insülin direnci", "insulin direnci")),
        "has_cholesterol": any(k in lower for k in ("kolesterol", "hiperlipidemi")),
        "has_hypertension": any(k in lower for k in ("tansiyon", "hipertansiyon")),
        "has_b12_deficiency": "b12" in lower,
        "has_iron_deficiency": any(k in lower for k in ("demir eksik", "anemi", "kansızlık", "kansizlik")),
        "has_magnesium_deficiency": any(k in lower for k in ("magnezyum", "mg eksik")),
    }

    if any(k in lower for k in ("kadın", "kadin", "bayan", "female")):
        result["gender"] = "female"
    elif any(k in lower for k in ("erkek", "bay ", "male")):
        result["gender"] = "male"

    age_m = re.search(r"(\d{1,2})\s*(?:yaş|yas)", lower)
    if age_m:
        result["age"] = int(age_m.group(1))

    weight_m = re.search(r"(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilo)", lower)
    if weight_m:
        result["weight_kg"] = float(weight_m.group(1).replace(",", "."))

    height_cm_m = re.search(r"(\d{3})\s*cm", lower)
    height_m_m = re.search(r"(1[.,]\d{2})\s*(?:m|boy|cm)?", lower)
    if height_cm_m:
        result["height_cm"] = float(height_cm_m.group(1))
    elif height_m_m:
        result["height_cm"] = round(float(height_m_m.group(1).replace(",", ".")) * 100.0, 1)

    if any(k in lower for k in ("kilo ver", "zayıfla", "zayifla", "yağ yak")):
        result["goal"] = "weight_loss"
    elif any(k in lower for k in ("kas yap", "kas kazan", "kilo al", "hacim")):
        result["goal"] = "muscle_gain"
    elif any(k in lower for k in ("kilo koru", "formumu koru")):
        result["goal"] = "maintenance"

    if any(k in lower for k in ("hareketsiz", "masa başı", "masa basi", "spor yapm")):
        result["activity_factor"] = 1.2
    elif any(k in lower for k in ("haftada 1", "haftada 2", "az hareketli")):
        result["activity_factor"] = 1.375
    elif any(k in lower for k in ("haftada 3", "haftada 4", "orta hareketli")):
        result["activity_factor"] = 1.55
    elif any(k in lower for k in ("haftada 5", "haftada 6", "çok hareketli", "cok hareketli")):
        result["activity_factor"] = 1.725
    elif any(k in lower for k in ("haftada 7", "her gün spor", "aşırı hareketli", "profesyonel")):
        result["activity_factor"] = 1.9

    return result
