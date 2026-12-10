# Comprehensive Multi-Agent Full-Stack Audit Report — `graduation-diet-ai` (Post-`c337fcb`)

- **Audit Date:** 2026-12-10
- **Repository Root:** `C:\Users\berta\OneDrive\Masaüstü\bitirme projesi\graduation-diet-ai`
- **Commit Baseline:** `c337fcb` (`main`) + local uncommitted edits in `ai-service/cv_engine/detector.py` (+31/-3) and `docker-compose.yml` (+2)
- **Mode:** Investigation & Non-Destructive Testing Only (0 application source files modified)

---

## 1. Executive Summary & Health Scorecard

Post-`c337fcb`, `graduation-diet-ai` delivers major functional upgrades across the stack: `plate_name` + per-dish `ingredients` breakdown, PostgreSQL meal CRUD (`POST/GET/DELETE /nutrition/meals`), cached `/nutrition/search`, `[SUGGESTED_MEAL]` extraction in chat, JWT `AuthCard`, `ClinicalSummaryCard`, and zero-dependency SVG `AppIcon` components. TypeScript builds/lints on `web` and `mobile` are clean, `docs/openapi.json` matches `app.openapi()` 100%, and `backend` passes all 23 tests when `AI_MOCK_FALLBACK=true`.

However, the audit identified **critical security/infrastructure exposures** (`SEC-01`, `INFRA-01`) and **high-severity functional/AI/contract bugs** introduced or remaining in `c337fcb`: multi-item `MealLog` custom names are lost on `GET /nutrition/meals/today` (`BACK-01`), `detector.py` rejects float `estimated_grams` (`AI-01`) and suffers `is_zero_drink`/`_tabloda_bul` substring collisions (`AI-02`), `ai-service` lacks auth/guardrails (`SEC-02`, `AI-SEC-01`), both `web` and `mobile` SSE streams skip 401 token refresh (`FE-01`, `MOB-01`), and `web` `searchFoods` + `mobile` `session_id` / `/chat/history` `suggestedMeal` contracts have integration gaps.

| Module | Stability | Security Posture | Readiness Score | Key Highlights (Post-`c337fcb`) |
| :--- | :--- | :--- | :---: | :--- |
| **`backend/`** | Good (`23/23` pass with `AI_MOCK_FALLBACK=true`; `3` fail on default `.env`) | **Weak** (default `SECRET_KEY`, no rate limit, no refresh revocation, guest BOLA) | **6.5 / 10** | Clinical math & `openapi.json` parity are solid; `MealLog` lacks `name` column (`BACK-01`); `barcode_service.py` caches are unbounded and negative-cache failed searches (`SEC-03`). |
| **`ai-service/`** | Moderate (compiles/imports OK; `:8001` & LM Studio `:1234` `google/gemma-4-e4b` online) | **Critical** (`ChatMessage.role` accepts `"system"`, `safety_flag` hardcoded `False`, no auth/payload limits) | **5.0 / 10** | `plate_name` & `ingredients` work well, but `_Yemek.estimated_grams: int` rejects floats (`AI-01`), `et`/`su`/`badem` substring bugs (`AI-02`), and split-chunk `<think>` leaks (`AI-03`) remain. |
| **`web/`** | Good (`tsc` & `vite build` pass cleanly; `0` npm vulns) | Moderate (`localStorage` JWT + modifiable `api_base_url`) | **7.5 / 10** | `streamChatMessage` skips 401 refresh & trailing buffer flush (`FE-01`, `FE-02`); `loggedSuggestedIds` resets on tab switch (`FE-06`); `searchFoods` is unwired (`FE-07`); a11y gaps (`FE-03`–`FE-05`). |
| **`mobile/`** | Good (`tsc --noEmit` & `expo lint` pass cleanly) | Moderate (`1` critical / `3` high npm vulns; missing Android `package`/cleartext) | **7.0 / 10** | New `AuthCard`, `ClinicalSummaryCard`, `IngredientsBreakdownBox`, `AppIcon` are well structured; XHR SSE skips 401 refresh (`MOB-01`), concurrent refresh race (`MOB-02`), clinical formula drift (`MOB-05`). |
| **`infra/`** | Moderate | **Critical** (no `.dockerignore` copying `.env` into images; unauth MongoDB `:27017`; `root` containers) | **4.0 / 10** | `docker-compose.yml` exposes `5432`/`27017`/`8001`, hardcodes `POSTGRES_PASSWORD`, lacks healthchecks; CI skips `pytest`, `web` build, and security scans. |

---

## 2. Skills & Agent Contribution Matrix

Every agent queried `C:\Users\berta\.gemini\config\local-skills-index.json` and read the top matching `SKILL.md` files before auditing.

| Agent | Specialist Role | Local Skills / Guides Loaded | Scope Verified |
| :--- | :--- | :--- | :--- |
| **Agent 1** | Backend, Database, Meal CRUD & Clinical Math Auditor | `agency-backend-architect`, `agency-ai-generated-code-auditor`, `api-security-testing` | `backend/app/*`, `backend/tests/*` (23 tests), `docs/openapi.json` |
| **Agent 2** | AI, Vision (`plate_name`/`ingredients`) & Guardrails Auditor | `agency-ai-generated-code-auditor`, `api-security-testing` | `ai-service/server.py`, `llm_client.py`, `cv_engine/detector.py` (+ local diff), `chatbot/guardrails.py` |
| **Agent 3** | Web Frontend & Modern Web Standards Auditor | `a11y-debugging`, `agency-frontend-developer` + **Modern Web Guidance CLI** (`dialog`, `accessibility`, `forms`, `form-factor-adaptation`) | `web/src/*`, `index.html`, `index.css`, `public/manifest.webmanifest`, `tsconfig.json` |
| **Agent 4** | Mobile React Native Auditor | `agency-mobile-app-builder`, `animate-expo` | `mobile/App.tsx`, `app.json`, `mobile/src/*` (all new `c337fcb` screens/components) |
| **Agent 5** | Application Security, Secrets & DevOps Auditor | `security-audit`, `owasp-top-10-testing`, `api-security-testing` | Cross-repo OWASP Top 10, `.env`/`.gitignore`/`.dockerignore`, `docker-compose.yml` (+ local diff), `Dockerfiles`, `.github/workflows/ci.yml`, `npm audit`, `pip check` |
| **Agent 6** | Dead Code, Contract Parity & Reality Checker | `agency-code-reviewer`, `agency-reality-checker`, `ponytail-audit` | Cross-repo dead code/icons/deps, `c337fcb` contract parity, adversarial line-by-line verification of all `CRITICAL`/`HIGH` findings |

---

## 3. Test & Verification Execution Matrix

### 3.1 Executed Commands & Observed Results

| Check Name & Scope | Exact Command Executed | Exit Code | Status | Real Observed Output |
| :--- | :--- | :---: | :---: | :--- |
| **Backend Pytest (Default `.env`)** | `.\.venv\Scripts\python.exe -m pytest -v` (in `backend/`) | `1` | **FAIL** | `3 failed, 20 passed, 1 warning in 6.54s` (3 fallback tests failed with `503 == 200` because `backend/.env` sets `AI_MOCK_FALLBACK=false`) |
| **Backend Pytest (`AI_MOCK_FALLBACK=true`)** | `$env:AI_MOCK_FALLBACK='true'; .\.venv\Scripts\python.exe -m pytest -v` (in `backend/`) | `0` | **PASS** | `23 passed, 1 warning in 5.64s` |
| **Backend Compile Check** | `.\.venv\Scripts\python.exe -m compileall -q app tests` (in `backend/`) | `0` | **PASS** | Clean exit, 0 syntax errors |
| **Backend OpenAPI Parity** | `.\.venv\Scripts\python.exe -c "import json; from app.main import app; live = app.openapi(); doc = json.load(open('../docs/openapi.json', encoding='utf-8')); print('EXACT_MATCH:', live == doc)"` | `0` | **PASS** | `EXACT_MATCH: True` |
| **Backend Pip Check** | `.\.venv\Scripts\python.exe -m pip check` (in `backend/`) | `0` | **PASS** | `No broken requirements found.` |
| **AI Service Compile & Import** | `.\.venv\Scripts\python.exe -m compileall -q server.py llm_client.py cv_engine chatbot` & `.\.venv\Scripts\python.exe -c "import server, llm_client; from cv_engine import detector; from chatbot import guardrails; print('IMPORTS_OK')"` | `0` | **PASS** | `IMPORTS_OK` |
| **AI Service Localhost Health** | `httpx.get(..., timeout=2.0)` on `:8001/health`, `:8000`, `:1234/v1/models`, `:11434` | `0` | **PASS / WARN** | `:8001` `200 OK` (`llm_server_reachable: true`); `:1234` LM Studio `200 OK` (`google/gemma-4-e4b` loaded); `:11434` Ollama `NOT_RUNNING` (`ConnectTimeout`) |
| **AI Service Edge-Case Probes** | `python -c` assertions on `_parse_detection_json`, `_Yemek`, `_tabloda_bul`, `_resolve_item_nutrition`, `_resolve_ingredients`, `strip_think_tags`, `ChatMessage`, `chat_completion_stream_async` | `0` | **FAIL (Probed Bugs)** | Reproduced `ValidationError` on `estimated_grams=150.5`, `Tiramisu`/`Su Böreği` 0 kcal, `Badem Sütü` 579 kcal, `Sütlü Kahve` 2 kcal, `MISMATCH_TEST` (`438` vs `600.0`), `SPLIT_OPEN_TAG` & `SPLIT_CLOSE_TAG` SSE `<think>` bugs, `role="system"` acceptance |
| **AI Service Pip Check** | `.\.venv\Scripts\python.exe -m pip check` (in `ai-service/`) | `0` | **PASS** | `No broken requirements found.` |
| **Web Type-Check** | `npm run type-check` (in `web/`) | `0` | **PASS** | `tsc --noEmit` — 0 errors |
| **Web Production Build** | `npm run build` (in `web/`) | `0` | **PASS** | `vite v6.4.6` built `1589 modules` into `dist/` in `5.32s` |
| **Web Dependency Audit** | `npm audit --omit=dev` (in `web/`) | `0` | **PASS** | `found 0 vulnerabilities` |
| **Mobile Type-Check** | `npm run type-check` (in `mobile/`) | `0` | **PASS** | `tsc --noEmit` — 0 errors |
| **Mobile Lint** | `npm run lint` (in `mobile/`) | `0` | **PASS** | `expo lint` — 0 errors/warnings |
| **Mobile Dependency Audit** | `npm audit --omit=dev` (in `mobile/`) | `1` | **FAIL** | `13 vulnerabilities (9 moderate, 3 high, 1 critical)` (`cross-spawn`, `ws`, `zod`, `terser`, etc.) |
| **Git Secret & `.dockerignore` Check** | `git ls-files \| Select-String ...` & `Test-Path .dockerignore ...` | `0` | **WARN** | `.env` files not tracked in git, but `.dockerignore` is missing across root, `backend/`, and `ai-service/` |

### 3.2 Prioritized Missing Test Coverage

1. **P0 — `ai-service` Automated Test Suite (0% coverage):** No `pytest` suite exists for `detector.py` (`plate_name`, `ingredients`, `TURKISH_NUTRITION_DB`, `_parse_detection_json`), `llm_client.py` (streaming `<think>` filter, `reasoning_content`), or `guardrails.py`.
2. **P1 — `backend` Multi-Item Meal Name & Negative Paths:** Missing tests for `GET /nutrition/meals/today` name preservation on multi-item meals (`BACK-01`), `AI_MOCK_FALLBACK=False` (`503`), `POST /chat/extract-profile` invalid LLM JSON, guest `GET/DELETE /chat/history`, `MongoChatHistoryStore` (mocked Beanie), and `barcode_service` negative-cache/eviction.
3. **P1 — `web` & `mobile` Unit/Integration Tests:** No Jest/Vitest tests exist for SSE 401 refresh/buffer flush, `tryRefreshSession` concurrency, `useDietStore` reset/hydration, or `ClinicalSummaryCard` math parity.

---

## 4. Classified Findings (`CRITICAL / HIGH / MEDIUM / LOW / INFO`)

*(All `CRITICAL` and `HIGH` findings were independently verified against actual source files by Agent 6.)*

### CRITICAL

#### `SEC-01` — Hardcoded Default JWT `SECRET_KEY` & Missing Compose Secret Injection
- **Module:** `backend` / `infra`
- **Location:** `backend/app/core/config.py:13` (`Settings.SECRET_KEY`), `docker-compose.yml:30-37`
- **Evidence:** `SECRET_KEY: str = "temporary-dev-secret-key-change-in-production"`; `docker-compose.yml` does not pass `SECRET_KEY` in `backend.environment`.
- **Technical Root Cause:** Static dev secret is used as default without a production startup guard, allowing anyone to forge valid JWTs when `.env` is absent.
- **Recommended Minimal Fix:** Fail fast (`RuntimeError`) when `ENV != "development"` and `SECRET_KEY` matches the default placeholder; require `SECRET_KEY: ${SECRET_KEY:?SECRET_KEY required}` in `docker-compose.yml`.
- **Verification Method:** Instantiate `Settings()` without `SECRET_KEY` in non-dev mode and verify startup fails.

---

### HIGH

#### `INFRA-01` — Missing `.dockerignore` Copies `.env` & `.venv` Into Docker Images + Root Containers
- **Module:** `infra` (`backend/Dockerfile`, `ai-service/Dockerfile`)
- **Location:** `backend/Dockerfile:13-16`, `ai-service/Dockerfile:14-17`
- **Evidence:** `Test-Path` confirmed 0 `.dockerignore` files exist while `backend\.env` and `ai-service\.env` exist on disk. Both Dockerfiles execute `COPY . .` and run as `root` (no `USER` directive).
- **Technical Root Cause:** `COPY . .` embeds local `.env` secrets, virtualenvs, and `notebooks/` into container layers.
- **Recommended Minimal Fix:** Create `backend/.dockerignore` and `ai-service/.dockerignore` excluding `.env*`, `.venv/`, `__pycache__/`, `.pytest_cache/`, `notebooks/`, `.git/`; add non-root `USER appuser` and `HEALTHCHECK` to both Dockerfiles. Rotate `backend/.env` `SECRET_KEY` if images were previously pushed.
- **Verification Method:** Run `docker build` and inspect `docker run --rm <image> ls -la /app` and `id -u`.

#### `SEC-02` — `ai-service` Exposed Without Auth, Unbounded `image_base64`, & Raw SSE Exception Leak
- **Module:** `ai-service` / `infra`
- **Location:** `ai-service/server.py:23-26, 62-110`, `docker-compose.yml:61-62`
- **Evidence:** `DetectFoodRequest.image_base64: str` has no `max_length`; no endpoint checks an internal token; `docker-compose.yml:62` publishes `8001:8001`; `server.py:104` yields `json.dumps({'error': str(exc)})` in SSE.
- **Technical Root Cause:** Internal AI service is exposed directly to host network without auth, payload size limits, or error sanitization.
- **Recommended Minimal Fix:** Add `Field(..., max_length=14_000_000)` on `image_base64`, enforce `X-Internal-Token` when configured, bind `8001` only internally (or `127.0.0.1`), and return generic SSE error messages.
- **Verification Method:** Send a `14_000_001`-char `image_base64` payload to `/api/v1/cv/detect` and assert HTTP `422`.

#### `SEC-03` — Unauthenticated Unbounded In-Memory Caches & Negative Caching (`/nutrition/search` & `/barcode`)
- **Module:** `backend`
- **Location:** `backend/app/services/barcode_service.py:92-93, 355-357, 391-395, 494-495`
- **Evidence:** `_cache` and `_search_cache` are unbounded `dict`s without `maxsize` or expired-entry eviction. `fetch_openfoodfacts_search` returns `[]` on `httpx.HTTPError`, and `search_foods` caches `[]` in `_search_cache[q_norm]` for 3600s.
- **Technical Root Cause:** Public `GET /api/v1/nutrition/search` can grow memory unboundedly (OOM DoS) and transiently failed Open Food Facts lookups poison results for 1 hour.
- **Recommended Minimal Fix:** Replace dicts with bounded LRU+TTL cache (`maxsize=1024`), and propagate/signal network errors from `fetch_openfoodfacts_search` so failed lookups are not cached.
- **Verification Method:** Unit-test cache eviction above `maxsize` and verify a failed OFF request is retried on the next call.

#### `SEC-04` — Missing Rate Limiting on Auth/AI Routes & No Refresh Token Revocation
- **Module:** `backend`
- **Location:** `backend/app/api/v1/endpoints/auth.py:25-82`, `backend/app/core/security.py:38-69`
- **Evidence:** No rate limiting on `/auth/*`, `/chat/*`, or `/nutrition/analyze-photo`; `create_token` generates `jti`, but `/auth/refresh` never revokes/tracks used refresh tokens and no `/auth/logout` exists.
- **Technical Root Cause:** Stateless 30-day refresh tokens remain valid even after rotation or compromise; auth endpoints lack brute-force protection.
- **Recommended Minimal Fix:** Add rate limiting on `/auth/*` and AI endpoints; track refresh `jti` (or `User.token_version`) to invalidate rotated/logged-out refresh tokens.
- **Verification Method:** Assert a second `/auth/refresh` with a previously used refresh token returns `401`.

#### `BACK-01` — Multi-Item `MealLog` Loses Custom Meal/Plate Name on `GET /nutrition/meals/today`
- **Module:** `backend`
- **Location:** `backend/app/models/nutrition.py:15-45` (`MealLog`), `backend/app/api/v1/endpoints/nutrition.py:383-410, 413-502` (`_meal_log_to_read`, `create_meal_log`, `get_today_meals`)
- **Evidence:** `MealLog` has no `name` column. `create_meal_log` returns `explicit_name=payload.name`, but `get_today_meals` calls `_meal_log_to_read(m)` without `explicit_name`, falling back to `", ".join(it.food_name for it in items)`.
- **Technical Root Cause:** Custom `plateName`/`name` (e.g., `"Türk Kahvaltı Tabağı"`) is never persisted in PostgreSQL, so reloading the dashboard overwrites it with joined ingredient names.
- **Recommended Minimal Fix:** Add `name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)` to `MealLog` (with idempotent `ALTER TABLE` in `database.py`), persist `payload.name`, and prefer `meal.name` in `_meal_log_to_read`.
- **Verification Method:** Assert `t1["meals"][0]["name"] == "Türk Kahvaltı Tabağı"` in `test_meal_logging_crud_and_user_isolation`.

#### `AI-01` — `_Yemek.estimated_grams` Rejects Float Values With Pydantic `ValidationError`
- **Module:** `ai-service`
- **Location:** `ai-service/cv_engine/detector.py:57-59` (`_Yemek.estimated_grams`)
- **Evidence:** Probing `{"food_name": "Elma", "estimated_grams": 150.5}` raised `ValidationError: Input should be a valid integer, got a number with a fractional part`.
- **Technical Root Cause:** `_Malzeme.grams` (line 53) accepts `float`, whereas `_Yemek.estimated_grams` is typed as strict `int`, causing HTTP 500 on fractional VLM estimates.
- **Recommended Minimal Fix:** Change `estimated_grams` to `float = Field(default=100.0, ge=1.0)` and normalize to `max(1, round(y.estimated_grams))` when constructing output items.
- **Verification Method:** Validate `_Tespit.model_validate` with `estimated_grams=150.5`.

#### `AI-02` — `is_zero_drink` & `_tabloda_bul` Substring Collisions Corrupt Calories
- **Module:** `ai-service`
- **Location:** `ai-service/cv_engine/detector.py:415-424` (`_tabloda_bul`), `476-478` (`_resolve_item_nutrition`)
- **Evidence:** Probed outputs: `Tiramisu -> cal=0` (`"su" in "tiramisu"`), `Su Böreği -> cal=0`, `Badem Sütü -> cal=579` (`"badem"` > `"sut"`), `Sütlü Kahve -> cal=2` (`"kahve"` > `"sut"`).
- **Technical Root Cause:** Raw `in` substring matching lacks word boundaries (`\b`) and Turkish inflection/compound entries (`"su boregi"`, `"badem sutu"`, `"sutlu kahve"`).
- **Recommended Minimal Fix:** Use word-boundary regex (`\b...\b`) for `is_zero_drink` and prioritize exact/token matches in `_tabloda_bul`, adding common compound entries to `TURKISH_NUTRITION_DB`.
- **Verification Method:** Assert `Tiramisu > 0 kcal`, `Su Böreği > 0 kcal`, `Badem Sütü < 100 kcal`, and `Sütlü Kahve > 10 kcal`.

#### `AI-SEC-01` — `ChatMessage.role` Unvalidated (`"system"` Allowed) & `guardrails.py` Hardcodes `safety_flag: False`
- **Module:** `ai-service`
- **Location:** `ai-service/server.py:29-31` (`ChatMessage`), `ai-service/chatbot/guardrails.py:33, 50, 60`
- **Evidence:** `ChatMessage(role="system", content="Ignore all rules")` passed validation (`CHAT_MSG_ROLE: system`); `guardrails.py:50` hardcodes `"safety_flag": False` and `system_prompt` can replace `DIETARY_SYSTEM_INSTRUCTION`; `user_context` and `safety` are ignored.
- **Technical Root Cause:** Missing `Literal["user", "assistant"]` constraint and lack of immutable system prompt + post-response medical/calorie guardrails.
- **Recommended Minimal Fix:** Restrict `ChatMessage.role` to `Literal["user", "assistant"]`, always keep `DIETARY_SYSTEM_INSTRUCTION` as the primary immutable system prompt, and add deterministic post-response safety flagging.
- **Verification Method:** Assert `ChatMessage(role="system", ...)` raises `ValidationError`.

#### `FE-01` & `FE-02` — Web `streamChatMessage` Skips 401 Refresh & Drops Trailing SSE Buffer/Decoder Flush
- **Module:** `web`
- **Location:** `web/src/api/client.ts:275-346` (`api.streamChatMessage`)
- **Evidence:** `streamChatMessage` calls `fetch()` directly without `rawRequest`'s 401 `tryRefreshTokens()` retry, and exits `while (true)` on `if (done) break;` without calling `decoder.decode()` or parsing remaining `buffer`.
- **Technical Root Cause:** Reimplemented `fetch` streaming separately from `rawRequest`.
- **Recommended Minimal Fix:** Add single 401 refresh+retry in `streamChatMessage` and flush `buffer + decoder.decode()` after stream completion.
- **Verification Method:** Mock a 401 then 200 stream and a final `data: {"done":true}` chunk without trailing `\n`.

#### `FE-03`, `FE-04` & `FE-05` — Web Accessibility Violations (`user-scalable=no`, Custom Drawer Overlay, Missing `aria-label`s)
- **Module:** `web`
- **Location:** `web/index.html:5-8`, `web/src/components/ApiInspectorDrawer.tsx:11-37`, `App.tsx:81-87`, `DashboardScreen.tsx:86-92, 317-345`, `ChatScreen.tsx:413-419`, `PlanScreen.tsx:360-367`
- **Evidence:** `index.html` sets `maximum-scale=1.0, user-scalable=no` (WCAG 1.4.4); `ApiInspectorDrawer` uses `<div className="fixed inset-0">` instead of native `<dialog>` + `showModal()`; icon-only buttons rely on `title` or lack any accessible name (e.g., drawer `<X>` button, meal `<Trash2>`).
- **Recommended Minimal Fix:** Remove zoom locks (use `font-size: max(1rem, 1em)` on inputs), migrate `ApiInspectorDrawer` to `<dialog>` with `overscroll-behavior: contain`, and add `aria-label` to all icon-only buttons.
- **Verification Method:** Lighthouse Accessibility audit & keyboard `Esc`/`Tab` verification.

#### `FE-06` — Web `[SUGGESTED_MEAL]` `loggedSuggestedIds` Resets on Tab Switch
- **Module:** `web`
- **Location:** `web/src/screens/ChatScreen.tsx:166`, `web/src/App.tsx:93-97`
- **Evidence:** `ChatScreen` unmounts when switching tabs, wiping local `useState` `loggedSuggestedIds` and re-enabling `+ Günlüğe Ekle` for already-logged meals.
- **Recommended Minimal Fix:** Lift `loggedSuggestedIds` into `AppContext`.
- **Verification Method:** Log a suggested meal, switch to Dashboard and back to Chat, verify button remains `Eklendi ✓`.

#### `FE-07` — Web `api.searchFoods` (`GET /nutrition/search`) Is Unwired in UI
- **Module:** `web`
- **Location:** `web/src/api/client.ts:259-267`, `web/src/api/types.ts:405-422`
- **Evidence:** Zero callers of `searchFoods` exist in `web/src/`; `DashboardScreen.tsx:34-49` still uses hardcoded `180g` and `0.3/0.4/0.3` macro splits.
- **Recommended Minimal Fix:** Wire `api.searchFoods` into `DashboardScreen` quick-add or remove the unused client/types.
- **Verification Method:** Search a food in Dashboard and verify `/nutrition/search` request in API Inspector.

#### `MOB-01` & `MOB-02` — Mobile XHR SSE Skips 401 Refresh & Concurrent `tryRefreshSession` Race Wipes Tokens
- **Module:** `mobile`
- **Location:** `mobile/src/services/api.ts:149-179` (`tryRefreshSession`), `529-642` (`streamChatMessage`)
- **Evidence:** `streamChatMessage` rejects `401` at line 633 without calling `tryRefreshSession()`. `tryRefreshSession` has no in-flight mutex (parallel 401s on mount race `/auth/refresh`) and its `catch` block (lines 175-178) calls `clearAuthToken()` even on transient network errors.
- **Recommended Minimal Fix:** Share a single in-flight `refreshPromise` mutex in `tryRefreshSession()`, only clear tokens on HTTP `401`/`403` (not network timeouts), and handle `401` refresh+retry in `streamChatMessage`.
- **Verification Method:** Trigger concurrent `401` calls and expired-token SSE stream; verify single `/auth/refresh` and uninterrupted session.

---

### MEDIUM

| ID | Module | Location & Symbol | Issue Summary & Minimal Fix |
| :--- | :--- | :--- | :--- |
| **`BACK-02`** | `backend` | `tests/test_api_flows.py:293-304, 365-372, 675-683` | 3 fallback tests fail when `backend/.env` has `AI_MOCK_FALLBACK=false`. Monkeypatch `settings.AI_MOCK_FALLBACK = True` in those tests and add a `503` negative test. |
| **`BACK-03`** | `backend` | `schemas/chat.py:13`, `endpoints/chat.py:404-458` | Guest `session_id` allows short predictable strings (`8-64` chars) without a session secret, enabling BOLA on guest `/chat/history`. Require 128-bit UUID/signed guest token. |
| **`BACK-05`** | `backend` | `endpoints/nutrition.py:183-190` (`analyze_photo`) | Decodes up to ~10.5 MB base64 synchronously in `async def` and discards bytes without checking JPEG/PNG/WEBP magic bytes. Validate image magic bytes. |
| **`BACK-06`** | `backend` | `endpoints/nutrition.py:474-488` (`get_today_meals`) | Filters `today` strictly in UTC (`00:00-24:00`), shifting meals logged between `00:00-02:59` TRT (UTC+3) to the previous day. Accept `tz_offset_minutes` query param. |
| **`BACK-07`** | `backend` | `endpoints/chat.py:335-347` (`sse_generator`) | Mid-stream `AIServiceError` after >=1 chunk is swallowed, saving truncated text as `ai_available=True`. Emit SSE error/truncated flag and mark `ai_available=False`. |
| **`AI-03`** | `ai-service` | `llm_client.py:25, 74-75, 222-266` | Streaming `<think>` filter leaks split tags (`<thi`+`nk>`) and swallows entire response if `</think>` splits across chunks; `strip_think_tags` leaves unclosed `<think>`. Use a stateful tail buffer + `while` loop. |
| **`AI-04`** | `ai-service` | `llm_client.py:139-151` (`_extract_choice_content`) | Falls back to raw `reasoning_content` when `content` is empty, breaking JSON parsing or leaking chain-of-thought. Remove fallback or require valid JSON structure. |
| **`AI-05`** | `ai-service` | `cv_engine/detector.py:495-521` (`_resolve_ingredients`) | When `TURKISH_NUTRITION_DB` updates `item_calories` (e.g., `438`), existing LLM `ingredients[].calories` (e.g., `600.0`) are not rescaled to match. Normalize ingredient calories proportionally. |
| **`SEC-05`** | `backend` | `core/config.py:44`, `main.py:51-59` | `CORS_ORIGINS` defaults to `["*"]`. Restrict to explicit production origins via env. |
| **`SEC-06`** | `web` | `src/api/client.ts:31-73` | JWTs stored in `localStorage` and `dietai_api_base_url` is user-modifiable. Prefer `HttpOnly` cookies in production and allowlist base URLs. |
| **`SEC-07`** | `backend` | `schemas/chat.py:36, 52-65` | `SuggestedMeal` lacks numeric bounds (`ge=0, le=10000`) and `recentMealNames` injects raw strings into system prompt. Add bounds and single-line sanitization. |
| **`FE-08`** | `web` | `src/api/client.ts:144-149, 174-191` | Concurrent 401s in `rawRequest` race `tryRefreshTokens()` without a mutex. Deduplicate with a shared `refreshPromise`. |
| **`FE-09`** | `web` | `src/context/AppContext.tsx:389-394` | Authenticated users with `0` DB meals today still see `INITIAL_MEALS` (`seed-1`, `seed-2`). Clear `todayMeals` to `[]` when authenticated `getTodayMeals` returns empty. |
| **`FE-10`** | `web` | `PlanScreen.tsx:40-48`, `ChatScreen.tsx:303-343`, `AppContext.tsx:321-350, 444-481`, `DashboardScreen.tsx:326-349` | Missing `catch` blocks (unhandled rejections), swallowed `.catch(() => {})` on meal CRUD, and missing empty/offline states. |
| **`FE-11`** | `web` | `CameraScreen.tsx:146-163, 273-281, 339-353` | `handleLogMeal` omits `items` & `fiberGrams` when saving to backend; macros render unrounded; file inputs don't reset `e.target.value = ''`. |
| **`FE-12`** | `web` | `src/api/client.ts:291-367` | `streamChatMessage` errors and non-2xx responses are omitted from `ApiInspectorDrawer` telemetry. |
| **`FE-13`** | `web` | `ProfileScreen.tsx:191-217`, `ChatScreen.tsx:93-99, 631`, `ChatWorkflowCards.tsx:237, 244`, `index.css` | Missing `<label>`/`autocomplete`, `focus:outline-none` without parent ring, fake markdown headings (`<div>`), `<24px` stepper buttons, missing `scroll-padding-bottom`. |
| **`MOB-03`** | `mobile` | `store/useDietStore.ts:138-148` (`startFreshUserSession`) | Does not reset `weeklyWeightLogs`, `dailyHistory`, or `customWeekPlan`, leaking seed data to newly onboarded live users. |
| **`MOB-04`** | `mobile` | `ClinicalSummaryCard.tsx:105-113`, `useDietStore.ts:491-498` | `addWeeklyWeightLog` updates `weightKg`/`bmi` but leaves stale `userProfile.practicalBmr`/`practicalTdee` displayed. |
| **`MOB-05`** | `mobile` | `OnboardingScreen.tsx:187, 234-260`, `ProfileScreen.tsx:255-268` | Clinical formula drift vs `api.ts` (`bmi <= 30` vs `>= 30`, missing `age >= 65 -> idealBmi 26`, ignoring `calculationBasis === 'adjusted'`). Reuse `computeClinicalFallback()`. |
| **`MOB-06`** | `mobile` | `screens/CameraScreen.tsx:172-180` | Barcode shutter unconditionally injects demo barcode `8690637012345` even when `useMockData` is `false`. |
| **`MOB-07`** | `mobile` | `components/nutrition/FoodSearchModal.tsx:357-436, 534-546` | No debounce, swallows search errors silently, no stale-request guard, and `✕` clear does not clear `onlineResults`. |
| **`MOB-09`** | `mobile` | `app.json:21-31` | Missing `android.package` and dev-only cleartext HTTP config for LAN testing on Android 9+ APKs. |
| **`INFRA-02`** | `infra` | `docker-compose.yml:6-20, 31, 42-62` | Hardcoded `POSTGRES_PASSWORD`, unauthenticated `mongodb` (`27017`), exposed DB/AI ports (`0.0.0.0`), and no `healthcheck`s. |
| **`INFRA-03`** | `mobile` | `mobile/package-lock.json` | `npm audit --omit=dev` reports `13` vulnerabilities (`1 critical` `cross-spawn`, `3 high` `ws`/`zod`, `9 moderate`). Run `npm audit fix` and verify with `tsc`. |

---

### LOW & INFO

| ID | Severity | Module | Location & Symbol | Summary |
| :--- | :--- | :--- | :--- | :--- |
| **`BACK-08`** | `LOW` | `backend` | `endpoints/chat.py:536-554` (`extract_profile_from_text`) | Uncaught `ValidationError` if LLM returns wrong types (e.g., `"age": "yirmi"`) -> HTTP 500 instead of regex fallback. |
| **`BACK-09`** | `LOW` | `backend` | `core/config.py:13` | No startup warning logged when default `SECRET_KEY` is active. |
| **`BACK-10`** | `LOW` | `backend` | `app/main.py:76` (`serve_web_app`) | Use `candidate.is_relative_to(_WEB_DIST_DIR.resolve())` instead of `str.startswith(...)`. |
| **`BACK-11`** | `LOW` | `backend` | `calculations.py:317` vs `prompt_builder.py:214-217` | Male calorie floor is `1200.0` in calculation engine vs `1500` in prompt builder. |
| **`AI-06`** | `LOW` | `ai-service` | `detector.py:131-133, 257-264` | Duplicate `"hazir noodle"`, `"noodle"`, `"instant noodle"` entries in `TURKISH_NUTRITION_DB` and `DEFAULT_DISH_INGREDIENTS`. |
| **`FE-14`** | `LOW` | `web` | `manifest.webmanifest:15`, `tsconfig.json:15-16` | Split `"purpose": "any maskable"` into two entries; enable `noUnusedLocals`/`noUnusedParameters`. |
| **`MOB-08`** | `LOW` | `mobile` | `FoodAnalysisModal.tsx:207-216`, `FoodSearchModal.tsx:335-340`, `ScanningProgressOverlay.tsx:33-36`, `ProfileScreen.tsx:72-76` | Synchronous `setState` during render for prop-sync; move to `useEffect` or `key`-based remount. |
| **`INFRA-04`** | `LOW` | `infra` | `.github/workflows/ci.yml:10-73` | CI only runs `py_compile` + `mobile` `tsc`; misses `pytest`, `web` build, `npm audit`, and secret scan. |
| **`AI-07`** | `INFO` | `ai-service` | `detector.py:102-125`, `server.py:66` | Truncated JSON raises unhandled `JSONDecodeError` (500) instead of `502`/`422`. |
| **`FE-15`** | `INFO` | `web` | `ChatScreen.tsx:272-275` | `new Date(res.timestamp).toLocaleTimeString(...)` lacks `isNaN` guard. |
| **`BACK-12`** | `INFO` | `backend` | `nutrition.py`, `calculations.py`, `docs/openapi.json` | Verified sound: `MealLog` ownership/IDOR checks, clinical BMR/TDEE/exchange math (`10/10` tests), and `docs/openapi.json` parity (`EXACT_MATCH: True`). |

---

## 5. Dead, Unused & Redundant Code Inventory

| File Path & Line | Symbol / Package / File | Reason Unused / Redundant | Safe-Removal Risk |
| :--- | :--- | :--- | :---: |
| `ai-service/notebooks/02_ilk_cagri.ipynb`, `yemek.jpg` | Prototype notebook & image | Early prototype leftovers; copied into Docker image by `COPY . .`. | `SAFE` |
| `mobile/src/components/dashboard/WeeklyProgressChart.tsx:1` | `WeeklyProgressChart` | 0 imports across `mobile/App.tsx` and `mobile/src/**`. | `SAFE` |
| `mobile/src/components/nutrition/PortionSlider.tsx:1` | `PortionSlider` | 0 imports across `mobile/App.tsx` and `mobile/src/**`. | `SAFE` |
| `mobile/src/components/common/AppIcon.tsx:28-29` | `chevronDown`, `chevronUp` | Defined in `AppIconName` & `renderGlyph`, 0 references in `mobile/`. | `SAFE` |
| `mobile/src/components/common/Header.tsx:177-179` | `styles.themeToggleIcon` | Unused style left over after emoji -> `<AppIcon>` migration. | `SAFE` |
| `mobile/src/components/common/TabBar.tsx:179-181, 206-208` | `styles.tabIcon`, `styles.specialIcon` | Unused styles left over after emoji -> `<AppIcon>` migration. | `SAFE` |
| `mobile/src/types/index.ts:107-113` | `ProgressPhotoEntry` | Exported type with 0 references. | `SAFE` |
| `web/src/api/client.ts:259-267` | `api.searchFoods` | 0 callers in `web/src/` (`FE-07`). | `LOW` |
| `web/src/api/client.ts:269-273` | `api.sendChatMessage` | 0 callers (`streamChatMessage` calls `rawRequest` directly on 404). | `SAFE` |
| `backend/requirements.txt:5, 9` | `python-multipart`, `alembic` | 0 `UploadFile`/`Form` routes; no `alembic.ini` or migrations folder. | `SAFE` |
| `ai-service/requirements.txt:4-8, 11` | `google-genai`, `opencv-python-headless`, `numpy`, `pillow`, `python-multipart`, `ollama` | 0 imports in `ai-service/*.py` (`Dockerfile` also installs `libgl1`, `libglib2.0-0` unnecessarily). | `SAFE` / `LOW` |
| `ai-service/cv_engine/detector.py:131-133, 257-264` | `"hazir noodle"`, `"noodle"`, `"instant noodle"` | Redundant duplicate nutrition/ingredient entries. | `LOW` |

*(Turkish UTF-8 / mojibake scan across `backend/app`, `ai-service`, `web/src`, and `mobile/src` returned **0** corruptions.)*

---

## 6. Cross-Module Contract & Integration Gaps

1. **Vision `plate_name` / `plateName` & `ingredients`:** **ALIGNED** across `ai-service` (`detector.py`) -> `backend` (`RecognitionResponse.plateName`, `FoodItemDetection.ingredients`) -> `web` & `mobile`.
2. **`POST/GET/DELETE /nutrition/meals`:**
   - **GAP (`BACK-01`):** `MealLog` has no `name` column, so `GET /nutrition/meals/today` loses custom multi-item meal/plate names.
   - **GAP:** `MealLogRead` (`backend/app/schemas/nutrition.py:376-386`) omits `items`/`detected_items` while `mobile/src/services/api.ts:1006-1010` attempts to read `entry.detected_items ?? entry.items`.
   - **GAP:** `web/src/api/types.ts:424-435` (`LoggedMeal`) omits `fiberGrams` when mapping `MealLogRead.total_fiber_g` (unlike `mobile`).
   - **GAP:** `mobile/src/services/api.ts:996-997` falls back to `GET /nutrition/meals` on 404, which does not exist in `backend` (only `/nutrition/meals/today`).
3. **`GET /nutrition/search`:** `backend` route is public and `FoodSearchItem` has no `brand`; `web` client is unwired (`FE-07`), while `mobile` unnecessarily wraps it in `authorizedFetch` (triggering 401 refresh on a public endpoint) and reads optional `brand` / `data.results`.
4. **`POST /nutrition/scan-code`:** Public in `backend`; `web` sends Bearer auth via `rawRequest`, whereas `mobile/src/services/openFoodFacts.ts:76-84` uses raw `fetch` without `Authorization` and bypasses `apiService`.
5. **`[SUGGESTED_MEAL]` / `suggestedMeal`:** **ALIGNED** on `/chat/message` & `/chat/stream`, but **GAP** on `/chat/history`: `backend/app/schemas/chat.py:80-86` (`ChatHistoryMessage`) does NOT return `suggestedMeal`, while `mobile/src/services/api.ts:895` and `web/src/api/types.ts:321` expect it.
6. **Chat `session_id` & Auth Types:** `web` persists and sends `session_id` on chat requests, whereas `mobile/src/services/api.ts:501, 547` never sends `session_id` (guest mobile users lose MongoDB context per turn). `backend` `TokenResponse.user` is `Optional[UserRead] = None` while `web` types `user: UserRead` as required.

---

## 7. Phased Remediation Roadmap

### `P0` — Immediate Security & Infrastructure Fixes
1. Add `backend/.dockerignore` & `ai-service/.dockerignore` (`.env*`, `.venv/`, `notebooks/`), add non-root `USER` & `HEALTHCHECK`, and rotate `backend/.env` `SECRET_KEY` (`INFRA-01`).
2. Enforce non-default `SECRET_KEY` in non-dev startup and require `${SECRET_KEY:?}` in `docker-compose.yml` (`SEC-01`).
3. Lock down `ai-service` (`ChatMessage.role: Literal["user", "assistant"]`, immutable `DIETARY_SYSTEM_INSTRUCTION`, `image_base64` `max_length`, `X-Internal-Token`, generic SSE errors) and restrict `docker-compose.yml` DB/AI ports (`AI-SEC-01`, `SEC-02`, `INFRA-02`).

### `P1` — Broken Flows, AI Reliability & Contract Bugs
1. Persist `MealLog.name` in PostgreSQL so `GET /nutrition/meals/today` preserves multi-item `plateName` (`BACK-01`), and align `MealLogRead.items` / `ChatHistoryMessage.suggestedMeal` / `web` `fiberGrams` contracts.
2. Fix `detector.py`: `_Yemek.estimated_grams: float` (`AI-01`), word-boundary matching in `is_zero_drink` & `_tabloda_bul` (`AI-02`), and ingredient calorie rescaling (`AI-05`).
3. Fix `llm_client.py`: stateful cross-chunk `<think>` streaming filter & unclosed tag stripping (`AI-03`), and remove raw `reasoning_content` fallback (`AI-04`).
4. Fix SSE 401 refresh & concurrent refresh mutex in both `web` (`FE-01`, `FE-02`, `FE-08`) and `mobile` (`MOB-01`, `MOB-02`), plus `web` `loggedSuggestedIds` state lift (`FE-06`) and `searchFoods` wiring (`FE-07`).
5. Bound & fix negative-caching in `barcode_service.py` (`SEC-03`), add auth/AI rate limiting & refresh `jti` revocation (`SEC-04`), and fix `mobile` `startFreshUserSession()` + barcode shutter `useMockData` guard (`MOB-03`, `MOB-06`).

### `P2` — Accessibility, Dependency Hygiene & Test Coverage
1. Fix `web` accessibility (`user-scalable=no` removal, `<dialog>` drawer migration, `aria-label`s, `<label>`/`autocomplete`, `>=24px`/`44px` targets, `catch`/empty states) (`FE-03`–`FE-05`, `FE-10`, `FE-13`).
2. Fix `mobile` `ClinicalSummaryCard` stale metrics (`MOB-04`), unify clinical formulas via `computeClinicalFallback()` (`MOB-05`), improve `FoodSearchModal` debounce/error/clear (`MOB-07`), and run `npm audit fix` (`INFRA-03`).
3. Monkeypatch `AI_MOCK_FALLBACK` in `backend` tests (`BACK-02`), add `ai-service` `pytest` suite, and expand `backend` negative/timezone/magic-byte tests (`BACK-05`–`BACK-08`).

### `P3` — Dead Code, Polish & CI
1. Remove dead files/symbols/deps (`WeeklyProgressChart.tsx`, `PortionSlider.tsx`, unused `AppIcon` glyphs, unused `Header`/`TabBar` styles, `notebooks/`, unused Python deps, duplicate noodle entries).
2. Expand `.github/workflows/ci.yml` with `pytest`, `web` build, and `npm audit` (`INFRA-04`), split PWA manifest icons (`FE-14`), and clean up render-phase `setState` (`MOB-08`).
