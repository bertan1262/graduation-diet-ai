---
title: "Günlük 6 Öğün Klinik Diyet Planı ve Ana Sayfa Entegrasyonu"
date: 2026-12-11
tags:
  - bitirme-projesi
  - diet-ai
  - diyet-plani
  - besin-degisim-listesi
  - backend-api
  - ana-sayfa
author: "Ali Eren Özer"
status: "aktif"
---

# 🥗 Günlük 6 Öğün Klinik Diyet Planı ve Ana Sayfa Entegrasyonu

> Ana Dokümantasyon Merkezi: [[00-Ana-Giris]]
> İlgili Belgeler: [[09-Klinik-Hesaplama-Web-Test-ve-Xcode-iOS-Rehberi]], [[05-Sistem-Mimarisi-ve-Veri-Akisi]], [[04-Mobil-Gelistirici-Yapim-Plani-Bertan]]

Bu belge, **DietAI** ana sayfasında kullanıcıya sunulan **6 öğünlük klinik günlük diyet planı** mimarisini, arka yüz (FastAPI + PostgreSQL) uç noktalarını, tek çağrılı LLM Türkçeleştirme + deterministik yedek mekanizmasını ve AI Danışman sohbet bağlamına (`AKTİF DİYET PLANI`) entegrasyonunu açıklar.

---

## 1. Mimari Genel Bakış

Günlük diyet planı motoru, [[09-Klinik-Hesaplama-Web-Test-ve-Xcode-iOS-Rehberi]] belgesinde tanımlanan **Türkiye Besin Değişim Listesi** çekirdeğini (`backend/app/services/exchanges.py`) temel alır ve kalori/makro matematiğini tamamen deterministik katmanda tutar:

1. **Hedef Kalori Çözümleme & Otomatik Tempo Ayarı (`compute_auto_target_kcal`):** İstek gövdesindeki `target_kcal`, yoksa oturum açmış kullanıcının `user_profiles.target_calories` değeri, o da yoksa `2000 kcal` tabanı kullanılır. `goal` (`lose_weight` | `gain_muscle` | `maintain`) ve `intensity` (`light` | `moderate` | `aggressive`) değerlerine göre otomatik kalori deltası uygulanır; klinik alt sınır (erkek `1500 kcal`, kadın `1200 kcal`) ve üst sınır (`3000 kcal`) korunur.
2. **Genişletilmiş Şablon Seçimi, Protein Seviyesi & Çift Yönlü Kalibrasyon:** `get_closest_preset(target)` ile `1200–3000 kcal` aralığındaki **11 klinik değişim şablonundan** (`1200, 1400, 1500, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000 kcal`) en yakını seçilir. `apply_protein_level_to_exchanges` ile `protein_level` (`standard` | `high` | `extra_high`) uygulanır (yüksek proteinlerde et, süt ve yumurta/peynir artırılıp ekmek ve yağ taban sınırları korunarak dengelenir) ve çift yönlü `_calibrate_exchange_counts` 0.5 porsiyonluk adımlarla toplam öğün kalorisini şablon hedefine ±%3 (garanti ±%5) aralığında kalibre ederken `standard < high < extra_high` protein artışını garanti eder.
3. **Largest Remainder 6 Öğün Dağıtımı:** `auto_distribute_exchanges(...)` tüm değişimleri 0 artık bırakacak şekilde 6 sabit zaman dilimine dağıtır:
   - `breakfast` — **Sabah Kahvaltısı** (`08:00`)
   - `snack1` — **Ara Öğün 1** (`10:30`)
   - `lunch` — **Öğle Yemeği** (`13:00`)
   - `snack2` — **Ara Öğün 2** (`16:00`)
   - `dinner` — **Akşam Yemeği** (`19:00`)
   - `snack3` — **Gece Ara Öğünü** (`21:30`)
4. **Tek Çağrılı AI Türkçeleştirme + Deterministik Yedek:**
   - 6 öğünün tamamı, plan başlığı (`title`), kısa özet (`summary`) ve 3 klinik ipucu (`tips`) yerel LLM servisine tek bir istekte gönderilir.
   - AI servisi çevrimdışıysa veya geçersiz JSON dönerse `deterministic-exchange-mapper` (`ai_available: false`) devreye girerek değişim porsiyonlarına birebir sadık Türkçe ev ölçülü yönergeler üretir.
5. **PostgreSQL Kalıcılığı (`diet_plans`):**
   - Yeni `DietPlanRecord` tablosu (`id`, `user_id`, `is_active`, `plan_json`, `created_at`) oturum açmış kullanıcıların aktif planını saklar.
   - Yeni bir plan oluşturulduğunda kullanıcının önceki aktif planları otomatik olarak `is_active = false` yapılır.
6. **AI Danışman Bağlamı (`AKTİF DİYET PLANI`):**
   - Mobil ve Web istemcileri `UserDietContext.activePlan` alanını sohbet istekleriyle birlikte gönderir.
   - `prompt_builder.py` sistem istemine her öğünün saatini, adını, yemek yönergelerini ve tamamlanma durumunu (`✓`/`✗`) ekler; asistanın plan sorularını doğrudan bu plandan yanıtlamasını, eşdeğer (equal-value) alternatif önermesini ve değişim porsiyonlarıyla çelişmemesini garanti eder.

---

## 2. Veri Akışı (Mermaid)

```mermaid
sequenceDiagram
    participant Client as "Mobil / Web Ana Sayfa"
    participant API as "FastAPI (/api/v1/diet-plan)"
    participant Engine as "Exchanges + DietPlan Service"
    participant AI as "Yerel AI Servisi (LLM)"
    participant DB as "PostgreSQL (diet_plans)"

    Client->>API: "POST /diet-plan/generate (target_kcal, goal, intensity, protein_level, style_note, risks)"
    API->>Engine: "Auto-Target + 1200-3000 Preset + Protein Seviyesi + 6 Öğün Dağıtım"
    Engine->>AI: "Tek LLM Çağrısı (6 öğün + title + summary + 3 tips)"
    alt "AI Başarılı ve Geçerli JSON"
        AI-->>Engine: "Doğal Türkçe Yönergeler (ai_available=true)"
    else "AI Çevrimdışı veya Hatalı JSON"
        Engine-->>Engine: "Deterministik Ev Ölçülü Yedek (ai_available=false)"
    end
    opt "Oturum Açık Kullanıcı"
        Engine->>DB: "Önceki aktif planları pasifleştir & yeni planı kaydet"
    end
    API-->>Client: "DietPlan (6 slot, exchanges, instructions, tips)"

    Client->>API: "POST /diet-plan/regenerate-slot (plan, slot_id, style_note)"
    API->>Engine: "Değişimleri Birebir Koru -> Tek Öğün Alternatifi Üret"
    opt "Aktif Plan Eşleşmesi"
        Engine->>DB: "plan_json içindeki ilgili slotu güncelle"
    end
    API-->>Client: "Güncellenmiş DietPlanSlot"
```

---

## 3. API Uç Noktaları ve Sözleşme

Tüm uç noktalar `docs/openapi.json` dosyasında tanımlıdır ve `/api/v1/diet-plan` öneki altında sunulur.

| Yöntem | Uç Nokta | Yetkilendirme | Açıklama |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/diet-plan/generate` | Opsiyonel (`get_optional_user`) | 6 öğünlük klinik günlük diyet planı üretir; kullanıcı girişliyse aktif plan olarak veritabanına kaydeder (`json_mode: true` + 1-shot şema örneği). |
| `GET` | `/api/v1/diet-plan/active` | Zorunlu (`get_current_user`) | Kullanıcının `is_active = true` olan güncel planını döndürür (yoksa `404`). |
| `POST` | `/api/v1/diet-plan/regenerate-slot` | Opsiyonel (`get_optional_user`) | Seçilen tek bir öğünün (`slot_id`) değişim porsiyonlarını ve makrolarını değiştirmeden yeni Türkçe yemek önerisi üretir; aktif plan eşleşirse DB kaydını günceller. |
| `PATCH` | `/api/v1/diet-plan/slot` | Zorunlu (`get_current_user`) | Aktif plandaki belirli bir öğünün (`slot_id`) `instructions` listesini doğrudan günceller; `exchanges`, `target_kcal`, `protein_g`, `carbs_g` ve `fat_g` alanlarını korur (aktif plan yoksa `404`). |
| `GET` | `/api/v1/health` | Açık | Backend durumuna ek olarak `llm_server_reachable`, `has_loaded_model`, `loaded_models`, `active_chat_model`, `active_vision_model`, `base_api_url`, `ai_latency_ms` ve `ai_mock_fallback` tanılama alanlarını döndürür. |

### Temel JSON Şeması (`DietPlan` & `DietPlanGenerateRequest`)

- **İstek (`DietPlanGenerateRequest`):** `target_kcal` (opsiyonel), `goal` (`"lose_weight"` | `"gain_muscle"` | `"maintain"`), `intensity` (`"light"` | `"moderate"` | `"aggressive"`, varsayılan `"moderate"`), `protein_level` (`"standard"` | `"high"` | `"extra_high"`, varsayılan `"standard"`), `gender`, `age`, `clinical_risks`, `style_note`
- **Yanıt (`DietPlan`):**
  - `id`: UUID (`str`)
  - `created_at`: ISO-8601 UTC zaman damgası (`str`)
  - `title`, `summary`, `tips` (3 madde), `style_note`
  - `target_kcal` (`float`), `preset_kcal` (`int`, `1200–3000` arası 11 kademe)
  - `intensity` (`"light"` | `"moderate"` | `"aggressive"`), `protein_level` (`"standard"` | `"high"` | `"extra_high"`)
  - `slots` (6 adet `DietPlanSlot`):
    - `slot_id`, `label`, `time`
    - `target_kcal`, `protein_g`, `carbs_g`, `fat_g`
    - `exchanges`: `[{ food_id, label, portions }]`
    - `instructions`: `["..."]`
  - `ai_available` (`bool`), `model` (`str`)

### Sohbet Bağlamı Genişlemesi (`UserDietContext.activePlan`) ve `[PLAN_SWAP]`

`POST /api/v1/chat/message` ve `POST /api/v1/chat/stream` uç noktaları `user_context.activePlan` nesnesini kabul eder ve kullanıcı aktif planındaki bir öğünü değiştirmek istediğinde yapılandırılmış `planSwap` önerisi döndürür:

- LLM çıktısındaki `[PLAN_SWAP]{"slotId":"dinner","instructions":["..."],"reason":"..."}[/PLAN_SWAP]` etiketi metinden temizlenir (SSE akışında parçalı etiket bekletmesiyle bastırılır) ve `ChatResponse.planSwap` / SSE `done.planSwap` alanında sunulur.
- İstemci, kullanıcının onayıyla `PATCH /api/v1/diet-plan/slot` çağrısı yaparak değişikliği veritabanındaki aktif plana kalıcı olarak işler.
- Tam `EXCHANGE_REFERENCE_TABLE` sohbet istemine yalnızca takas/plan/porsiyon/öğün anahtar kelimeleri geçtiğinde enjekte edilerek 4B yerel modeller için bağlam bütçesi optimize edilir.

```json
{
  "title": "1800 kcal Dengeli Plan",
  "targetKcal": 1800,
  "slots": [
    {
      "slotId": "breakfast",
      "label": "Sabah Kahvaltısı",
      "time": "08:00",
      "instructions": ["2 haşlanmış yumurta", "2 ince dilim tam buğday ekmeği"],
      "targetKcal": 420,
      "done": true
    }
  ]
}
```

### AI Tanılama ve Görüntü Analizi Güncellemeleri

- **Fail-Fast Model Denetimi:** `ai-service/llm_client.py` sunucu erişilebilir ancak yüklü model sayısı `0` olduğunda `NO_MODEL_LOADED` hatası fırlatır; backend `503` yanıtlarında eyleme geçirilebilir Türkçe hata açıklaması döner.
- **JSON Mode:** Menü Türkçeleştirme, profil çıkarma ve günlük diyet planı üretiminde `options.json_mode = true` ile `response_format: {"type": "json_object"}` kullanılır ve sohbet ön-talimatı (`DIETARY_SYSTEM_INSTRUCTION`) atlanır.
- **Vision Besin Kaynağı:** `FoodItemDetection.nutritionSource` (`package_label` | `nutrition_table` | `vision_estimate`) alanı `POST /api/v1/nutrition/analyze-photo` yanıtına eklenmiştir; `detector.py` 0 değerli makroları (`0`/`0.0`) korur ve `meal_type` bağlamını kullanır.

---

## 4. Dosya Yapısı ve Doğrulama

- **Model:** `backend/app/models/diet_plan.py` (`DietPlanRecord`, `diet_plans` tablosu)
- **Şemalar:** `backend/app/schemas/diet_plan.py`, `backend/app/schemas/chat.py` (`ActivePlanContext`)
- **Servis & Prompt:** `backend/app/services/diet_plan.py`, `backend/app/services/prompt_builder.py`
- **Router:** `backend/app/api/v1/endpoints/diet_plan.py`
- **Testler:** `backend/tests/test_diet_plan.py` (11 kademe `1200–3000 kcal` preset ±%5 kalibrasyonu, `intensity` + `goal` otomatik hedef kalori alt/üst sınırları, `standard < high < extra_high` protein monotonluğu, DB aktif plan devri, tek öğün yenileme değişim koruması ve sohbet prompt enjeksiyonu)
