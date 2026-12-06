import { Link } from 'react-router'
import { Wordmark } from '../components/layout/AppShell'

/** Public page (no login): what BookTracker stores and how to remove it. */
export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-12">
      <Wordmark />
      <h1 className="mt-10 font-display text-[2.6rem] leading-tight font-light">Política de privacidad</h1>
      <div className="mt-6 space-y-5 font-serif text-[1.08rem] leading-relaxed text-ink-2">
        <p>BookTracker es un proyecto personal y educativo para llevar el registro de tus lecturas, escribir, guardar poesía y leer tus propios libros. Esta página explica qué datos guardamos y cómo borrarlos.</p>
        <h2 className="font-display text-2xl text-ink">Qué datos guardamos</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>Al iniciar sesión con Google: tu correo electrónico y tu nombre, solo para identificar tu cuenta. No accedemos a tu Gmail, contactos ni Drive.</li>
          <li>Lo que tú creas en la app: libros, listas, reseñas, tu perfil lector, tus escritos, imágenes, audios y libros del Estudio, tu colección de poesía y lo que compartes en la Tertulia (amistades, cartas, obsequios y publicaciones).</li>
          <li>Los libros que subes (EPUB, PDF…): son copias personales tuyas, en un almacén privado. También guardamos tu posición de lectura, tus subrayados y tus notas. Nadie más puede abrirlos, no se comparten por la Tertulia y no van en la exportación de datos (solo los datos). Al borrar un libro o su archivo, el archivo se elimina del almacén.</li>
          <li>Tu actividad de lectura: qué fichas y poemas abres y cuánto tiempo, qué sugerencias aparecen en pantalla, qué géneros y temas exploras, gestos de lectura (por ejemplo, pasar de página o detenerte en un pasaje) y cuándo guardas, terminas o compartes algo. Solo sirve para ajustar tus sugerencias. No guardamos lo que escribes en tus notas ni el texto de los poemas en este historial, y se borra pasado un año (salvo lo que guardas en tu colección). Puedes apagarlo en tu perfil con «Aprender de mi actividad».</li>
        </ul>
        <h2 className="font-display text-2xl text-ink">Quién puede verlos</h2>
        <p>Solo tú, salvo lo que decidas compartir en la Tertulia. Si activas que tus lecturas orienten las sugerencias de tus amigos, los libros que valoras bien pueden subir en las suyas sin tu nombre; viene desactivado. No vendemos tus datos ni usamos publicidad.</p>
        <h2 className="font-display text-2xl text-ink">Lo que compartes en la Tertulia</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li>Todo lo que compartes es una <strong>copia congelada</strong> que se guarda en nuestra base de datos: un escrito publicado, un libro publicado (con sus capítulos, portada, imágenes y audios), una carta o un libro enviado. Cambiar o borrar el original en tu estudio no cambia ni borra la copia.</li>
          <li>Publicar un escrito o un libro es siempre una decisión tuya, con audiencia <em>Privado</em> o <em>Amigos</em>. Puedes retirarlo o eliminarlo cuando quieras: deja de verlo cualquiera que no seas tú.</li>
          <li>Lo que ya has <strong>enviado</strong> (cartas y libros) pertenece al buzón de quien lo recibe. No puedes recuperarlo ni borrarlo de su buzón. Si dejáis de ser amigos o alguien bloquea al otro, un libro enviado deja de estar disponible para quien lo recibió (se conserva por si la amistad vuelve) y una carta ya entregada sigue siendo suya.</li>
          <li>La <strong>descarga</strong> de un libro publicado o enviado (PDF y EPUB) la decide su autor y viene desactivada. Cuando no está permitida, el servidor se niega a entregar el EPUB y la app oculta el PDF. Pero quien puede leer un texto puede copiarlo: el PDF lo genera el propio navegador de quien lee, a partir de lo que ya puede ver, y no podemos impedirlo técnicamente. Comparte solo con quien confíes.</li>
          <li>Las imágenes y los audios de un libro compartido solo se sirven a quien tiene permiso para leerlo y ha iniciado sesión; no tienen enlace público.</li>
        </ul>
        <h2 className="font-display text-2xl text-ink">Dónde se guardan</h2>
        <p>En Supabase (base de datos, autenticación y almacén privado de tus archivos). Para mostrar libros y poemas consultamos servicios públicos como Open Library, Wikisource, Wikidata y PoetryDB, a los que no enviamos tus datos personales.</p>
        <h2 className="font-display text-2xl text-ink">Cómo borrar tus datos</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>«Borrar todos mis datos»</strong> (en tu perfil) elimina tu biblioteca, tus listas, reseñas, tu actividad de lectura y tu perfil literario, y los archivos de libros que subiste. <strong>No toca</strong> tu Writer&apos;s Studio (escritos, imágenes, audios, libros por categoría) ni lo que hayas publicado o enviado en la Tertulia. Antes puedes exportar una copia de tu biblioteca y de tus escritos.</li>
          <li><strong>Eliminar la cuenta</strong> no se hace desde la app: escribe a quien administra la app y la borraremos. Al borrarla desaparece todo lo tuyo (biblioteca, estudio, perfil, amistades), se retiran y se eliminan tus escritos y libros publicados con sus copias, y se borran tus reacciones y respuestas.</li>
          <li>Lo que ya enviaste a otras personas <strong>se conserva</strong> en su buzón: las cartas y los libros enviados siguen siendo suyos, con tu nombre tal como lo habías puesto al enviarlos.</li>
          <li>Las copias de seguridad automáticas del proveedor de base de datos pueden conservar datos borrados durante un tiempo limitado antes de desaparecer.</li>
        </ul>
      </div>
      <Link to="/" className="btn mt-10">Volver a BookTracker</Link>
    </div>
  )
}
