# 🤖 DietAI — AI & CV Service (`/ai-service`)

Universal OpenAI-compatible LLM & Vision microservice powering DietAI's dietary chatbot (`POST /api/v1/llm/chat`) and food photo recognition (`POST /api/v1/cv/detect`).

Works seamlessly with **LM Studio**, **Ollama**, **OpenRouter**, **Groq**, **Google Gemini OpenAI-compatible endpoint**, or any OpenAI-compatible `/v1` server via `BASE_API_URL`.

## Configuration (`.env`)
Copy `.env.example` to `.env` (or pass via root `.env` with `docker compose up --build`):

```env
# LM Studio (local Mac):
BASE_API_URL=http://127.0.0.1:1234/v1     # inside Docker: http://host.docker.internal:1234/v1
API_KEY=
CHAT_MODEL=auto
VISION_MODEL=auto

# Ollama:
# BASE_API_URL=http://127.0.0.1:11434/v1
# CHAT_MODEL=qwen2.5:7b-instruct-q4_K_M
# VISION_MODEL=qwen3.5:4b

# External API (e.g. OpenRouter / Gemini OpenAI-compat):
# BASE_API_URL=https://openrouter.ai/api/v1
# API_KEY=sk-or-...
# CHAT_MODEL=google/gemma-3-12b-it
# VISION_MODEL=google/gemma-3-12b-it
```

## Run Locally or with Docker
```bash
# Local:
cd ai-service
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn server:app --host 0.0.0.0 --port 8001 --reload

# Docker (from repo root):
docker compose up --build ai-service
```

Verify connectivity and loaded models at `GET http://localhost:8001/health`.
