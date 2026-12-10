"""
Planes lectores: recorridos curados de obras reales, en un orden pensado, que se
pueden agregar completos a la biblioteca (una lista + cada libro en «Quiero leerlo»).

Los planes son datos fijos (nada se guarda en la base hasta que el lector agrega
uno). Cada obra lleva título y autor tal como se buscan en el catálogo; las
portadas y los datos bibliográficos salen de Open Library / Google Books, nunca
se inventan. El orden de la lista de planes sí se ajusta al gusto del lector,
con el mismo `Taste` que usa el recomendador.
"""
import threading
import time

from . import catalog
from .taxonomy import genre_label, theme_label
from .text import fold, same_author

PLANS = [
    {
        "key": "distopias",
        "title": "Distopías",
        "emoji": "🕯️",
        "color": "#7A3B2E",
        "blurb": "Sociedades que prometían orden y terminaron vigilando, prohibiendo o adormeciendo. De los clásicos del siglo XX a las voces recientes.",
        "genres": ["distopia", "ciencia-ficcion"],
        "themes": ["poder", "libertad", "tecnologia", "sociedad"],
        "works": [
            ("Nosotros", "Yevgueni Zamiatin", 1924, "La semilla de todas las demás: un Estado matemático donde hasta el amor se programa."),
            ("Un mundo feliz", "Aldous Huxley", 1932, "El control por el placer, no por el miedo."),
            ("1984", "George Orwell", 1949, "El control por el miedo y por las palabras. El más citado, por algo."),
            ("Fahrenheit 451", "Ray Bradbury", 1953, "Una sociedad que quema libros porque ya nadie los echa de menos."),
            ("La naranja mecánica", "Anthony Burgess", 1962, "¿Se puede curar la violencia quitando la libertad de elegir?"),
            ("El cuento de la criada", "Margaret Atwood", 1985, "Una teocracia que reduce a las mujeres a su función. Escrita con una calma que inquieta."),
            ("Ensayo sobre la ceguera", "José Saramago", 1995, "Una epidemia de ceguera y lo que queda de la civilización cuando se apagan las luces."),
            ("Nunca me abandones", "Kazuo Ishiguro", 2005, "La distopía más silenciosa: sin tiranos visibles, solo una verdad que se aprende tarde."),
            ("La carretera", "Cormac McCarthy", 2006, "Después del final del mundo, un padre y un hijo. Para cerrar el recorrido."),
        ],
    },
    {
        "key": "realismo-magico",
        "title": "Realismo mágico",
        "emoji": "🦋",
        "color": "#B8832F",
        "blurb": "Lo extraordinario contado con la misma naturalidad que lo cotidiano. Un viaje por América Latina, de Rulfo a García Márquez.",
        "genres": ["contemporanea", "clasicos"],
        "themes": ["memoria", "familia", "mitos", "tiempo"],
        "works": [
            ("Ficciones", "Jorge Luis Borges", 1944, "Laberintos, bibliotecas infinitas y realidades que se pliegan sobre sí mismas."),
            ("El reino de este mundo", "Alejo Carpentier", 1949, "Haití, la revolución y el prólogo que bautizó «lo real maravilloso»."),
            ("Pedro Páramo", "Juan Rulfo", 1955, "Un pueblo de muertos que murmuran. Breve, y se relee toda la vida."),
            ("Aura", "Carlos Fuentes", 1962, "Una casa oscura, una joven que envejece y un tiempo que no corre en línea recta."),
            ("Cien años de soledad", "Gabriel García Márquez", 1967, "La cumbre del género: Macondo, los Buendía y todo lo que se repite."),
            ("Crónica de una muerte anunciada", "Gabriel García Márquez", 1981, "Todos sabían que iba a pasar. Un crimen contado como un rumor."),
            ("La casa de los espíritus", "Isabel Allende", 1982, "Tres generaciones de mujeres, política y clarividencia."),
            ("Como agua para chocolate", "Laura Esquivel", 1989, "La cocina como lenguaje del deseo, y lo que pasa cuando se cocina con rabia."),
        ],
    },
    {
        "key": "existencialismo",
        "title": "Existencialismo",
        "emoji": "🌙",
        "color": "#3E5266",
        "blurb": "Qué hacemos con una vida sin guion. Novelas y ensayos para pensar la libertad, el absurdo y la muerte, sin necesidad de saber filosofía.",
        "genres": ["filosofia", "clasicos"],
        "themes": ["existencialismo", "muerte", "libertad", "soledad", "felicidad"],
        "works": [
            ("Memorias del subsuelo", "Fiódor Dostoyevski", 1864, "El origen: un hombre que se niega a ser engranaje, aunque le cueste todo."),
            ("La muerte de Iván Ilich", "León Tolstói", 1886, "Una vida correcta y vacía, vista desde su final."),
            ("La metamorfosis", "Franz Kafka", 1915, "Despertar convertido en insecto y comprobar cuánto valías para los demás."),
            ("La náusea", "Jean-Paul Sartre", 1938, "El vértigo de existir sin motivo, contado en un diario."),
            ("El extranjero", "Albert Camus", 1942, "Un hombre que no finge sentimientos que no tiene. Y la sociedad se lo cobra."),
            ("El mito de Sísifo", "Albert Camus", 1942, "El ensayo hermano: ¿vale la pena vivir sin sentido garantizado?"),
            ("La peste", "Albert Camus", 1947, "La respuesta en forma de novela: hacer lo que toca, juntos."),
            ("El hombre en busca de sentido", "Viktor Frankl", 1946, "Lo vivido en los campos y lo que enseña sobre el porqué de seguir."),
        ],
    },
    {
        "key": "rusos",
        "title": "Los grandes rusos",
        "emoji": "❄️",
        "color": "#4B5A44",
        "blurb": "Novelas largas que valen cada página: culpa, fe, amor y sociedad. Empieza por lo breve y sube hacia las grandes.",
        "genres": ["clasicos", "drama"],
        "themes": ["fe", "amor", "sociedad", "identidad"],
        "works": [
            ("Almas muertas", "Nikolái Gógol", 1842, "Una estafa grotesca que retrata a toda una sociedad."),
            ("Padres e hijos", "Iván Turguénev", 1862, "El choque de generaciones y la palabra «nihilista»."),
            ("Crimen y castigo", "Fiódor Dostoyevski", 1866, "Un crimen y la conciencia que no deja dormir."),
            ("Anna Karénina", "León Tolstói", 1877, "Un amor imposible y, a su lado, la vida entera de un país."),
            ("Los hermanos Karamázov", "Fiódor Dostoyevski", 1880, "La novela total: fe, duda, padres e hijos. Para el final."),
            ("El maestro y Margarita", "Mijaíl Bulgákov", 1967, "El diablo visita Moscú. Sátira, amor y una novela dentro de otra."),
        ],
    },
    {
        "key": "ciencia-ficcion-esencial",
        "title": "Ciencia ficción esencial",
        "emoji": "🚀",
        "color": "#2F4A6B",
        "blurb": "Del monstruo de Shelley al ciberespacio: las novelas que definieron el género y todavía se leen con gusto.",
        "genres": ["ciencia-ficcion", "aventura"],
        "themes": ["tecnologia", "cosmos", "identidad", "mente"],
        "works": [
            ("Frankenstein", "Mary Shelley", 1818, "Donde empieza todo: la criatura, su creador y la responsabilidad de crear."),
            ("Crónicas marcianas", "Ray Bradbury", 1950, "Marte como espejo melancólico de la Tierra."),
            ("Fundación", "Isaac Asimov", 1951, "Un imperio que cae y la ciencia que intenta predecirlo."),
            ("Solaris", "Stanisław Lem", 1961, "Un océano pensante y la imposibilidad de comunicarnos con lo ajeno."),
            ("Dune", "Frank Herbert", 1965, "Política, ecología y mesianismo en un planeta de arena."),
            ("La mano izquierda de la oscuridad", "Ursula K. Le Guin", 1969, "Un mundo sin género fijo y una amistad que lo atraviesa."),
            ("Neuromante", "William Gibson", 1984, "El ciberespacio antes de internet. Origen del cyberpunk."),
        ],
    },
    {
        "key": "filosofia-primeros-pasos",
        "title": "Filosofía: primeros pasos",
        "emoji": "🏛️",
        "color": "#6B5B3A",
        "blurb": "Seis textos breves o muy legibles para entrar en el pensamiento sin perderse: de Sócrates a Nietzsche.",
        "genres": ["filosofia"],
        "themes": ["felicidad", "libertad", "existencialismo", "mente"],
        "works": [
            ("Apología de Sócrates", "Platón", -399, "El juicio de Sócrates, en una hora de lectura. Donde empieza preguntar."),
            ("Ética a Nicómaco", "Aristóteles", -340, "Qué es vivir bien. Se puede leer a trozos."),
            ("Sobre la brevedad de la vida", "Séneca", 49, "Una carta contra perder el tiempo que sigue sonando actual."),
            ("Meditaciones", "Marco Aurelio", 180, "El diario íntimo de un emperador estoico."),
            ("Discurso del método", "René Descartes", 1637, "Dudar de todo para empezar de cero."),
            ("Así habló Zaratustra", "Friedrich Nietzsche", 1883, "Filosofía contada como poema, para cerrar con fuerza."),
        ],
    },
]

PLAN_BY_KEY = {p["key"]: p for p in PLANS}


def _work(w):
    title, author, year, note = w
    return {"title": title, "author": author, "year": year, "note": note}


def works_of(plan):
    return [_work(w) for w in plan["works"]]


def summary(plan):
    return {
        "key": plan["key"], "title": plan["title"], "emoji": plan["emoji"], "color": plan["color"],
        "blurb": plan["blurb"], "count": len(plan["works"]),
        "genres": plan["genres"], "themes": plan["themes"],
        "authors": [w[1] for w in plan["works"][:3]],
    }


# ─── affinity (shares the recommender's Taste) ───────────────────────────────


def _affinity(plan, taste):
    gmax = max([v for v in taste.genre_w.values() if v > 0] or [1.0])
    tmax = max([v for v in taste.theme_w.values() if v > 0] or [1.0])
    g = sum(max(0.0, taste.genre_w.get(k, 0.0)) / gmax for k in plan["genres"]) / len(plan["genres"])
    t = sum(max(0.0, taste.theme_w.get(k, 0.0)) / tmax for k in plan["themes"]) / len(plan["themes"])
    return 0.6 * g + 0.4 * t


def _reason(plan, taste):
    liked_genres = [k for k in plan["genres"] if taste.genre_w.get(k, 0) > 0]
    liked_themes = [k for k in plan["themes"] if taste.theme_w.get(k, 0) > 0]
    if liked_genres:
        return f"Encaja con tu gusto por {genre_label(liked_genres[0]).lower()}."
    if liked_themes:
        return f"Explora {theme_label(liked_themes[0]).lower()}, un tema que te interesa."
    return None


def ranked(taste):
    """Plans in the reader's order of affinity (the written order if nothing is known yet)."""
    scored = [(_affinity(p, taste), -i, p) for i, p in enumerate(PLANS)]
    scored.sort(key=lambda x: (-x[0], -x[1]))
    out = []
    for s, _, p in scored:
        item = summary(p)
        item["reason"] = _reason(p, taste) if s > 0 else None
        out.append(item)
    return out


# ─── resolving a work against the real catalog ───────────────────────────────

_cache = {}
_lock = threading.Lock()
_TTL = 6 * 3600


def _pick(results, work):
    """The catalog result that is this work: same author, then the closest title."""
    want = fold(work["title"])
    best, best_score = None, 0
    for r in results:
        if not any(same_author(a, work["author"]) for a in r.get("authors") or []):
            continue
        got = fold(r.get("title"))
        score = 3 if got == want else 2 if (want in got or got in want) else 1
        if r.get("coverUrl"):
            score += 0.5
        if score > best_score:
            best, best_score = r, score
    return best


def resolve(work, lang="es"):
    """Real catalog data for one work, or None when the sources do not answer."""
    key = (work["title"], work["author"], lang)
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < _TTL:
            return hit[1]
    try:
        found = catalog.search(f'{work["title"]} {work["author"]}', lang, limit=8)["items"]
    except Exception as exc:  # the plan still shows; the work simply has no cover yet
        print(f"[plans] resolve failed for {work['title']}: {exc}")
        return None
    picked = _pick(found, work)
    if picked:  # a miss is not cached: the next visit tries again
        with _lock:
            _cache[key] = (now, picked)
    return picked


def resolve_many(works, lang="es"):
    results = catalog.run_parallel([(resolve, (w, lang), {}) for w in works])
    return list(results)
