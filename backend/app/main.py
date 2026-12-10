import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.v1.api import api_router
from app.core.config import settings
from app.core.middleware import RequestContextMiddleware, register_exception_handlers
from app.models.database import init_postgres_db
from app.services.chat_history import close_chat_store, get_chat_store, init_chat_store

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("dietai.startup")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.SECRET_KEY == "temporary-dev-secret-key-change-in-production":
        if settings.ENV.lower() in ("prod", "production"):
            raise RuntimeError("SECRET_KEY must be set to a strong secret in production")
        logger.warning("Using default development SECRET_KEY; set SECRET_KEY in production.")
    try:
        init_postgres_db()
        logger.info("PostgreSQL tables ready")
    except Exception as exc:  # pragma: no cover - depends on local infrastructure
        logger.warning("PostgreSQL not reachable at startup (%s). Will retry on first query.", exc)

    # Skip network MongoDB ping when tests already injected an in-memory chat store
    if get_chat_store not in app.dependency_overrides:
        await init_chat_store()
    yield
    await close_chat_store()


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Graduation Project: AI-Powered Diet Management API",
    version="1.0.0",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    lifespan=lifespan,
)

register_exception_handlers(app)
app.add_middleware(RequestContextMiddleware)

# CORS: if origins contains "*", credentials must be False (browser spec).
allow_all_origins = "*" in settings.CORS_ORIGINS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=not allow_all_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-Process-Time-Ms"],
)

app.include_router(api_router, prefix=settings.API_V1_STR)

# Optional same-origin mount for the unified /web SPA (local or Docker volume)
_LOCAL_WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
_DOCKER_WEB_DIST = Path("/web/dist")
_WEB_DIST_DIR = _LOCAL_WEB_DIST if (_LOCAL_WEB_DIST / "index.html").is_file() else _DOCKER_WEB_DIST
if (_WEB_DIST_DIR / "index.html").is_file():
    _assets_dir = _WEB_DIST_DIR / "assets"
    if _assets_dir.is_dir():
        app.mount("/app/assets", StaticFiles(directory=str(_assets_dir)), name="web-assets")

    @app.get("/app/{full_path:path}", include_in_schema=False)
    @app.get("/app", include_in_schema=False)
    def serve_web_app(full_path: str = ""):
        candidate = (_WEB_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_WEB_DIST_DIR.resolve()):
            return FileResponse(candidate)
        return FileResponse(_WEB_DIST_DIR / "index.html")


@app.get("/")
def root():
    return {
        "message": "Welcome to DietAI API",
        "docs": f"{settings.API_V1_STR}/docs",
        "health": f"{settings.API_V1_STR}/health",
        "web_app": "/app" if (_WEB_DIST_DIR / "index.html").is_file() else None,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
