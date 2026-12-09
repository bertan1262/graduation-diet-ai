# 🌐 DietAI — Mobile-Matched Web App & Live QA Console (`/web`)

A Vite + React + TypeScript + Tailwind CSS web application & installable iPhone PWA that mirrors the `/mobile` app's Emerald (`#10B981`) / OLED Dark (`#0B0F19`) theme and 5-tab layout (`Özet`, `Plan`, `Kamera`, `Danışman`, `Profil`), wired 100% live to every FastAPI `/api/v1/*` endpoint.

## Features
- **📊 Özet (`Dashboard`):** Live `/health` (Backend/DB/AI) status pill, daily calorie ring, macro progress bars, clinical metrics snapshot, hydration tracker (`weight × 35 ml`), and meal diary.
- **🥗 Plan (`Exchanges & Meal Plan`):** 7-day meal plan (`GET /nutrition/meal-plan`) + full `diet_app` Exchange & 6-Slot Distribution Studio (`GET /nutrition/foods`, `POST /nutrition/calculate-exchanges`, `POST /nutrition/distribute-meals` with SVG donut charts, 6-risk warnings, and `POST /chat/polish-menu` AI Turkish menu generator).
- **📸 Kamera (`Smart Scanner`):** Native iPhone camera capture (`capture="environment"`) or file upload → Base64 compression → `POST /nutrition/analyze-photo`.
- **💬 Danışman (`AI Dietitian Chat`):** Live chat (`POST /chat/message`), MongoDB history (`GET/DELETE /chat/history`), medical guardrail quick-test chips, free-text profile extraction (`POST /chat/extract-profile`), and interactive inline 4-stage plan workflow cards.
- **👤 Profil (`Auth & Clinical Calculator`):** Register/Login/JWT Refresh (`/auth/*`), PostgreSQL profile sync (`/users/me/profile`), and Dual-Card Anthropometrics Calculator (Current vs. Ideal/Adjusted Weight, Practical BMR, 6 Clinical Risks/Deficiencies).
- **Live API Inspector Drawer:** Inspect HTTP method, status, `X-Request-ID`, `X-Process-Time-Ms`, and raw JSON payloads for every request.

## Run Locally
```bash
cd web
npm install

# Development server (proxies /api -> http://localhost:8000):
npm run dev

# Production build (automatically served by FastAPI at http://localhost:8000/app):
npm run build
```
