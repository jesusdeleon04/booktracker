"""
Retos de lectura: datos escritos a mano (sin IA) y los evaluadores que los verifican.

El catálogo vive aquí, no en la base. Lo único que se guarda por lector es `ReaderChallenge`
(estado, desde cuándo cuenta, sellos manuales, ciclos). El progreso de los retos *auto* se
calcula cada vez que se lee, a partir de lo que el app ya registra; solo se estampa
`completed_at` la primera vez que se cumple. Nada aquí depende de lo que hagan otros lectores.

Campos de cada reto: key, title, blurb, branch, kind (auto|manual), goal, requires.
`requires` (retos previos) queda vacío por ahora: lo usará la vista de «niebla».
"""
from datetime import date, datetime, timedelta

from models import Book, BookHighlight, ReaderChallenge, ReaderEvent, Shelf, ShelfItem, db
from social_models import BookGift, BookCopy, SharedBook

from .text import fold

BRANCHES = [
    {"key": "constancia", "title": "Constancia"},
    {"key": "exploracion", "title": "Exploración"},
    {"key": "mirada", "title": "Mirada atenta"},
    {"key": "cuaderno", "title": "Cuaderno"},
    {"key": "compartir", "title": "Compartir"},
]


def _c(key, title, blurb, branch, kind, goal=1, requires=None):
    return {"key": key, "title": title, "blurb": blurb, "branch": branch, "kind": kind, "goal": goal,
            "requires": list(requires or [])}


CHALLENGES = [
    # Constancia
    _c("prologo", "Prólogo", "Termina el primer libro de tu biblioteca.", "constancia", "auto"),
    _c("siete-noches", "Siete noches", "Siete días seguidos con lectura. Con «Aprender de mi actividad» activado se cuenta solo; si no, marca cada noche.", "constancia", "auto", 7),
    _c("fogata", "Fogata", "Termina un libro que empezaste hace una semana o más.", "constancia", "auto"),
    _c("un-solo-aliento", "Un solo aliento", "Un libro de 150 páginas o menos, empezado y terminado el mismo día.", "constancia", "auto"),
    _c("texto-largo", "Texto largo", "Termina un libro de 500 páginas o más.", "constancia", "auto"),
    _c("doble-o-nada", "Doble o nada", "En un mismo mes, termina uno ligero (menos de 200 páginas) y uno denso (400 o más).", "constancia", "auto", 2),
    _c("cafe-de-la-manana", "El café de la mañana", "Cinco minutos de lectura antes de mirar el teléfono. Marca la mañana en que lo logres.", "constancia", "manual"),
    # Exploración
    _c("tres-reinos", "Tres reinos", "Termina libros de tres géneros distintos.", "exploracion", "auto", 3),
    _c("fuera-de-tu-zona", "Fuera de tu zona", "Termina un libro de un género que no marcaste en tu perfil.", "exploracion", "auto"),
    _c("clasico-y-actual", "Clásico y actual", "Dos lecturas terminadas del mismo género: una anterior a 1950 y otra posterior al 2000.", "exploracion", "auto", 2),
    _c("despejar-la-niebla", "Despejar la niebla", "Termina tres libros de un mismo plan lector.", "exploracion", "auto", 3),
    _c("a-ciegas", "A ciegas por el título", "Elige un libro solo por su título, sin leer la contraportada. Márcalo al terminarlo.", "exploracion", "manual"),
    _c("voces-de-otra-latitud", "Voces de otra latitud", "Lee a alguien de un país y una tradición que no sueles leer.", "exploracion", "manual"),
    _c("hallazgo-del-archivo", "El hallazgo del archivo", "Rescata de tu lista un libro que llevaba mucho tiempo esperando, y léelo.", "exploracion", "manual"),
    # Mirada atenta
    _c("cazador-de-motivos", "Cazador de motivos", "Anota tres veces un motivo que se repite en un libro: un objeto, un color, un gesto.", "mirada", "manual", 3),
    _c("giro-o-fisura", "El giro o la fisura", "Señala el momento exacto en que un libro cambia de rumbo.", "mirada", "manual"),
    _c("voces-y-silencios", "Voces y silencios", "Anota qué calla un personaje y qué dice de él ese silencio.", "mirada", "manual"),
    _c("mapa-de-lugares", "Mapa de lugares", "Marca tres lugares de un libro y cómo cambia cada uno.", "mirada", "manual", 3),
    _c("eco-entre-mundos", "Eco entre mundos", "Encuentra el eco entre dos libros de tu biblioteca. Marca cada uno con su libro.", "mirada", "manual", 2),
    # Cuaderno
    _c("frase-que-se-queda", "La frase que se queda", "Un subrayado con tu nota, en un libro leído en la Sala de lectura.", "cuaderno", "auto"),
    _c("forjador-de-citas", "Forjador de citas", "Cinco subrayados repartidos en al menos tres libros.", "cuaderno", "auto", 5),
    _c("grimorio", "Grimorio", "Una nota o una reseña en cinco libros distintos.", "cuaderno", "auto", 5),
    _c("micro-reflexion", "Micro-reflexión", "Escribe una reseña de una a cinco líneas al terminar un libro.", "cuaderno", "auto"),
    _c("nueva-partida", "Nueva partida+", "Relee un libro y compara qué cambió en ti. Marca la relectura.", "cuaderno", "manual"),
    # Compartir
    _c("mensajero", "El mensajero", "Recomienda un libro que ya terminaste a alguien de tu círculo.", "compartir", "auto"),
    _c("duelo-amistoso", "Duelo amistoso", "Lee el mismo libro que una amistad y comparen al terminar.", "compartir", "manual"),
    _c("lectura-en-voz-alta", "Lectura en voz alta", "Léele unas páginas a alguien.", "compartir", "manual"),
]
BY_KEY = {c["key"]: c for c in CHALLENGES}
BRANCH_KEYS = {b["key"] for b in BRANCHES}

STATES = ("active", "paused", "done")


# ── the reader's data, loaded once per request ────────────────────────────

class Ctx:
    def __init__(self, user_id, profile=None):
        self.user_id = user_id
        self.books = Book.query.filter_by(user_id=user_id).all()
        self.by_id = {b.id: b for b in self.books}
        self.highlights = BookHighlight.query.filter_by(user_id=user_id).all()
        self.profile_genres = set((getattr(profile, "genres", None) or []))
        self.learn = bool(getattr(profile, "learn_from_activity", True)) if profile is not None else True
        self._events = None
        self._shelves = None
        self._sent = None

    def events(self):
        if self._events is None:
            self._events = ReaderEvent.query.filter(
                ReaderEvent.user_id == self.user_id, ReaderEvent.item_type == "book",
                ReaderEvent.kind.in_(("open", "dwell"))).all()
        return self._events

    def plan_shelves(self):
        """{plan title: [book ids]} for the shelves the plans created."""
        if self._shelves is None:
            from . import reading_plans

            titles = {p["title"] for p in reading_plans.PLANS}
            out = {}
            for shelf in Shelf.query.filter(Shelf.user_id == self.user_id, Shelf.name.in_(titles)).all():
                out[shelf.name] = [i.book_id for i in ShelfItem.query.filter_by(shelf_id=shelf.id).all()]
            self._shelves = out
        return self._shelves

    def sent(self):
        """[(folded title, date)] of what the reader recommended or gave."""
        if self._sent is None:
            rows = [(fold(s.title), _day(s.created_at)) for s in SharedBook.query.filter_by(sender_id=self.user_id).all()]
            gifts = (db.session.query(BookCopy.title, BookGift.sent_at).join(BookGift, BookGift.copy_id == BookCopy.id)
                     .filter(BookGift.sender_id == self.user_id).all())
            rows += [(fold(t), _day(d)) for t, d in gifts]
            self._sent = rows
        return self._sent


def _day(dt):
    return dt.date().isoformat() if dt else None


def _after(day, since):
    """A date string counts when there is no `since`, or it is on/after it. No date: only with no `since`."""
    if not since:
        return True
    return bool(day) and day[:10] >= since


def _parse(day):
    try:
        return date.fromisoformat((day or "")[:10])
    except ValueError:
        return None


def _finished(ctx, since):
    """Read books that count: finished on/after `since`."""
    return [b for b in ctx.books if b.status == "read" and _after(b.finished_at, since)]


def _ev(books):
    return [{"bookId": b.id, "title": b.title} for b in books]


def _res(count, goal, evidence=None, done=None, detail=None):
    count = max(0, min(count, goal))
    return {"count": count, "done": count >= goal if done is None else done, "evidence": evidence or [], "detail": detail}


# ── evaluators (auto) ─────────────────────────────────────────────────────

def _prologo(ctx, since, goal):
    got = sorted(_finished(ctx, since), key=lambda b: b.finished_at or "9")[:1]
    return _res(len(got), goal, _ev(got))


def _longest_run(days):
    best = run = 0
    prev = None
    for d in sorted(days):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        best, prev = max(best, run), d
    return best


def _siete_noches(ctx, since, goal):
    days = {e.created_at.date() for e in ctx.events() if e.created_at and _after(_day(e.created_at), since)}
    return _res(_longest_run(days), goal)


def _fogata(ctx, since, goal):
    hit = []
    for b in _finished(ctx, since):
        a, z = _parse(b.started_at), _parse(b.finished_at)
        if a and z and (z - a).days >= 7:
            hit.append(b)
    return _res(len(hit), goal, _ev(hit[:3]))


def _un_solo_aliento(ctx, since, goal):
    hit = [b for b in _finished(ctx, since)
           if b.page_count and b.page_count <= 150 and b.started_at and b.started_at == b.finished_at]
    return _res(len(hit), goal, _ev(hit[:3]))


def _texto_largo(ctx, since, goal):
    hit = [b for b in _finished(ctx, since) if (b.page_count or 0) >= 500]
    return _res(len(hit), goal, _ev(hit[:3]))


def _doble_o_nada(ctx, since, goal):
    months = {}
    for b in _finished(ctx, since):
        if b.finished_at and b.page_count:
            months.setdefault(b.finished_at[:7], []).append(b)
    best, ev = 0, []
    for books in months.values():
        light = [b for b in books if b.page_count < 200]
        dense = [b for b in books if b.page_count >= 400]
        n = bool(light) + bool(dense)
        if n > best:
            best, ev = n, _ev(light[:1] + dense[:1])
    return _res(best, goal, ev)


def _match(books_by_genre_options):
    """Largest set of books that can each stand for a different genre (augmenting paths)."""
    owner = {}

    def place(book, seen):
        for g in books_by_genre_options[book]:
            if g in seen:
                continue
            seen.add(g)
            if g not in owner or place(owner[g], seen):
                owner[g] = book
                return True
        return False

    for book in books_by_genre_options:
        place(book, set())
    return owner


def _tres_reinos(ctx, since, goal):
    opts = {b.id: [g for g in (b.genres or [])] for b in _finished(ctx, since) if b.genres}
    owner = _match(opts)
    books = [ctx.by_id[i] for i in dict.fromkeys(owner.values())]
    return _res(len(owner), goal, _ev(books[:goal]))


def _fuera_de_tu_zona(ctx, since, goal):
    if not ctx.profile_genres:
        return _res(0, goal, detail="Aún no marcas géneros en tu perfil.")
    hit = [b for b in _finished(ctx, since) if b.genres and not (set(b.genres) & ctx.profile_genres)]
    return _res(len(hit), goal, _ev(hit[:3]))


def _clasico_y_actual(ctx, since, goal):
    by_genre = {}
    for b in _finished(ctx, since):
        for g in b.genres or []:
            by_genre.setdefault(g, []).append(b)
    best, ev = 0, []
    for books in by_genre.values():
        old = [b for b in books if b.year and b.year < 1950]
        new = [b for b in books if b.year and b.year > 2000]
        n = bool(old) + bool(new)
        if n > best:
            best, ev = n, _ev(old[:1] + new[:1])
    return _res(best, goal, ev, detail="Tú confirmas que de verdad fueron dos lecturas distintas." if best else None)


def _despejar_niebla(ctx, since, goal):
    fin = {b.id for b in _finished(ctx, since)}
    best, ev = 0, []
    for title, ids in ctx.plan_shelves().items():
        read = [i for i in ids if i in fin]
        if len(read) > best:
            best, ev = len(read), _ev([ctx.by_id[i] for i in read[:goal]])
    return _res(best, goal, ev)


def _frase(ctx, since, goal):
    hit = [h for h in ctx.highlights if (h.note or "").strip() and _after(_day(h.created_at), since)]
    books = [ctx.by_id[h.book_id] for h in hit if h.book_id in ctx.by_id]
    return _res(len(hit), goal, _ev(books[:1]))


def _forjador(ctx, since, goal):
    hs = [h for h in ctx.highlights if _after(_day(h.created_at), since)]
    books = {h.book_id for h in hs}
    ok = len(hs) >= goal and len(books) >= 3
    count = min(len(hs), goal) if ok else min(len(hs), goal - 1)
    ev = _ev([ctx.by_id[i] for i in books if i in ctx.by_id][:5])
    return _res(count, goal, ev, done=ok, detail=f"{len(hs)} subrayados en {len(books)} libros")


def _grimorio(ctx, since, goal):
    hit = [b for b in ctx.books if ((b.notes or "").strip() or (b.review or "").strip())
           and _after(_day(b.updated_at), since)]
    return _res(len(hit), goal, _ev(hit[:goal]))


def _micro(ctx, since, goal):
    hit = []
    for b in _finished(ctx, since):
        lines = [l for l in (b.review or "").splitlines() if l.strip()]
        if 1 <= len(lines) <= 5:
            hit.append(b)
    return _res(len(hit), goal, _ev(hit[:3]))


def _mensajero(ctx, since, goal):
    sent = {t: d for t, d in ctx.sent() if _after(d, since)}
    hit = [b for b in ctx.books if b.status == "read" and fold(b.title) in sent]
    return _res(len(hit), goal, _ev(hit[:3]))


EVALUATORS = {
    "prologo": _prologo, "siete-noches": _siete_noches, "fogata": _fogata, "un-solo-aliento": _un_solo_aliento,
    "texto-largo": _texto_largo, "doble-o-nada": _doble_o_nada, "tres-reinos": _tres_reinos,
    "fuera-de-tu-zona": _fuera_de_tu_zona, "clasico-y-actual": _clasico_y_actual,
    "despejar-la-niebla": _despejar_niebla, "frase-que-se-queda": _frase, "forjador-de-citas": _forjador,
    "grimorio": _grimorio, "micro-reflexion": _micro, "mensajero": _mensajero,
}


def effective_kind(ch, ctx):
    """«Siete noches» is automatic only when the reader lets the app learn from their activity."""
    if ch["key"] == "siete-noches" and not ctx.learn:
        return "manual"
    return ch["kind"]


def manual_progress(ch, row):
    marks = (row.marks if row else None) or []
    if ch["key"] == "eco-entre-mundos":
        n = len({m.get("bookId") for m in marks if m.get("bookId")})
    else:
        n = len(marks)
    return _res(n, ch["goal"], [{"bookId": m.get("bookId")} for m in marks if m.get("bookId")][:5])


def evaluate(ch, ctx, row):
    """Progress of one challenge for this reader: {count, done, evidence, detail}."""
    if effective_kind(ch, ctx) == "manual":
        return manual_progress(ch, row)
    since = row.since if row else None
    return EVALUATORS[ch["key"]](ctx, since, ch["goal"])


# ── what the API shows ────────────────────────────────────────────────────

def _iso(dt):
    return dt.isoformat() if dt else None


def settle(ctx, rows):
    """Stamp `completed_at` (and one more cycle) the first time an accepted challenge is met."""
    changed = False
    for row in rows.values():
        ch = BY_KEY.get(row.challenge_key)
        if not ch or row.state != "active":
            continue
        if evaluate(ch, ctx, row)["done"]:
            row.state, row.completed_at = "done", datetime.utcnow()
            row.cycles = (row.cycles or 0) + 1
            changed = True
    if changed:
        db.session.commit()


def view(ctx, ch, row):
    kind = effective_kind(ch, ctx)
    out = {"key": ch["key"], "title": ch["title"], "blurb": ch["blurb"], "branch": ch["branch"], "kind": kind,
           "goal": ch["goal"], "requires": ch["requires"], "state": row.state if row else None,
           "cycles": (row.cycles if row else 0) or 0, "since": row.since if row else None,
           "marks": list((row.marks if row else None) or []),
           "startedAt": _iso(row.started_at) if row else None, "pausedAt": _iso(row.paused_at) if row else None,
           "completedAt": _iso(row.completed_at) if row else None}
    prog = evaluate(ch, ctx, row)
    out.update(count=prog["count"], evidence=prog["evidence"], detail=prog["detail"])
    if row is None and kind == "auto":  # what the history already gives, for «contar mi historial»
        out["historyCount"] = prog["count"]
        out["count"] = 0
        out["evidence"] = []
    if row is not None and row.state == "done":
        out["count"] = ch["goal"]
    return out


def overview(user_id, profile):
    ctx = Ctx(user_id, profile)
    rows = {r.challenge_key: r for r in ReaderChallenge.query.filter_by(user_id=user_id).all()}
    settle(ctx, rows)
    return {"branches": BRANCHES, "challenges": [view(ctx, ch, rows.get(ch["key"])) for ch in CHALLENGES]}


def one(user_id, profile, key):
    """The same view as one entry of `overview`, after settling."""
    ctx = Ctx(user_id, profile)
    rows = {r.challenge_key: r for r in ReaderChallenge.query.filter_by(user_id=user_id).all()}
    settle(ctx, rows)
    return view(ctx, BY_KEY[key], rows.get(key))
