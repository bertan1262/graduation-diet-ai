---
title: "AI Servisi: Yerel Model Kurulumu ve Uygulama Planı"
date: 2026-12-05
tags:
  - bitirme-projesi
  - diet-ai
  - ai-service
  - yerel-llm
  - mimari
author: "Eren Torman"
status: "aktif"
---

# 🤖 AI Servisi: Yerel Model Kurulumu ve Uygulama Planı

> Ana Dokümantasyon Merkezi: [[00-Ana-Giris]]
> İlgili: [[05-Sistem-Mimarisi-ve-Veri-Akisi]], `backend/README.md` Bölüm 4 (AI servisi sözleşmesi)
> Çalışma dalı: `feat/ai-service`

Bu belgenin iki okuru var:
1. **Eren:** Bölüm 1–4 neyi neden yaptığımızı anlatır. Jüriye savunurken bilmen gereken kavramlar burada.
2. **Terminaldeki Claude Code:** Bölüm 5 adım adım uygulanacak iş listesidir. "07-AI-Servisi-Plani.md dosyasını oku, Bölüm 5'i sırayla uygula" demek yeterli.

---

## 1. Bilmen gereken temel kavramlar

**Yerel (local) model nedir?** Model dosyası (ağırlıklar) senin bilgisayarına indirilir ve çıkarım (inference) senin çipinde yapılır. İnternet, API anahtarı ve ücret yok, veri dışarı çıkmaz. Bu, sağlık verisiyle çalışan bir projede tezde güçlü bir argümandır (gizlilik / KVKK).

**Parametre sayısı (7B, 12B...)** Modelin "bilgi kapasitesi". Büyüdükçe daha akıllı, ama daha çok bellek ister ve daha yavaştır.

**Kuantizasyon (Q4_K_M, Q8, MLX 4-bit)** Ağırlıkları 16 bit yerine yaklaşık 4 bit ile saklamak. 12B'lik bir model 24 GB yerine ~8 GB'a iner, kalite kaybı küçüktür. Yerelde neredeyse her zaman Q4 kullanılır.

**Bellek (RAM) vs bant genişliği.** Mac'lerde CPU ve GPU aynı belleği paylaşır (unified memory).
- Modelin **yüklenip yüklenemeyeceğini** RAM belirler. Kural: model dosyası RAM'in en fazla %60–70'i olmalı. macOS varsayılan olarak GPU'ya RAM'in yaklaşık 2/3'ünü verir: 24 GB'ta ~16 GB.
- Modelin **ne kadar hızlı** yazacağını bellek bant genişliği belirler. M4'te ~120 GB/s. Kaba hesap: saniyedeki token ≈ bant genişliği / model boyutu. 8 GB'lık model için ~12–15 token/s.

**Dense vs MoE (Mixture of Experts).** Dense model her token için tüm ağırlıkları kullanır. MoE (ör. Gemma 4 26B-A4B) çok parametreye sahiptir ama her token'da sadece bir kısmını (4B) çalıştırır: hızlıdır, ama yine de **tamamı belleğe sığmak zorundadır**.

**Çok kipli (multimodal) / VLM.** Görsel + metin girdisi alabilen model. 2026'nın güncel açık modelleri (Gemma 4, Qwen 3.5) zaten multimodal. Bu yüzden **tek bir model** hem sohbet hem yemek tanıma yapabilir.

**Yapılandırılmış çıktı (structured output).** Modelden serbest metin yerine bir JSON şemasına uyan çıktı istemek. Ollama'da `format=<json-schema>` parametresiyle yapılır. Yemek tanımada bu kritik: backend `detected_items` listesini kesin bir formatta bekliyor.

**Thinking (düşünme) modu.** Yeni modeller cevap vermeden önce uzun bir iç akıl yürütme yapabilir. Daha doğru olabilir ama çok yavaşlatır. Sohbette kapalı (`think=false`) kullanacağız.

**Halüsinasyon ve sayılar.** LLM'ler kalori ve makro uydurmaya yatkındır. Bu yüzden mimaride modele **sadece ne gördüğünü ve kaç gram olduğunu** sorduracağız. Kalori, protein, karbonhidrat ve yağı deterministik bir besin tablosundan hesaplayacağız. Bu, jüriye anlatılacak en önemli tasarım kararı.

---

## 2. Donanım ve model seçimi

**Donanım:** Apple M4, 24 GB unified memory, ~758 GB boş disk.

| Aday | Boyut (Q4) | Görsel | Türkçe | 24 GB M4 için yorum |
| :--- | :--- | :---: | :--- | :--- |
| **gemma4:12b** ✅ | ~8 GB | Var | Gemma ailesi TurkBench'te açık modeller arasında en üstte | Rahat sığar, ~12–15 tok/s. Hem sohbet hem görsel için tek model. |
| qwen3.5:9b | ~6.6 GB | Var | Qwen ailesi Türkçe'de Gemma'nın gerisinde | Yemek porsiyon tahmininde ölçülmüş en iyi açık modellerden. Görsel için yedek aday. |
| gemma4:26b (MoE) | 16–19 GB | Var | Çok iyi | Hızlı ama 24 GB'ta GPU sınırını zorlar, sistem swap'a düşer. Önermiyorum. |
| gemma4:e4b | ~6.6 GB (MLX 9.5) | Var | İyi | Daha hızlı ama daha zayıf. Demo makinesi zayıfsa yedek. |

**Karar:** Varsayılan model **`gemma4:12b`**. Sohbet ve yemek tanıma için tek model, bellekte tek kopya. Model adı `.env` ile değiştirilebilir olacak; Bölüm 5.6'daki ölçüm betiğiyle `qwen3.5:9b` ile karşılaştırıp tezde sonuç tablosu olarak sunacağız.

**Neden Ollama?** Mac'te kurulumu en kolay araç, OpenAI benzeri bir HTTP API sunar (`localhost:11434`), Apple Silicon'da MLX tabanlı motorla çalışır, JSON şema ile yapılandırılmış çıktı ve görsel girdi destekler. Alternatifler (LM Studio, MLX-LM, llama.cpp) daha fazla ayar ister, kazancı küçüktür.

---

## 3. Hedef mimari

```mermaid
flowchart LR
    Mobile["📱 Mobil"] --> Backend["⚙️ Backend :8000\n(guardrail, prompt, hafıza)"]
    Backend -->|"system_prompt + messages[]"| AIS["🤖 ai-service :8001\n(FastAPI, stateless)"]
    Backend -->|"image_base64"| AIS
    AIS -->|"HTTP"| Ollama["🦙 Ollama :11434\n(Mac'in kendisinde, GPU/Metal)"]
    AIS --> NDB[("📗 Besin tablosu\nnutrition_db.json\n(100 g başına değerler)")]
```

**Kilit nokta: Ollama Docker içinde DEĞİL, Mac'in kendisinde çalışır.** Docker Desktop Mac'te GPU'ya (Metal) erişemez; Ollama container içinde CPU'da çok yavaş çalışır. Bu yüzden:
- Ollama: Mac'te uygulama olarak kurulur.
- ai-service yerelde çalışırken `OLLAMA_HOST=http://localhost:11434`, Docker içinde çalışırken `http://host.docker.internal:11434` kullanır.

**Sorumluluk dağılımı (değişmiyor):** Backend sistem prompt'unu, kullanıcı profilini, son 10 mesajı ve tıbbi guardrail'i yönetir. ai-service veritabanına bağlanmaz, durum tutmaz; sadece modeli çalıştırır, çıktıyı doğrular ve doğru JSON'u döner.

### 3.1 Sohbet akışı (`POST /api/v1/llm/chat`)
1. Backend'den gelen `system_prompt` + `messages[]` alınır (yoksa eski `prompt` alanına düşülür).
2. Hafif ikinci savunma katmanı: yanıtta ilaç dozu / teşhis kalıbı varsa `safety_flag=true`.
3. Ollama'ya `[{"role":"system",...}, *messages]`, `options={temperature, num_predict}`, `think=false` ile gönderilir.
4. Yanıt `{text, model, safety_flag, suggested_meal}` olarak döner. `suggested_meal` ilk sürümde `null`; sonra opsiyonel olarak eklenir (Bölüm 5.7).

### 3.2 Yemek tanıma akışı (`POST /api/v1/cv/detect`)
1. Base64 görsel çözülür, Pillow ile doğrulanır, uzun kenarı ~1024 px'e küçültülür (hız + bellek).
2. Ollama'ya görsel + Türkçe talimat + JSON şeması gönderilir. Model sadece şunu döner: `[{food_name, estimated_grams, confidence}]`.
3. Her yemek adı besin tablosunda eşleştirilir (Türkçe aksan duyarsız, eş anlamlılar listesiyle). Kalori/makro = (100 g değeri × gram / 100).
4. Eşleşmeyen yemek için modelden 100 g başına tahmini değerler istenir ve kaynak `"llm_estimate"` olarak işaretlenir (tezde şeffaflık).
5. Yanıt: `{detected_items: [{food_name, estimated_grams, confidence, calories, protein, carbs, fat, fiber, allergens}]}`.

---

## 4. Başarı ölçütü (işi "bitti" saymak için)

- `docker compose up` + Mac'te Ollama açıkken, mobil uygulamadan sohbet mesajı gerçek modelden Türkçe yanıt alıyor.
- Tabak fotoğrafı gerçek tespit + gram + kalori döndürüyor.
- Backend testleri (12/12) hâlâ geçiyor; ai-service için yeni testler geçiyor (Ollama mock'lanarak).
- `eval/` betiği 20–30 fotoğraflık küçük test setinde tanıma ve gram hatasını ölçüp tablo üretiyor (tez bölümü için).
- Gemini bağımlılığı kaldırılmış veya isteğe bağlı yedeğe dönüştürülmüş.

---

## 5. Uygulama adımları (Claude Code için)

> Kurallar: `AGENTS.md`'ye uy. `git push` yapma, sadece yerel commit at. Commit formatı `feat(ai): ...`. Her adım sonunda testleri çalıştır. Backend koduna dokunma; sözleşme `backend/README.md` Bölüm 4'te.

### 5.1 Ollama kurulumu (Eren elle yapar, Claude yönlendirir)
```bash
brew install ollama          # veya https://ollama.com/download adresinden Mac uygulaması
ollama serve                 # uygulama kurulduysa zaten arka planda çalışır
ollama pull gemma4:12b
ollama pull qwen3.5:9b       # karşılaştırma için (opsiyonel)
ollama run gemma4:12b "Merhaba, kendini Türkçe tanıt."
curl http://localhost:11434/api/tags
```
Kontrol: `ollama ps` modelin GPU'da (`100% GPU`) çalıştığını göstermeli.

### 5.2 Yapılandırma
- `ai-service/requirements.txt`: `ollama` paketini ekle, `google-genai`'yi kaldır (veya opsiyonel bırak).
- `ai-service/.env.example`:
  ```env
  PORT=8001
  OLLAMA_HOST=http://localhost:11434
  LLM_MODEL=gemma4:12b
  VISION_MODEL=gemma4:12b
  LLM_TEMPERATURE=0.4
  LLM_MAX_TOKENS=512
  OLLAMA_KEEP_ALIVE=30m
  REQUEST_TIMEOUT_SECONDS=55
  ```
- `ai-service/config.py` (yeni): pydantic-settings ile bu değerleri okuyan `Settings`.

### 5.3 Ollama istemcisi
- `ai-service/llm/ollama_client.py`: `ollama.AsyncClient(host=...)` sarmalayıcı. `chat(messages, options, format=None, images=None)`, `is_ready()` (model listesinde var mı), zaman aşımı ve anlaşılır hata sınıfı (`LLMUnavailableError`).

### 5.4 Sohbet endpoint'i
- `server.py` içindeki `ChatbotRequest`'i backend sözleşmesine genişlet: `request_id, session_id, user_id, system_prompt, messages, prompt, user_context, safety, options` (hepsi opsiyonel, `prompt` veya `messages`'tan biri zorunlu).
- `chatbot/service.py`: Bölüm 3.1'deki akış. `system_prompt` yoksa mevcut `DIETARY_SYSTEM_INSTRUCTION`'ı kullan.
- Ollama kapalıysa HTTP 503 dön (backend bunu yakalayıp kendi fallback'ine geçiyor).

### 5.5 Yemek tanıma
- `cv_engine/image_utils.py`: base64 → Pillow, format/boyut doğrulama, küçültme, JPEG'e çevirme.
- `cv_engine/prompts.py`: Türkçe talimat. "Sadece görünen yiyecekleri listele, Türk mutfağı isimlerini kullan, tabak ve çatal boyutunu ölçek olarak kullanarak gram tahmin et, emin değilsen confidence düşük ver."
- `cv_engine/nutrition_db.json`: 100 g başına `calories, protein, carbs, fat, fiber, allergens`, `aliases` listesi. En az 60–80 yaygın Türk yemeğiyle başla (pilav, mercimek çorbası, kuru fasulye, menemen, köfte, tavuk sote, cacık, ayran, simit, beyaz peynir, zeytin, yumurta, salata türleri...). Kaynak alanı ekle (`"source": "TürKomp"` veya `"USDA"`); değerleri bu kaynaklardan al, uydurma.
- `cv_engine/detector.py`: sahte veriyi kaldır; Bölüm 3.2 akışı. `meal_type` ipucu olarak prompt'a eklenir.

### 5.6 Testler ve ölçüm
- `ai-service/tests/`: Ollama istemcisini mock'layarak sohbet sözleşmesi, 503 davranışı, görsel doğrulama, besin eşleştirme (aksan duyarsızlık dahil) ve gram ölçekleme testleri. pytest + httpx `TestClient`.
- `ai-service/eval/`: `images/` + `labels.json` (Eren'in kendi çektiği 20–30 tabak fotoğrafı, gerçek gramajlar tartıyla ölçülür). `run_eval.py --model gemma4:12b`: her model için yemek tanıma F1, ortalama mutlak gram hatası, ortalama yanıt süresi. Çıktıyı markdown tablo olarak yazar.
- `.github/workflows/ci.yml`'a ai-service testlerini ekle (Ollama gerektirmeyen testler).

### 5.7 (Opsiyonel) `suggested_meal`
Sohbet yanıtından sonra ikinci, kısa bir yapılandırılmış çağrı: "Bu yanıtta somut bir öğün önerisi var mı? Varsa şu şemaya göre döndür." Mobil bu kartı zaten gösterebiliyor.

### 5.8 Docker ve dokümantasyon
- `docker-compose.yml` → `ai-service` ortamına `OLLAMA_HOST: http://host.docker.internal:11434`, `LLM_MODEL`, `VISION_MODEL` ekle; `GEMINI_API_KEY`'i kaldır. `extra_hosts: ["host.docker.internal:host-gateway"]` ekle.
- `ai-service/README.md` (yeni): kurulum, model seçimi gerekçesi, endpoint'ler, ölçüm nasıl çalıştırılır.
- `docs/obsidian/00-Ana-Giris.md`: bu belgeye link ekle; ekip rollerini README ile tutarlı hale getir (Eren = AI, Ali Eren = Backend).

### 5.9 Uçtan uca doğrulama
1. Mac'te Ollama açık, `ollama ps` boş da olsa servis çalışıyor.
2. `cd ai-service && uvicorn server:app --port 8001` → `curl localhost:8001/health`.
3. `cd backend && uvicorn app.main:app --port 8000` → `GET /api/v1/health` içinde `"ai_service_reachable": true`.
4. Swagger'dan `POST /api/v1/chat/message` ve `POST /api/v1/nutrition/analyze-photo` dene.
5. Backend'de `AI_MOCK_FALLBACK=false` yaparak gerçek hataların 503 döndüğünü gör.

---

## 6. Riskler ve çözümler

| Risk | Çözüm |
| :--- | :--- |
| İlk istek çok yavaş (model belleğe yükleniyor) | `keep_alive=30m`; ai-service açılışında modeli bir kez ısıt (warm-up). |
| Görsel analiz 60 sn'yi aşar | Görseli 1024 px'e küçült; gerekirse `VISION_MODEL=gemma4:e4b`. |
| Model JSON dışına çıkar | `format=<json-schema>` + pydantic doğrulama + bir kez tekrar dene. |
| Uydurma kalori | Kalori her zaman tablodan; LLM tahmini sadece eşleşmeyen yemekte ve etiketli. |
| Demo günü başka makine | Model adı `.env`'de; daha küçük model ile aynı kod çalışır. |

---

## Kaynaklar
- [Ollama gemma4 model sayfası](https://ollama.com/library/gemma4)
- [Ollama qwen3.5:9b model sayfası](https://ollama.com/library/qwen3.5:9b)
- [TurkBench: Türkçe LLM değerlendirmesi (2026)](https://arxiv.org/html/2601.07020v2)
- [Açık VLM'lerin yemek tanıma ve porsiyon tahmini karşılaştırması (Nutrients, 2026)](https://pmc.ncbi.nlm.nih.gov/articles/PMC13764829)
- [Mac için RAM seviyesine göre yerel LLM rehberi (2026)](https://insiderllm.com/guides/best-local-llms-mac-2026/)
