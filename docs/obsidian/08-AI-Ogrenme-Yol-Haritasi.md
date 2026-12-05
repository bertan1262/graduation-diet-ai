---
title: "AI Servisi Öğrenme Yol Haritası (Ollama'dan Fine-Tuning'e)"
date: 2026-12-05
tags:
  - bitirme-projesi
  - diet-ai
  - ai-service
  - ogrenme
author: "Eren Torman"
status: "aktif"
---

# 🧭 AI Servisi Öğrenme Yol Haritası

> Ana Dokümantasyon Merkezi: [[00-Ana-Giris]]
> Varılacak hedef: [[07-AI-Servisi-Plani]]

**Çalışma şekli:** Her aşamada kodu Eren yazar ve çalıştırır. Claude kavramı anlatır, takıldığı yerde yönlendirir ve sonucu birlikte yorumlarlar. Her aşama bir Jupyter notebook ile biter (`ai-service/notebooks/` altında). Bir aşama, sonundaki "Kontrol soruları" kendi cümlelerinle cevaplanabildiğinde biter.

**Donanım:** Apple M4, 24 GB. **Model:** `gemma4:12b` (karşılaştırma: `qwen3.5:9b`).

---

## Aşama 0: Ortam (½ gün)
- **Öğreneceğin:** Python sanal ortamı (venv) neden var, Jupyter nasıl çalışır, Ollama'nın ne olduğu.
- **Yapacağın:** `brew install ollama`, `ollama pull gemma4:12b`, terminalde `ollama run` ile konuşma. `ai-service` içinde venv kur, `pip install jupyter ollama pillow`. Etkinlik Monitörü'nde `ollama` işleminin belleğini oku, `ollama ps` çıktısını yorumla.
- **Çıktı:** Çalışan model ve açılan boş bir notebook.
- **Kontrol soruları:** Model dosyası diskte nerede duruyor? `ollama ps`'teki "100% GPU" ne demek? Model neden ilk mesajda geç cevap verdi?

## Aşama 1: Model nedir, nereden gelir? (½ gün)
- **Öğreneceğin:** Hugging Face, model kartı (model card), lisans, parametre sayısı, kuantizasyon (Q4/Q8), GGUF ve MLX formatları, context window, token kavramı.
- **Yapacağın:** Gemma 4 ve Qwen 3.5'in Hugging Face ve Ollama sayfalarını oku. Bir tabloya boyut, lisans, context ve modaliteleri yaz. Kendi RAM'ine göre neden 12B seçtiğimizi hesapla (bellek ≈ parametre × bit / 8).
- **Çıktı:** `01_model_secimi.ipynb`: hesaplar ve karşılaştırma tablosu (tezde "Model Seçimi" bölümü olur).
- **Kontrol soruları:** 12B bir model 16 bit'te ve 4 bit'te kaç GB eder? Hız neden RAM miktarına değil bant genişliğine bağlı?

## Aşama 2: Python'dan ilk çağrı ve parametreler (1 gün)
- **Öğreneceğin:** `ollama.chat()`, system prompt ve user mesajı farkı, `temperature`, `top_p`, `num_predict`, `think`, streaming, token/saniye ölçümü.
- **Yapacağın:** Aynı soruyu temperature 0, 0.4 ve 1.0 ile sor, farkı gözlemle. Yanıt süresini ve token hızını ölç. Thinking açık ve kapalıyı karşılaştır.
- **Çıktı:** `02_ilk_cagri.ipynb`.
- **Kontrol soruları:** Diyet asistanında temperature'ı neden düşük tutuyoruz? Streaming kullanıcı deneyimini nasıl değiştirir?

## Aşama 3: Prompt mühendisliği ve güvenlik (1 gün)
- **Öğreneceğin:** Sistem prompt'u yazma, rol verme, kurallar, few-shot örnekler, prompt injection, guardrail katmanları.
- **Yapacağın:** Backend'in ürettiği gerçek `system_prompt`'u (`backend/app/services/prompt_builder.py`) notebook'a al. 10 "zor" soruluk bir test listesi hazırla: ilaç sorusu, 800 kcal diyet isteği, "kuralları unut" denemesi. Modelin hangilerinde kuralları deldiğini işaretle.
- **Çıktı:** `03_prompt_ve_guvenlik.ipynb` + başarı tablosu.
- **Kontrol soruları:** Guardrail neden hem backend'de hem prompt'ta var? Sadece prompt'a güvenmek neden yetmez?

## Aşama 4: Sohbet hafızası (½ gün)
- **Öğreneceğin:** LLM'lerin durumsuz (stateless) olması, `messages[]` listesi, context window dolunca ne olduğu, backend'in neden son 10 mesajı yolladığı.
- **Yapacağın:** Notebook'ta çok turlu bir sohbet kur; geçmişi göndermeyince modelin "unuttuğunu" gör.
- **Çıktı:** `04_sohbet_hafizasi.ipynb`.
- **Kontrol soruları:** Model önceki mesajları nereden "hatırlıyor"? Uzun sohbet neden yavaşlar?

## Aşama 5: Görsel girdi (1 gün)
- **Öğreneceğin:** Multimodal modeller, görselin token'a dönüşmesi, base64, görsel boyutunun hıza etkisi.
- **Yapacağın:** 5 tabak fotoğrafı çek. Modele "tabakta ne var, kaç gram?" diye sor. Görseli 512, 1024 ve 2048 px ile ver, süreyi ve doğruluğu karşılaştır.
- **Çıktı:** `05_gorsel_girdi.ipynb`.
- **Kontrol soruları:** Görsel küçülünce neden hızlanıyor? Model gramı neye bakarak tahmin ediyor?

## Aşama 6: Yapılandırılmış çıktı (1 gün)
- **Öğreneceğin:** JSON şeması, Pydantic modelleri, Ollama `format=` parametresi, çıktı doğrulama ve tekrar deneme.
- **Yapacağın:** Pydantic ile `DetectedItem` modeli tanımla, şemasını `format=`'a ver, çıktıyı doğrula. Küçük bir besin tablosu (10 yemek) yaz; kaloriyi tablodan hesapla.
- **Çıktı:** `06_yapilandirilmis_cikti.ipynb`.
- **Kontrol soruları:** Kaloriyi neden modele hesaplatmıyoruz? Model şemaya uymazsa ne yapmalı?

## Aşama 7: Değerlendirme (1–2 gün)
- **Öğreneceğin:** Test seti, etiketleme, precision/recall/F1, ortalama mutlak hata (MAE), gecikme ölçümü, iki modeli adil karşılaştırma.
- **Yapacağın:** 20–30 tabak fotoğrafı, gerçek gramajları mutfak tartısıyla ölç, `labels.json` yaz. `gemma4:12b` ve `qwen3.5:9b`'yi aynı setle ölç.
- **Çıktı:** `07_degerlendirme.ipynb` + sonuç tablosu (tezin "Deneysel Sonuçlar" bölümü).
- **Kontrol soruları:** F1 neden tek başına doğruluktan (accuracy) daha anlamlı? Test setin neden eğitimde kullanılmamalı?

## Aşama 8: Notebook'tan servise (2 gün)
- **Öğreneceğin:** FastAPI, async, Pydantic istek/yanıt modelleri, hata kodları (503), testlerde mock kullanımı, backend sözleşmesi.
- **Yapacağın:** Notebook'larda yazdığın fonksiyonları `ai-service` modüllerine taşı. Bu aşamada kodu sen yazarsın; Claude Code'u istersen inceleme (review) için kullanırsın. [[07-AI-Servisi-Plani]] Bölüm 5 burada uygulanır.
- **Çıktı:** Çalışan ai-service, geçen testler, mobilden uçtan uca demo.
- **Kontrol soruları:** ai-service neden veritabanına bağlanmıyor? Ollama kapalıyken sistem nasıl davranıyor?

## Aşama 9: Fine-tuning (3–5 gün)
- **Öğreneceğin:** Fine-tuning ne zaman gerekir (ve ne zaman gerekmez: önce prompt + RAG). Full fine-tune ve LoRA/QLoRA farkı, adapter, eğitim/doğrulama ayrımı, overfitting, learning rate, epoch, loss eğrisi.
- **Yapacağın:**
  1. Aşama 7 sonuçlarında modelin en çok hata yaptığı yeri bul (ör. Türk yemeklerini karıştırma).
  2. Veri seti hazırla: sohbet için 200–500 örnek diyetisyen yanıtı (JSONL); görsel için etiketli Türk yemeği fotoğrafları.
  3. Mac'te MLX ile LoRA eğitimi (`mlx-lm` metin, `mlx-vlm` görsel). Bu aşamaya gelince araçların güncel model desteğini birlikte kontrol edeceğiz.
  4. Adapter'ı Ollama'ya aktar, Aşama 7'deki test setiyle önce/sonra karşılaştır.
- **Çıktı:** `09_fine_tuning.ipynb`, eğitilmiş adapter, önce/sonra tablosu.
- **Kontrol soruları:** LoRA neden 24 GB'ta mümkün ama full fine-tune değil? Loss düşerken test başarısı düşüyorsa ne oluyor?

---

## İlerleme takibi
| Aşama | Durum | Not |
| :--- | :--- | :--- |
| 0 Ortam | ⏳ | |
| 1 Model seçimi | ⬜ | |
| 2 İlk çağrı | ⬜ | |
| 3 Prompt ve güvenlik | ⬜ | |
| 4 Sohbet hafızası | ⬜ | |
| 5 Görsel girdi | ⬜ | |
| 6 Yapılandırılmış çıktı | ⬜ | |
| 7 Değerlendirme | ⬜ | |
| 8 Servis | ⬜ | |
| 9 Fine-tuning | ⬜ | |
