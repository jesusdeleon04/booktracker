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
    {
        "key": "amores-de-novela",
        "title": "Amores de novela",
        "emoji": "💌",
        "color": "#A0485A",
        "blurb": "Romance de ayer y de hoy: amores que cuestan, se demoran o duran toda la vida. Para leer con el corazón abierto.",
        "genres": ["romance", "clasicos"],
        "themes": ["amor", "familia", "identidad"],
        "works": [
            ("Orgullo y prejuicio", "Jane Austen", 1813, "El amor que empieza con mal pie, con el mejor diálogo del género."),
            ("Jane Eyre", "Charlotte Brontë", 1847, "Una institutriz sin dinero y con carácter, y una casa con secretos."),
            ("Cumbres borrascosas", "Emily Brontë", 1847, "La pasión que se vuelve obsesión, en los páramos de Yorkshire."),
            ("Rebeca", "Daphne du Maurier", 1938, "Romance y misterio: la sombra de la primera esposa lo llena todo."),
            ("El amor en los tiempos del cólera", "Gabriel García Márquez", 1985, "Esperar medio siglo por un amor. Y por qué no es tan simple."),
            ("Un día", "David Nicholls", 2009, "Veinte años, un mismo día cada año. Divertida y dolorosa."),
            ("Yo antes de ti", "Jojo Moyes", 2012, "Una historia contemporánea que se lee de un tirón, con pañuelos cerca."),
        ],
    },
    {
        "key": "fe-y-literatura-catolica",
        "title": "Fe y literatura católica",
        "emoji": "✝️",
        "color": "#5B4B7A",
        "blurb": "De los santos a los novelistas: textos para rezar, dudar y entender la fe católica desde dentro. Algunos son de lectura espiritual, otros novelas.",
        "genres": ["filosofia", "clasicos"],
        "themes": ["fe", "muerte", "felicidad"],
        "works": [
            ("Confesiones", "San Agustín", 400, "El primer libro que cuenta una conversión desde la intimidad: «nos hiciste para ti»."),
            ("La imitación de Cristo", "Tomás de Kempis", 1418, "Breve y directo, uno de los libros más leídos de la historia cristiana."),
            ("Castillo interior", "Teresa de Ávila", 1577, "El alma como un castillo con muchas moradas, contado con humor y sencillez."),
            ("Historia de un alma", "Teresa de Lisieux", 1898, "El «caminito» de la confianza, escrito por una joven carmelita."),
            ("Ortodoxia", "G. K. Chesterton", 1908, "Una defensa de la fe llena de ingenio y paradojas."),
            ("Camino", "Josemaría Escrivá", 1939, "Puntos breves para meditar, en la vida diaria."),
            ("El poder y la gloria", "Graham Greene", 1940, "Un sacerdote perseguido y imperfecto en el México anticlerical. Novela magistral."),
            ("Silencio", "Shusaku Endo", 1966, "Misioneros en el Japón perseguido y el silencio de Dios. Exigente y inolvidable."),
        ],
    },
    {
        "key": "misterio-y-detectives",
        "title": "Detectives y enigmas",
        "emoji": "🔍",
        "color": "#3C4A4F",
        "blurb": "Del primer detective de la literatura a los grandes casos de Holmes y Christie: pistas, sospechosos y un giro final.",
        "genres": ["misterio", "thriller"],
        "themes": ["crimen", "mente", "poder"],
        "works": [
            ("Los crímenes de la calle Morgue", "Edgar Allan Poe", 1841, "El cuento que inventó la novela policial."),
            ("Estudio en escarlata", "Arthur Conan Doyle", 1887, "Donde Sherlock Holmes y Watson se conocen."),
            ("El sabueso de los Baskerville", "Arthur Conan Doyle", 1902, "Una maldición familiar en los páramos. La más famosa de Holmes."),
            ("El halcón maltés", "Dashiell Hammett", 1930, "El detective duro y la novela negra, en estado puro."),
            ("Asesinato en el Orient Express", "Agatha Christie", 1934, "Un tren detenido por la nieve y un crimen con todos sospechosos."),
            ("Y no quedó ninguno", "Agatha Christie", 1939, "Diez invitados en una isla. El misterio de aislamiento perfecto."),
            ("El nombre de la rosa", "Umberto Eco", 1980, "Crimen en un monasterio medieval, con filosofía y bibliotecas secretas."),
        ],
    },
    {
        "key": "mundos-de-fantasia",
        "title": "Mundos de fantasía",
        "emoji": "🐉",
        "color": "#4A6B3A",
        "blurb": "Magia, viajes y mundos con mapa propio. De los clásicos que fundaron el género a las sagas que lo renovaron.",
        "genres": ["fantasia", "aventura"],
        "themes": ["mitos", "viajes", "poder"],
        "works": [
            ("El hobbit", "J. R. R. Tolkien", 1937, "La puerta de entrada a la Tierra Media: breve y encantadora."),
            ("El león, la bruja y el ropero", "C. S. Lewis", 1950, "El armario que lleva a Narnia, para cualquier edad."),
            ("El señor de los anillos", "J. R. R. Tolkien", 1954, "La gran épica de la fantasía moderna."),
            ("Un mago de Terramar", "Ursula K. Le Guin", 1968, "Un joven mago y su sombra: magia con consecuencias."),
            ("La princesa prometida", "William Goldman", 1973, "Aventura, humor y romance. Divertidísima."),
            ("Juego de tronos", "George R. R. Martin", 1996, "Política y guerra en un mundo sin héroes seguros."),
            ("El nombre del viento", "Patrick Rothfuss", 2007, "Un narrador cuenta su propia leyenda. Prosa cuidada y mucha magia."),
        ],
    },
    {
        "key": "terror-con-la-luz-encendida",
        "title": "Terror con la luz encendida",
        "emoji": "🦇",
        "color": "#4B2F3A",
        "blurb": "Monstruos clásicos y miedos más modernos. Para leer de noche… o mejor, de día.",
        "genres": ["terror", "misterio"],
        "themes": ["muerte", "mente", "familia"],
        "works": [
            ("El extraño caso del Dr. Jekyll y Mr. Hyde", "Robert Louis Stevenson", 1886, "El doble que todos llevamos dentro. Breve y perfecta."),
            ("Drácula", "Bram Stoker", 1897, "El vampiro original, contado en cartas y diarios."),
            ("Otra vuelta de tuerca", "Henry James", 1898, "¿Fantasmas o locura? La ambigüedad más famosa del género."),
            ("La llamada de Cthulhu", "H. P. Lovecraft", 1928, "El miedo cósmico: lo inmenso que no entendemos."),
            ("El resplandor", "Stephen King", 1977, "Un hotel aislado en invierno y una familia que se rompe."),
            ("Distancia de rescate", "Samanta Schweblin", 2014, "Terror contemporáneo en español: breve, tenso y perturbador."),
        ],
    },
    {
        "key": "poesia-en-espanol",
        "title": "Poesía en español para empezar",
        "emoji": "✒️",
        "color": "#6B4A5B",
        "blurb": "Ocho poetarios esenciales, de Bécquer a Pizarnik. Se leen despacio, a trozos, y se vuelven a abrir.",
        "genres": ["poesia"],
        "themes": ["amor", "muerte", "arte", "naturaleza"],
        "works": [
            ("Rimas", "Gustavo Adolfo Bécquer", 1871, "El romanticismo en voz baja: amor, ausencia y poesía."),
            ("Campos de Castilla", "Antonio Machado", 1912, "Paisaje, tiempo y España. «Caminante, no hay camino»."),
            ("Veinte poemas de amor y una canción desesperada", "Pablo Neruda", 1924, "El libro que lo hizo célebre, de amor y de despedida."),
            ("Altazor", "Vicente Huidobro", 1931, "El gran poema vanguardista: lenguaje que se rompe y vuela."),
            ("Poeta en Nueva York", "Federico García Lorca", 1940, "La ciudad como pesadilla, escrita por un granadino."),
            ("Piedra de sol", "Octavio Paz", 1957, "Un solo poema circular sobre el tiempo y el amor."),
            ("Árbol de Diana", "Alejandra Pizarnik", 1962, "Breve, intenso y desnudo. Una voz que no se olvida."),
        ],
    },
    {
        "key": "novelas-para-crecer",
        "title": "Novelas para crecer",
        "emoji": "🌱",
        "color": "#5B7A4B",
        "blurb": "Historias de adolescencia, de buscar quién eres y de lo que pasa al dejar de ser niño. Valen a cualquier edad.",
        "genres": ["contemporanea", "clasicos"],
        "themes": ["crecer", "identidad", "familia", "soledad"],
        "works": [
            ("Demian", "Hermann Hesse", 1919, "Un joven descubre que «hay dos mundos» y debe elegir el suyo."),
            ("El principito", "Antoine de Saint-Exupéry", 1943, "Un cuento para niños que habla a los adultos."),
            ("El guardián entre el centeno", "J. D. Salinger", 1951, "La voz inconfundible de Holden Caulfield."),
            ("Matar a un ruiseñor", "Harper Lee", 1960, "Justicia e infancia en un pueblo del sur de Estados Unidos."),
            ("Las ventajas de ser invisible", "Stephen Chbosky", 1999, "Cartas de un adolescente tímido. Sincera y tierna."),
            ("La ladrona de libros", "Markus Zusak", 2005, "Una niña, los libros y la Alemania nazi, narrados por la Muerte."),
        ],
    },
    {
        "key": "historia-para-curiosos",
        "title": "Historia para curiosos",
        "emoji": "📜",
        "color": "#7A5B3A",
        "blurb": "Libros de historia que se leen como relatos: del mundo entero a América Latina, sin necesidad de ser especialista.",
        "genres": ["historia"],
        "themes": ["guerra", "poder", "sociedad", "tiempo"],
        "works": [
            ("Breve historia del mundo", "Ernst Gombrich", 1936, "La historia contada como un cuento largo, para cualquiera."),
            ("Los cañones de agosto", "Barbara W. Tuchman", 1962, "El mes que desencadenó la Primera Guerra Mundial, hora a hora."),
            ("Las venas abiertas de América Latina", "Eduardo Galeano", 1971, "Cinco siglos de saqueo, escritos con fuerza poética."),
            ("Armas, gérmenes y acero", "Jared Diamond", 1997, "Por qué unos pueblos dominaron a otros: una explicación audaz."),
            ("Sapiens: de animales a dioses", "Yuval Noah Harari", 2011, "La historia de nuestra especie en un solo hilo."),
        ],
    },
    {
        "key": "ciencia-para-curiosos",
        "title": "Ciencia para curiosos",
        "emoji": "🔭",
        "color": "#2F5A6B",
        "blurb": "Del cosmos al cerebro: ciencia divulgada por quienes saben contarla, sin fórmulas y con mucho asombro.",
        "genres": ["ciencia"],
        "themes": ["cosmos", "naturaleza", "mente", "tiempo"],
        "works": [
            ("El gen egoísta", "Richard Dawkins", 1976, "La evolución vista desde los genes. Polémico y brillante."),
            ("Cosmos", "Carl Sagan", 1980, "Un viaje por el universo que contagia el asombro."),
            ("El hombre que confundió a su mujer con un sombrero", "Oliver Sacks", 1985, "Casos clínicos de neurología narrados con humanidad."),
            ("Breve historia del tiempo", "Stephen Hawking", 1988, "Agujeros negros y origen del universo, explicados sin ecuaciones."),
            ("Una breve historia de casi todo", "Bill Bryson", 2003, "Un recorrido ameno por toda la ciencia, con mucho humor."),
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
