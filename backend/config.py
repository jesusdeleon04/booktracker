"""
Runtime configuration for the Booktracker API.

Values come from environment variables, optionally loaded from `backend/.env`
(see `.env.example`). Nothing secret is ever sent to the frontend: the Google
Books key, if present, is only used server-side.
"""
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_dotenv(path):
    """Tiny .env loader (KEY=VALUE per line) so we don't need python-dotenv."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key, value = key.strip(), value.strip().strip('"').strip("'")
            os.environ.setdefault(key, value)


_load_dotenv(os.path.join(BASE_DIR, ".env"))

DATA_DIR = os.environ.get("BOOKTRACKER_DATA_DIR", os.path.join(BASE_DIR, "data"))
os.makedirs(DATA_DIR, exist_ok=True)

DATABASE_URL = os.environ.get(
    "DATABASE_URL", "sqlite:///" + os.path.join(DATA_DIR, "booktracker.db")
)
# Hosted Postgres (Supabase) URLs often start with postgres://; SQLAlchemy wants a driver.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len("postgres://"):]
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len("postgresql://"):]

# Multi-user mode. Off by default: the app is then a single local user, as before.
# Turn it on with BOOKTRACKER_AUTH=supabase plus the project's URL and PUBLISHABLE key
# (both are public values; the server only uses them to validate login tokens).
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()
AUTH_REQUIRED = os.environ.get("BOOKTRACKER_AUTH", "").strip().lower() == "supabase"
if AUTH_REQUIRED and not (SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY):
    raise RuntimeError("BOOKTRACKER_AUTH=supabase necesita SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY.")
if SUPABASE_PUBLISHABLE_KEY.startswith("sb_secret_") or "service_role" in SUPABASE_PUBLISHABLE_KEY:
    raise RuntimeError("SUPABASE_PUBLISHABLE_KEY debe ser la clave publicable, nunca una clave secreta.")
CACHE_DB_PATH = os.path.join(DATA_DIR, "api_cache.db")


def _number(name, default):
    try:
        return float(os.environ.get(name, "").strip() or default)
    except ValueError:
        return float(default)


# Size cap for api_cache.db, in MB. 0 = no cap (local use). The Docker image sets 64:
# on Cloud Run the disk lives in the instance's RAM, so the cache must not grow forever.
CACHE_MAX_MB = max(0.0, _number("CACHE_MAX_MB", 0))

# Responses bigger than this (MB) are sent without Content-Length, in chunks
# (Transfer-Encoding: chunked). Cloud Run refuses a non-streamed HTTP/1 response over 32 MiB.
STREAM_ABOVE_BYTES = int(max(1.0, _number("STREAM_ABOVE_MB", 30)) * 1024 * 1024)

# How many proxies in front of the app set X-Forwarded-For/Proto/Host (Render and Cloud
# Run: one). 0 = trust none of those headers.
TRUST_PROXY_HOPS = int(max(0.0, _number("TRUST_PROXY_HOPS", 1)))

# Optional. Google Books' anonymous quota is shared worldwide and is usually
# exhausted, so without a key the app relies on Open Library automatically.
GOOGLE_BOOKS_API_KEY = os.environ.get("GOOGLE_BOOKS_API_KEY", "").strip()

# Optional contact appended to the User-Agent sent to Open Library. Identified
# clients get a higher rate limit. Leave empty to stay anonymous.
CONTACT = os.environ.get("BOOKTRACKER_CONTACT", "").strip()
USER_AGENT = "Booktracker/1.0 (personal reading tracker{})".format(
    "; " + CONTACT if CONTACT else ""
)

FRONTEND_DIST = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend", "dist"))
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "5000"))
DEBUG = os.environ.get("FLASK_DEBUG", "0") == "1"


# ── Atlas: análisis pesado y Gemini (un solo lugar donde se deciden) ──────────
# Dos banderas independientes, leídas del entorno en cada llamada (así un cambio en .env o un test
# se aplica al momento):
#   ATLAS_HEAVY_ANALYSIS_ENABLED  motor que lee el libro (análisis, familias, hallazgos automáticos, segundo plano)
#   ATLAS_GEMINI_ENABLED          lecturas con Gemini (ATLAS_GEMINI=0 sigue valiendo como alias antiguo)
# Si no están definidas: APAGADAS en un servidor publicado (Render: la variable RENDER; o BOOKTRACKER_ENV=production)
# y ENCENDIDAS en local / Cloud Run (donde se ponen en true a propósito). El Atlas manual (fichas, citas, notas,
# vistas, grafos) no depende de ninguna: sigue funcionando siempre.
_FALSE = ("0", "false", "off", "no")
_TRUE = ("1", "true", "on", "yes")


def is_hosted_lite():
    """True en el servicio gratuito publicado (Render: 512 MB, 0,1 CPU): ahí el análisis pesado parte apagado."""
    env = os.environ
    return bool((env.get("RENDER") or "").strip()) or (env.get("BOOKTRACKER_ENV") or "").strip().lower() in ("production", "prod")


def _atlas_flag(*names):
    """Primera variable definida y reconocible entre `names`; si ninguna, encendida salvo en el servidor publicado."""
    for name in names:
        raw = (os.environ.get(name) or "").strip().lower()
        if raw in _TRUE:
            return True
        if raw in _FALSE:
            return False
    return not is_hosted_lite()


def atlas_heavy_enabled():
    return _atlas_flag("ATLAS_HEAVY_ANALYSIS_ENABLED")


def atlas_gemini_enabled():
    return _atlas_flag("ATLAS_GEMINI_ENABLED", "ATLAS_GEMINI")


ANALYSIS_DISABLED_MESSAGE = "El análisis automático solo está disponible en la versión local."


def atlas_capabilities():
    """Lo que el frontend necesita saber para ocultar o explicar los botones de análisis."""
    return {"heavyAnalysis": atlas_heavy_enabled(), "gemini": atlas_gemini_enabled(), "message": ANALYSIS_DISABLED_MESSAGE}
