# 🥗 DietAI — Yapay Zekâ Destekli Diyet ve Beslenme Yönetim Sistemi
> **Graduation Project / Bitirme Projesi**  
> *Akıllı telefon kamerasıyla yemek tanıma, porsiyon tahmini, kişiselleştirilmiş diyet planlama ve etik güvenlik sınırlı yapay zekâ danışmanı.*

---

## 👥 Ekip Kadrosu ve Sorumluluk Dağılımı

| Mühendis | Rol | Birincil Dizin | Temel Teknolojiler | Sorumluluk Alanı |
| :--- | :--- | :--- | :--- | :--- |
| **Bertan Beyal** | Mobil & Ön Yüz (Frontend) | [`/mobile`](mobile/README.md) | React Native, Expo, TypeScript | Hem iOS hem Android uyumlu mobil istemci, akıllı kamera vizörü, Expo Go testleri, diyet paneli ve kullanıcı deneyimi. |
| **Ali Eren Özer** | Arka Yüz (Backend) & Veritabanı | [`/backend`](backend/README.md) | FastAPI, PostgreSQL, MongoDB, SQLAlchemy | RESTful API mimarisi, çoklu veritabanı katmanı, JWT kimlik doğrulama, BMR/TDEE hesaplayıcı, sohbet belleği ve AI ara katmanı. |
| **Eren Torman** | Yapay Zekâ (AI / CV & LLM) | `/ai-service` | Python, OpenCV, Yerel LLM | Görüntüden yemek ve porsiyon tahmini, yerel diyetisyen dil modeli servisi ve yapay zekâ çıkarım katmanı. |

> **Detaylı Teknik Rehberler:**
> * ⚙️ **Backend, API Uç Noktaları ve AI Sözleşmeleri:** [`backend/README.md`](backend/README.md)
> * 🤖 **AI & CV Servisi (LM Studio / Ollama / Harici API):** [`ai-service/README.md`](ai-service/README.md)
> * 🌐 **Mobil Uyumlu Web Test Uygulaması (`/app`):** [`web/README.md`](web/README.md)
> * 📱 **Mobil Mimari ve Ekran Rehberi:** [`mobile/README.md`](mobile/README.md)
> * 📚 **Proje Dokümantasyon Merkezi:** [`docs/obsidian/00-Ana-Giris.md`](docs/obsidian/00-Ana-Giris.md) | **Klinik Motor & Xcode iOS Rehberi:** [`docs/obsidian/09-Klinik-Hesaplama-Web-Test-ve-Xcode-iOS-Rehberi.md`](docs/obsidian/09-Klinik-Hesaplama-Web-Test-ve-Xcode-iOS-Rehberi.md)

---

## 🏛️ Sistem Mimarisi (Genel Bakış)

Uygulama, cep telefonunda çalışan mobil istemci ile sunucu tarafındaki FastAPI arka yüzü, PostgreSQL + MongoDB veritabanları ve yerel yapay zekâ servisinin haberleştiği **İstemci - Sunucu (Client-Server)** mimarisine sahiptir:

```mermaid
flowchart LR
    Mobile["📱 Mobil İstemci\n(/mobile — Native iOS/Android)"] <--> Backend["⚙️ FastAPI Backend\n(/backend :8000)"]
    Web["🌐 Mobil Uyumlu Web / PWA\n(/web -> /app)"] <--> Backend
    Backend <--> PG[("🐘 PostgreSQL 16\nKullanıcı & Profil")]
    Backend <--> Mongo[("🍃 MongoDB 7.0\nSohbet Geçmişi")]
    Backend <--> AI["🤖 AI & CV Servisi\n(/ai-service :8001)"]
    AI <--> LLM["🧠 LM Studio / Ollama /\nHarici OpenAI-Uyumlu API"]
```

*(Uçtan uca teknik akışlar ve JSON sözleşmeleri için [`backend/README.md`](backend/README.md) dosyasına bakınız).*

---

## 🚀 Hızlı Kurulum ve Çalıştırma

### 1. Tek Komutla Tüm Altyapıyı Başlatma (Docker Compose İle)
Önce web arayüzünü derleyin (`cd web && npm install && npm run build`) ve isteğe bağlı olarak proje köküne `.env` dosyası oluşturup LLM adresinizi yazın (boş bırakırsanız varsayılan olarak Mac üzerindeki **LM Studio** `http://host.docker.internal:1234/v1` kullanılır):

```env
# Örnek .env (LM Studio, Ollama, OpenRouter veya Gemini OpenAI-uyumlu uç nokta)
BASE_API_URL=http://host.docker.internal:1234/v1
API_KEY=
CHAT_MODEL=auto
VISION_MODEL=auto
```

Ardından tüm servisleri tek komutla başlatın:
```bash
docker compose up --build
```
* **PostgreSQL:** `localhost:5432`
* **MongoDB:** `localhost:27017`
* **Mobil Uyumlu Web Uygulaması & Klinik Test Konsolu:** `http://localhost:8000/app` *(iPhone Safari aynı Wi-Fi: `http://<MAC_LAN_IP>:8000/app`)*
* **Backend API & Swagger:** `http://localhost:8000/api/v1/docs`
* **AI Servisi Sağlık Kontrolü:** `http://localhost:8001/health`

Kapatmak için: `docker compose down`

### 2. Modülleri Ayrı Ayrı Çalıştırma
* **Web Uygulaması (`/web`):** `cd web && npm install && npm run build` (geliştirme için `npm run dev`, detaylar: [`web/README.md`](web/README.md))
* **Backend (`/backend`):** `cd backend && pip install -r requirements.txt && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload` (detaylar: [`backend/README.md`](backend/README.md))
* **AI Servisi (`/ai-service`):** `cd ai-service && pip install -r requirements.txt && BASE_API_URL=http://127.0.0.1:1234/v1 uvicorn server:app --host 0.0.0.0 --port 8001 --reload` (detaylar: [`ai-service/README.md`](ai-service/README.md))
* **Mobil (`/mobile`):** Expo Go veya **Expo Go'suz Doğrudan Xcode USB iOS Kurulumu** (`npx expo prebuild --platform ios && open ios/DietAI.xcworkspace` — detaylar: [`mobile/README.md`](mobile/README.md) ve [`docs/obsidian/09-Klinik-Hesaplama-Web-Test-ve-Xcode-iOS-Rehberi.md`](docs/obsidian/09-Klinik-Hesaplama-Web-Test-ve-Xcode-iOS-Rehberi.md))

---

## 🌿 Ekip İçi Git & Dal (Branching) Kuralları

Depoda `main` dalı koruma altındadır. Değişiklikler özellik dallarında geliştirilip **Pull Request (PR)** ile `main` dalına birleştirilir:

```bash
git checkout main
git pull origin main
git checkout -b feat/yeni-ozellik
# ... geliştirme ve test ...
git add .
git commit -m "feat(modül): kısa açıklama"
git push origin feat/yeni-ozellik
```

---

## 🛡️ Etik ve Yasal Güvenlik Sınırları (Guardrails)

1. **Tıbbi Teşhis Yasağı:** Chatbot kesinlikle tıbbi tanı koyamaz ve ilaç/reçete öneremez.
2. **Güvenli Kalori Sınırı:** Sağlığı riske atan aşırı düşük kalorili şok diyetler tavsiye edilemez.
3. **Yasal Sorumluluk Reddi:** Mobil ekranda ve API yanıtlarında *"Tüm tahminler yapay zekâ modeli tarafından sunulmakta olup hekim veya klinik diyetisyen reçetesi yerine geçmez"* uyarısı zorunludur.
