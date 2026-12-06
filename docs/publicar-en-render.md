# Publicar Booktracker en Render

Estado: la app está lista para publicarse. Esta guía **no ejecuta nada por ti**: los comandos de git los lanzas tú.

## 1. Antes de empezar

- Supabase "booktracker" (`xoygqiwdvkpysiedeixr`) tiene aplicadas las **14 migraciones** de `supabase/migrations/` (comprobado contra el esquema real el **6 de diciembre de 2026**):
  - Ya estaban: las 8 primeras, hasta `book_files` (incluidas gustos, Gutenberg y el bucket `book-files`).
  - Aplicadas el 6 de diciembre de 2026: `studio_audio` (bucket `studio-audio`), `studio_books`, `libros_tertulia`, `libros_cuenta_borrada`, `libros_categorias` y `book_copies_look`.
  - `libros_cuenta_borrada` instala un trigger: al borrar una fila de `users` se eliminan sus libros publicados y sus copias congeladas (las enviadas como obsequio se conservan).
  - Esas seis quedaron registradas en Supabase con la hora de aplicación (`20261206210013` a `20261206210109`), no con el número del archivo: se reconocen por el nombre. Si algún día usas `supabase db push`, repara antes el historial con `supabase migration repair`.
  - Varias de sus tablas ya existían antes, creadas por fuera de las migraciones; por eso `download_allowed` en `published_books` y `book_gifts` no tiene valor por defecto en la base. La app siempre envía el valor.
- Esta guía supone que el trabajo está en la rama `sala-de-lectura` y que Render despliega desde `main`.

## 2. Llevar el trabajo a `main` (tú, en tu terminal)

```powershell
git status
git checkout main
git merge --no-ff sala-de-lectura
git push origin main
```

`git status` debe salir limpio salvo los archivos del prototipo Atlas (sin seguimiento: no se publican si no los añades).

## 3. Crear el servicio en Render

1. Render → **New → Blueprint** → elige el repositorio. Lee `render.yaml` (servicio web Docker, plan free, health check `/api/config`).
2. Rellena las variables que pide (los valores nunca van al repositorio):

| Variable | Para qué sirve |
|---|---|
| `BOOKTRACKER_AUTH` | `supabase`: activa el inicio de sesión con Google. Ya viene en el blueprint. |
| `SUPABASE_URL` | URL del proyecto Supabase. Ya viene en el blueprint. |
| `SUPABASE_PUBLISHABLE_KEY` | Clave **publishable** (`sb_publishable_…`) para que el servidor verifique sesiones y suba archivos con el JWT del lector. Nunca la secret ni `service_role`. |
| `VITE_SUPABASE_URL` | La misma URL, para el navegador (se incrusta al compilar). Ya viene. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | La misma clave publishable, para el navegador (se incrusta al compilar). |
| `DATABASE_URL` | Cadena de conexión Postgres de Supabase (usa el pooler si tu plan free no tiene IPv4). |
| `BOOKTRACKER_CONTACT` | Tu correo de contacto; se envía en el User-Agent a Wikimedia (sin él, el límite es más estricto). |
| `MAX_UPLOAD_MB` | Límite por archivo subido. `50` por defecto (tope del plan gratuito de Supabase Storage). |

Opcionales: `GOOGLE_BOOKS_API_KEY`, `BOOKTRACKER_COLLAB=off`, `BOOKTRACKER_EMBEDDINGS=onnx`.
`PORT` lo pone Render; `BOOKTRACKER_DATA_DIR` ya está fijado a `/tmp`.

3. **Supabase → Authentication → URL Configuration**: añade la URL de Render (`https://<tu-servicio>.onrender.com`) como *Site URL* y en *Redirect URLs*. En Google Cloud, añade esa URL a los orígenes autorizados si tu cliente OAuth los restringe.
4. **Supabase → Authentication → Providers → Email → Password protection**: activa «Leaked password protection» (el aviso del asesor de seguridad; es un ajuste del panel, no de migración).

## 4. Comprobar tras el despliegue

- `https://<tu-servicio>.onrender.com/api/config` responde.
- Inicia sesión con Google, sube un EPUB pequeño de dominio público, ábrelo en la Sala de lectura, recarga y comprueba que vuelve a la misma página.
- Bórralo y confirma en Supabase → Storage → `book-files` que la carpeta de tu usuario queda vacía.

Notas del plan gratuito: el servicio se duerme tras unos minutos sin tráfico (primera carga lenta), 512 MB de RAM (el servidor sirve los archivos en streaming, no los carga) y disco efímero (por eso los libros viven en Supabase Storage).

## 5. Cómo deshacerlo

- **Pausar la publicación**: en Render, servicio → Settings → **Suspend**. No borra datos.
- **Volver a la versión anterior**: Render → Events → Rollback al despliegue previo; o en git:
  ```powershell
  git checkout main
  git revert -m 1 <hash-del-merge>
  git push origin main
  ```
  (`git log --merges -3` te muestra el hash.) Revertir no toca Supabase.
- **Base de datos**: la app ya **no** crea ni altera tablas en Postgres al arrancar (salvo `BOOKTRACKER_ALLOW_SCHEMA_SYNC=1`): aplica antes las migraciones nuevas de `supabase/migrations`. Las migraciones son aditivas e idempotentes; no hace falta deshacerlas (lo único que borra datos es el trigger de `libros_cuenta_borrada`, y solo cuando se elimina un usuario). Los archivos subidos se pueden borrar desde la app o desde Storage.
