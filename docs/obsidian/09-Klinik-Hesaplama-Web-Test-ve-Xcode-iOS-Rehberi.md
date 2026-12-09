---
title: "Klinik Hesaplama Motoru, Mobil Uyumlu Web Test Konsolu ve Xcode USB iOS Rehberi"
date: 2026-12-09
tags:
  - bitirme-projesi
  - diet-ai
  - klinik-hesaplama
  - web-app
  - ios-xcode
  - ollama
author: "Ali Eren Özer"
status: "aktif"
---

# 🩺 Klinik Hesaplama Motoru, Mobil Uyumlu Web Uygulaması ve Xcode USB iOS Rehberi

> Ana Dokümantasyon Merkezi: [[00-Ana-Giris]]  
> İlgili Belgeler: [[05-Sistem-Mimarisi-ve-Veri-Akisi]], [[04-Mobil-Gelistirici-Yapim-Plani-Bertan]], [[07-AI-Servisi-Plani]]

Bu belge, `diet_app` (DietAssist Pro) projesinden aktarılan klinik beslenme hesaplamalarını, yapay zekâ sohbet ve menü dönüştürücü yeteneklerini, mobil uygulama ile birebir uyumlu `/web` test konsolunu ve **Expo Go kullanmadan** iPhone'a doğrudan Xcode USB derlemesi ile laptop üzerindeki LLM ve veritabanlarına bağlanma adımlarını dokümante eder.

---

## 1. `diet_app` → `graduation-diet-ai` Klinik Hesaplama Yükseltmeleri

Backend `backend/app/services/calculations.py` ve `backend/app/services/exchanges.py` katmanlarına aktarılan klinik kurallar:

1. **BKİ ≥ 30 Obezite Eşiği:** `bmi >= 30.0` için Mifflin-St Jeor, `bmi < 30.0` için Revised Harris-Benedict (Roza & Shizgal, 1984).
2. **Yaşa Göre Hedef BKİ (65+ Dahil):** `≤24 → 21`, `25–34 → 22`, `35–44 → 23`, `45–54 → 24`, `55–64 → 25`, `65+ → 26`.
3. **Düzeltilmiş Ağırlık (Adjusted Body Weight — BKİ ≥ 30):**
   $$\text{Düzeltilmiş Kilo} = (\text{Güncel Kilo} - \text{İdeal Kilo}) \times 0.25 + \text{İdeal Kilo}$$
4. **Pratik BMH (Card 2):** Erkek `24 × 1.0 × ağırlık`, Kadın `24 × 0.95 × ağırlık` (obez bireylerde düzeltilmiş kilo, normal bireylerde ideal kilo üzerinden).
5. **Günlük Hidrasyon Hedefi:** $\text{Kilo (kg)} \times 35\text{ ml}$.
6. **6 Klinik Risk & Mikrobesin Eksikliği:** Diyabet, Kolesterol, Hipertansiyon + **B12, Demir ve Magnezyum eksikliği** uyarı motoru ve sistem prompt kuralları.
7. **Değişim Şablonları (1200–2200 kcal) & 6 Öğün Largest Remainder Dağıtımı:** 9 besin değişim grubunu `0.5` porsiyon adımlarıyla `Sabah, Ara 1, Öğle, Ara 2, Akşam, Ara 3` öğünlerine `0` artık bırakarak dağıtır (`POST /api/v1/nutrition/distribute-meals`).
8. **AI Sohbet & Türkçe Menü Dönüştürücü:**
   - Türkiye Besin Değişim Listesi karşılıkları ve `HESAPLAMA YASAĞI` kuralı `prompt_builder.py` içine eklendi.
   - `POST /api/v1/chat/polish-menu`: 6 öğünlük değişim matrisini porsiyon değiştirmeden doğal Türkçe yemek menüsüne çevirir (tek öğün yenileme destekli).
   - `POST /api/v1/chat/extract-profile`: Serbest Türkçe metinden antropometri ve klinik risk bilgilerini çıkarır.

---

## 2. Mobil Uygulama ile Birebir Uyumlu `/web` Test Konsolu

`/web` (Vite + React + TypeScript + Tailwind CSS), `/mobile` uygulamasının Emerald `#10B981` / OLED Dark `#0B0F19` tasarım sistemini ve 5 sekmeli alt barını (`Özet`, `Plan`, `Kamera`, `Danışman`, `Profil`) birebir yansıtır ve tüm canlı `/api/v1/*` uçlarına bağlanır.

### Çalıştırma
```bash
# 1. Veritabanlarını başlat (Docker)
docker compose up -d postgres mongodb

# 2. Yerel AI Servisini başlat (LM Studio VEYA Ollama — BASE_API_URL ile)
cd ai-service
# LM Studio için (varsayılan port 1234, yüklü modeli otomatik algılar):
BASE_API_URL=http://127.0.0.1:1234/v1 CHAT_MODEL=auto VISION_MODEL=auto uvicorn server:app --host 0.0.0.0 --port 8001
# Ollama kullanmak isterseniz sadece adresi değiştirin:
# BASE_API_URL=http://127.0.0.1:11434/v1 CHAT_MODEL=qwen2.5:7b-instruct-q4_K_M VISION_MODEL=qwen3.5:4b uvicorn server:app --host 0.0.0.0 --port 8001

# 3. Web arayüzünü derle (FastAPI /app üzerinden doğrudan sunar)
cd web && npm install && npm run build

# 4. FastAPI Backend'i tüm LAN arayüzlerinde başlat
cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- Tarayıcı / iPhone Safari: `http://<MAC_LAN_IP>:8000/app`
- Swagger UI: `http://<MAC_LAN_IP>:8000/api/v1/docs`

---

## 3. Expo Go Olmadan Doğrudan Xcode USB iOS Kurulumu (Laptop LLM + DB Bağlantılı)

`/mobile` klasörünün ekran ve dizin yapısı korunmuştur. Sadece `mobile/app.json` içine `ios.bundleIdentifier` ve `NSAllowsLocalNetworking: true` eklenmiştir.

### Ön Koşullar (Mac)
1. Mac App Store üzerinden **Xcode** uygulamasını kurun ve bir kez açıp lisansı onaylayın:
   ```bash
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   ```
2. **CocoaPods** kurun:
   ```bash
   brew install cocoapods
   ```

### Adım Adım USB Derleme ve Laptop'a Bağlanma
1. Mac'in yerel ağ IP'sini doğrulayın (`ipconfig getifaddr en0` — örn. `192.168.1.141`).
2. `mobile/.env` dosyasını oluşturun (`mobile/.env.example` dosyasından kopyalayarak):
   ```env
   EXPO_PUBLIC_API_URL=http://192.168.1.141:8000/api/v1
   EXPO_PUBLIC_API_BASE_URL=http://192.168.1.141:8000/api/v1
   EXPO_PUBLIC_USE_MOCK_DATA=false
   ```
3. Native iOS Xcode projesini üretin (yalnızca `/mobile/ios` klasörünü üretir, `/mobile/src` yapısına dokunmaz):
   ```bash
   cd mobile
   npx expo prebuild --platform ios
   ```
4. Xcode ile açın ve iPhone'unuzu USB ile bağlayın:
   ```bash
   open ios/DietAI.xcworkspace
   ```
5. Xcode içinde:
   - Sol menüden `DietAI` target → **Signing & Capabilities** → **Team** olarak kendi Apple ID'nizi seçin.
   - Üst cihaz listesinden USB ile bağlı iPhone'unuzu seçip **▶ Run** basın.
   - İlk kurulumda iPhone'da **Ayarlar → Genel → VPN ve Aygıt Yönetimi** altından geliştirici sertifikanıza güvenin.
6. iPhone ve Mac aynı Wi-Fi ağındayken uygulama Expo Go olmadan doğrudan laptop üzerindeki FastAPI (`:8000`), PostgreSQL (`:5432`), MongoDB (`:27017`) ve Ollama LLM (`:11434`) servislerine bağlanır.
