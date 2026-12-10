---
title: "Klinik Hesaplama Motoru, Mobil Uyumlu Web Test Konsolu ve Xcode USB iOS Rehberi"
date: 2026-12-10
tags:
  - bitirme-projesi
  - diet-ai
  - klinik-hesaplama
  - web-app
  - ios-xcode
  - ollama
  - cloudflared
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

---

## 4. PostgreSQL Öğün Kaydı, Önbellekli Besin Arama & Barkod/QR Uçları

Tüm günlük öğün takibi, besin arama ve barkod/QR çözümleri FastAPI + PostgreSQL (`MealLog` & `MealFoodItem`) üzerinde kalıcı ve önbellekli olarak çalışır:

| Uç Nokta | Yetki | Açıklama |
|---|---|---|
| `POST /api/v1/nutrition/meals` | Bearer JWT | `MealLog` + `MealFoodItem` satırlarını PostgreSQL'e kaydeder (`201 Created`). |
| `GET /api/v1/nutrition/meals/today` | Bearer JWT | Oturum açan kullanıcının bugünkü (UTC) öğünlerini en yeniden eskiye ve günlük makro toplamlarıyla (`totals`) döndürür. |
| `DELETE /api/v1/nutrition/meals/{meal_id}` | Bearer JWT | Yalnızca kullanıcıya ait öğün kaydını siler (`{"deleted": true, "id": ...}`); başkasına ait veya bulunmayan kayıtta `404` döner. |
| `GET /api/v1/nutrition/search?q=...&limit=10` | Açık | Önce ~50 yaygın Türk besininden oluşan Türkçe-normalleştirilmiş yerel katalogda arar; sonuç `< limit` ise Open Food Facts arama API'sini `5s` zaman aşımı ve **1 saat bellek içi TTL önbellek** ile sorgular. |
| `GET /api/v1/nutrition/barcode/{code}` | Açık | EAN-13 / EAN-8 / UPC barkodlarını Türk kataloğu + önbellekli Open Food Facts v2 üzerinden çözer. |
| `POST /api/v1/nutrition/scan-code` | Açık | Sayısal barkod, GS1 Digital Link QR URL'leri (`/01/<GTIN>`) ve yapılandırılmış JSON QR besin yüklerini destekler. |
| `POST /api/v1/chat/message` & `/stream` | Opsiyonel JWT | LLM somut bir öğün önerdiğinde `[SUGGESTED_MEAL]{...}[/SUGGESTED_MEAL]` etiketini görünür metinden/akıştan ayıklayıp `suggestedMeal` alanında (SSE'de `done` olayında) döndürür. |

---

## 5. AI Görüntü Analizi: Tabak Adı (`plateName`) + Tahmini İçindekiler (`ingredients`)

`ai-service/cv_engine/detector.py` ve `POST /api/v1/nutrition/analyze-photo` yanıtı artık tabak adını ana yemeklerden ve bileşen gramajlarından ayırır:

- **`plateName`**: Tüm tabağı veya paketli ürünü özetleyen 2–4 kelimelik Türkçe başlık (ör. `"Yoğurtlu Mantı"`, `"Türk Kahvaltı Tabağı"`, `"Hazır Noodle (75g)"`). Vision modeli boş bırakırsa öğelerden otomatik sentezlenir.
- **`detectedFoods[].ingredients`**: Her ana yemek için `[{ "name", "grams", "calories" }]` tahmini bileşen dökümü.
- **`DEFAULT_DISH_INGREDIENTS` Yedeği**: Vision LLM bileşenleri boş bırakırsa 16+ yaygın yemek (`manti`, `menemen`, `iskender`, `doner`, `kofte`, `hazir noodle`, `noodle`, `lahmacun`, `pide`, `tost`, `hamburger`, `pizza`, `kahvalti`, `salata`, `corba`, `kuru fasulye`) için toplamı `estimated_grams` değerine eşit gramaj ve orantılı kalori dağılımı sentezlenir.

```json
{
  "plateName": "Yoğurtlu Mantı",
  "detectedFoods": [
    {
      "id": "f-1",
      "foodName": "Mantı",
      "portionGrams": 250.0,
      "confidenceScore": 0.92,
      "nutrition": { "calories": 438.0, "proteinGrams": 16.3, "carbsGrams": 57.5, "fatGrams": 15.5, "fiberGrams": 3.0 },
      "allergens": ["gluten", "lactose"],
      "ingredients": [
        { "name": "Hamur & Kıyma", "grams": 155.0, "calories": 316.1 },
        { "name": "Sarımsaklı Yoğurt", "grams": 70.0, "calories": 44.2 },
        { "name": "Salçalı Tereyağı Sosu", "grams": 25.0, "calories": 77.7 }
      ]
    }
  ]
}
```

---

## 6. Bitirme Jürisi için 4G/5G HTTPS Demosu: Cloudflare Quick Tunnel (`cloudflared`)

Üniversite Wi-Fi ağlarında cihazlar arası yerel erişim (AP Isolation) kapalıysa veya iPhone'dan 4G/5G mobil veri üzerinden doğrudan laptop'taki FastAPI + LM Studio/Ollama + PostgreSQL + MongoDB yığınına güvenli **HTTPS** ile bağlanmak için Cloudflare Quick Tunnel kullanılabilir:

1. **Kurulum (Mac — Homebrew):**
   ```bash
   brew install cloudflared
   ```
2. **Backend + AI + DB çalışırken hızlı HTTPS tüneli açın (hesap gerektirmez):**
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
3. Terminalde üretilen geçici HTTPS adresini (`https://<random-slug>.trycloudflare.com`) kullanın:
   - **Mobil Tarayıcı / Web Test Konsolu:** `https://<random-slug>.trycloudflare.com/app`
   - **OpenAPI / Swagger:** `https://<random-slug>.trycloudflare.com/api/v1/docs`
   - **iOS / Expo Mobil Uygulama (`mobile/.env`):**
     ```env
     EXPO_PUBLIC_API_URL=https://<random-slug>.trycloudflare.com/api/v1
     EXPO_PUBLIC_API_BASE_URL=https://<random-slug>.trycloudflare.com/api/v1
     EXPO_PUBLIC_USE_MOCK_DATA=false
     ```
4. **Güvenlik ve Jüri Notu:** Tünel yalnızca terminal açıkken aktiftir; HTTPS sertifikası otomatik sağlanır (iOS ATS / Safari kamera izinleri ek ayar gerektirmeden çalışır). Demo bitiminde `Ctrl+C` ile tüneli kapatın.
