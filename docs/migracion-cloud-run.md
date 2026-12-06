# Migración de Booktracker de Render a Google Cloud Run

Estado: **Etapa 1 hecha** en la rama `migracion-cloud-run` (6 de diciembre de 2026). Etapa 2 aplazada. Ver [«Estado»](#estado).
Objetivo: mover el backend (Flask + React en un solo contenedor) a Cloud Run sin interrumpir el servicio. Supabase (base de datos, inicio de sesión y archivos) **no cambia**.

## Resumen

| | Etapa 1 — Preparar el código | Etapa 2 — Crear Cloud Run y probar en paralelo | Etapa 3 — Cambio definitivo |
|---|---|---|---|
| Quién trabaja | Claude Code | Claude Code (tú das 2 clics) | Claude Code |
| Qué cambia para los usuarios | Nada | Nada (Render sigue igual) | Entran por la nueva dirección; los enlaces viejos redirigen |
| Tu trabajo | Un `push` (1 min) | Cuenta de Google Cloud + 2 clics + probar (15 min) | Un ajuste en Supabase + `merge` y `push` (5 min) |
| Se puede deshacer | Sí | Sí: Render nunca se toca | Sí: ver «Cómo volver atrás» |

**Por qué Cloud Run** (detalle en el chat de operaciones): con 1 CPU y 1–2 GB de RAM, frente a 0,1 CPU y 512 MB de Render gratis, la app va unas 10 veces más rápida, despierta en segundos y cuesta $0 con poco uso. Su cuota gratis mensual es de 180.000 segundos de CPU, 360.000 GiB-segundos y 2 millones de peticiones.

### Cuánto cuesta: dónde está la frontera entre gratis y pago

- **Al registrarte:** Google hace una retención temporal en la tarjeta para verificarla. No es un cobro y se libera sola.
- **Durante la prueba gratuita (90 días o $300 de crédito):** no te cobra nada. Al terminar, todo se detiene salvo que actives la cuenta completa.
- **Con la cuenta completa:** pagas solo lo que pase de la cuota gratis de cada mes:

| Servicio | Gratis cada mes | Uso estimado de Booktracker |
|---|---|---|
| Cloud Run (procesamiento) | 180.000 s de CPU, 360.000 GiB-s, 2 millones de peticiones | Muy por debajo con pocos usuarios |
| Cloud Build (construir la app) | 2.500 minutos | ~5 min por despliegue |
| Artifact Registry (imágenes) | 0,5 GB | 1–2 imágenes |
| Secret Manager (contraseñas) | 6 versiones de secretos | 1–2 |
| **Tráfico de salida a internet** | **Solo 1 GiB, y solo hacia Norteamérica** | **Lo único que puede costar desde el primer día:** los datos que salen hacia Colombia cuestan centavos por GB |

Para que ese tráfico sea mínimo, la Etapa 1 hace que los archivos grandes (libros, audio) se descarguen directamente de Supabase, sin pasar por Cloud Run. Además, la Etapa 2 deja un **tope de gasto**: si se alcanza, Google pausa el servicio en vez de seguir cobrando.

### Dos diferencias de Cloud Run que el código debe resolver (Etapa 1)

1. **Su disco vive en la RAM.** Lo que la app escribe en `/tmp` (la caché `api_cache.db`) gasta memoria. Hay que limitar su tamaño.
2. **Cada petición admite como máximo 32 MiB** (en HTTP/1). Hoy `MAX_UPLOAD_MB=50`, así que las subidas de entre 32 y 50 MB fallarían. Se baja el límite a 30 MB en Cloud Run (o, más adelante, se sube directo a Supabase con una URL firmada).

---

## Lo que haces tú (solo lo imprescindible)

### Antes de la Etapa 2 · ~10 minutos

**A. Activar Google Cloud con facturación** (obligatorio; Google lo pide aunque no te cobre)

1. Entra en <https://console.cloud.google.com/freetrial> con la cuenta de Google con la que quieras administrar y pagar el servidor.
   **No tiene que ser la cuenta del botón «Iniciar sesión con Google» de Booktracker.** Son cosas independientes: el inicio de sesión lo gestiona Supabase, con un cliente OAuth que vive en otra cuenta de Google y que no se mueve ni se toca en esta migración.
2. País: Colombia. Acepta los términos y pulsa **Aceptar y continuar**.
3. Escribe los datos de tu tarjeta. Google hace una verificación y no cobra mientras no pases de la cuota gratis.
4. Cuando veas el panel de Google Cloud, ya está. **No crees proyectos ni actives nada**: lo hace Claude Code.

> Si Google te da la prueba gratuita con crédito: cuando termine, te pedirá **activar la cuenta completa**. Actívala; si no, Google detiene los servicios. Seguirás sin pagar mientras estés dentro de la cuota gratis, y Claude Code deja una alerta de presupuesto que te avisa por correo si algo empieza a costar.

**B. Solo si Claude Code te lo pide: clave de Render** (sirve para copiar las variables de Render sin que tengas que pasarlas a mano)

1. Entra en <https://dashboard.render.com/u/settings#api-keys>.
2. Pulsa **Create API Key**, ponle de nombre `claude-code` y copia la clave.
3. Abre el **Bloc de notas**, pega la clave (solo la clave, sin espacios) y guárdala como
   `C:\Users\pedro\.render-api-key`
   En «Tipo», elige **Todos los archivos** para que no se guarde como `.txt`.
4. **No pegues la clave en ningún chat.**

### Durante la Etapa 2 · 2 clics

- Cuando Claude Code pida permiso para instalar **Google Cloud CLI**, apruébalo.
- Se abrirá tu navegador en una página de Google: elige tu cuenta y pulsa **Permitir**. Vuelve a Claude Code.

### Entre la Etapa 2 y la 3 · ~5 minutos

1. **Permitir el inicio de sesión en la dirección nueva.** Claude Code te dará una dirección del tipo `https://booktracker-xxxxx.us-east5.run.app`.
   - Entra en <https://supabase.com/dashboard/project/xoygqiwdvkpysiedeixr/auth/url-configuration>.
   - En **Redirect URLs**, pulsa **Add URL**, pega la dirección nueva terminada en `/**` (por ejemplo `https://booktracker-xxxxx.us-east5.run.app/**`) y guarda.
   - **No cambies todavía el «Site URL».**
   - Si prefieres no hacerlo tú, pídeselo al chat de operaciones de Booktracker y lo hace desde tu Chrome.
2. **Probar (2 minutos)** en la dirección nueva, desde el celular: entra con Google, abre un libro de tu biblioteca, abre un escrito del Estudio. Si algo falla, cuéntaselo a Claude Code tal cual.

### En la Etapa 3 · 1 minuto

- En la misma página de Supabase (<https://supabase.com/dashboard/project/xoygqiwdvkpysiedeixr/auth/url-configuration>), cambia **Site URL** por la dirección nueva y guarda. Deja la de Render en «Redirect URLs» hasta que Claude Code diga que ya no hace falta.
- Si al iniciar sesión aparece un error de Google que menciona *redirect_uri* u *origin*: entra en <https://console.cloud.google.com/apis/credentials> **con la cuenta dueña del botón de inicio de sesión** (no con la del servidor), elige arriba el proyecto donde está ese cliente OAuth, ábrelo y añade la dirección nueva en **Orígenes de JavaScript autorizados**. Lo normal es que no haga falta, porque el inicio de sesión pasa por Supabase.

### Comandos de git (todos los `push` los haces tú)

Abre **PowerShell** y entra en la carpeta del proyecto:

```powershell
cd $HOME\Desktop\booktracker
```

**0 · Subir este plan** (una sola vez, antes de la Etapa 1):

```powershell
git status
git checkout main
git pull
git checkout -b migracion-cloud-run
git add docs/migracion-cloud-run.md
git commit -m "docs: plan de migración a Cloud Run"
git push -u origin migracion-cloud-run
```

Si `git checkout main` da error por cambios sin guardar, no fuerces nada: pídele a Claude Code que lo resuelva.

> El paso 0 ya no hace falta: Claude Code creó la rama `migracion-cloud-run` desde `sala-de-lectura` y commiteó este plan en ella.

**Después de la Etapa 1** (la primera vez la rama aún no existe en GitHub):

```powershell
git push -u origin migracion-cloud-run
```

**Después de la Etapa 2:**

```powershell
git push
```

**Después de la Etapa 3** (esto publica: GitHub despliega en Cloud Run y Render recibe la redirección):

```powershell
git checkout main
git pull
git merge --no-ff migracion-cloud-run
git push origin main
```

Para ver cómo va el despliegue: en GitHub, pestaña **Actions** del repositorio.

---

## Etapa 1 — Preparar el código (Claude Code)

Pega esto en Claude Code, en la carpeta `booktracker`:

```text
Empieza en modo plan. Vamos a preparar Booktracker para correr en Google Cloud Run, además de Render, SIN romper Render y SIN crear nada todavía en Google Cloud. Esta es la Etapa 1 de 3 del plan docs/migracion-cloud-run.md: léelo entero antes de planear.

CONTEXTO
- Booktracker es Flask (backend/) + React/Vite (frontend/) en un solo contenedor: Dockerfile en la raíz, con gunicorn de 1 worker y 8 hilos, que escucha en ${PORT}.
- Hoy está en Render gratis (render.yaml y docs/publicar-en-render.md). Render despliega desde la rama main.
- Supabase (proyecto xoygqiwdvkpysiedeixr, región us-east-2) aloja la base Postgres, el inicio de sesión (BOOKTRACKER_AUTH=supabase) y los archivos (buckets book-files, studio-audio y poetry-covers). Supabase NO se migra.
- backend/config.py: BOOKTRACKER_DATA_DIR (en el contenedor, /tmp/booktracker-data) guarda api_cache.db, la caché de APIs externas (en local llega a ~137 MB).
- Rutas de salud: /api/health y /api/config.

REGLAS
- Trabaja en la rama migracion-cloud-run. Si existe, úsala; si no, créala desde main. Revisa git status primero y avísame si hay cambios sin guardar antes de tocar nada.
- Haz commits pequeños y claros en esa rama. NO hagas push, merge ni rebase de main: los push los hago yo.
- No toques la base de datos de producción, no apliques migraciones y no cambies nada en Render ni en Supabase.
- Todo debe seguir funcionando igual en Render y en local.

TAREAS
1. Disco en memoria. En Cloud Run lo escrito en /tmp gasta RAM de la instancia. 
   a) Limita el tamaño de api_cache.db con una variable CACHE_MAX_MB (por defecto 64 en contenedor), borrando primero las entradas más antiguas o caducadas. Debe funcionar con varios hilos a la vez.
   b) Haz una lista de TODO lo que la app escribe en DATA_DIR u otras rutas locales en modo multiusuario (BOOKTRACKER_AUTH=supabase): imágenes del Estudio, subidas, exportaciones, temporales. Si algún dato de un usuario se guarda solo en disco en modo hospedado, DETENTE y avísame: hoy ya se perdería en cada reinicio de Render, y en Cloud Run además gasta RAM.
2. Límite de 32 MiB por petición en Cloud Run (HTTP/1).
   a) Deja MAX_UPLOAD_MB configurable (ya lo es); documenta que en Cloud Run debe ser 30 y que el mensaje de error al usuario sea claro.
   b) Revisa las respuestas grandes (archivos de libros con Range, PDF, EPUB, audio, exportaciones): deben enviarse en streaming y no como una sola respuesta de más de 32 MiB. Corrige lo que no cumpla.
   c) Propón (sin implementarlo) la subida directa del navegador a Supabase Storage con URL firmada, para el futuro.
   d) Tráfico de salida: Cloud Run solo regala 1 GiB al mes hacia Norteamérica, y los usuarios están en Colombia. Haz que los archivos grandes que hoy pasan por Flask (libros EPUB/PDF, audio, portadas) se descarguen directamente de Supabase Storage con URLs firmadas de corta duración, siempre que se conserven exactamente las mismas comprobaciones de permisos (lo ajeno sigue respondiendo 404) y la lectura por rangos de la Sala de lectura. Si en algún caso no es posible sin perder seguridad, déjalo como está y explícame por qué. Añade cabeceras de caché largas a los archivos estáticos con hash del frontend. Tests de permisos para cada cambio.
3. Compatibilidad de contenedor: confirma que gunicorn usa ${PORT}, que se cierra limpio con SIGTERM, que las URLs absolutas y los redirects respetan X-Forwarded-Proto/Host (usa ProxyFix si hace falta) y que el arranque es rápido (nada pesado al importar).
4. Archivos de despliegue, todavía inactivos:
   a) cloudbuild.yaml: construye la imagen con el Dockerfile pasando VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY como build-args (son valores públicos) y la sube a Artifact Registry. Proyecto, región y nombre del repositorio de imágenes van como sustituciones (_REGION, _REPO, _SERVICE), sin valores reales todavía.
   b) .github/workflows/deploy-cloud-run.yml: se autentica con Workload Identity Federation (google-github-actions/auth, SIN claves JSON), ejecuta gcloud builds submit con ese cloudbuild.yaml y despliega con google-github-actions/deploy-cloudrun. Por ahora SOLO se ejecuta a mano (on: workflow_dispatch); los valores de proyecto, proveedor y cuenta de servicio quedan como marcadores claros PENDIENTE_ETAPA_2.
5. Pruebas: la suite del backend (pytest) y la del frontend (npm test y npm run build) deben pasar antes y después. Si Docker está instalado, construye la imagen y arráncala en local con PORT=8080, BOOKTRACKER_DATA_DIR=/tmp/booktracker-data y MAX_UPLOAD_MB=30, y comprueba /api/health. Si Docker no está instalado, dilo y sigue.
6. Documentación: actualiza en docs/migracion-cloud-run.md la sección «Estado» (Etapa 1 hecha) y enlaza ese documento desde la sección de despliegue del README.

AL TERMINAR, explícame en lenguaje sencillo:
- Qué cambiaste y por qué, archivo por archivo.
- La lista de la tarea 1b y si hay algún riesgo de pérdida de datos.
- Resultado de las pruebas.
- Confirmación de que Render sigue funcionando igual.
- El comando exacto que debo ejecutar para subir la rama (git push).
```

## Etapa 2 — Crear Cloud Run y probar en paralelo (Claude Code)

Antes, haz los pasos **A** (y **B** si te lo piden) de «Lo que haces tú». Luego pega esto:

```text
Empieza en modo plan. Esta es la Etapa 2 de 3 del plan docs/migracion-cloud-run.md (léelo entero): crear el servicio de Booktracker en Google Cloud Run y dejarlo funcionando EN PARALELO a Render, sin cambiar nada para los usuarios. La Etapa 1 ya preparó el código (cloudbuild.yaml, .github/workflows/deploy-cloud-run.yml y límites de caché y subida).

QUIERO HACER EL MÍNIMO TRABAJO MANUAL. Hazlo todo tú con la línea de comandos. Pídeme solo lo que no puedas hacer: aprobar instalaciones y pulsar «Permitir» en el navegador.

IMPORTANTE: la cuenta de Google con la que inicio sesión en gcloud es la del SERVIDOR. NO es la cuenta dueña del cliente OAuth del botón «Iniciar sesión con Google» de Booktracker (ese cliente está en otra cuenta y lo usa Supabase). No busques, crees ni modifiques ningún cliente OAuth ni pantalla de consentimiento: el inicio de sesión no cambia con la migración.

REGLAS
- Trabaja en la rama migracion-cloud-run. Commits pequeños; NO hagas push ni merge.
- No toques Render (ni variables, ni despliegues), ni la base de datos de producción, ni migraciones, ni la configuración de Supabase.
- NUNCA imprimas, registres ni guardes en el repositorio un secreto (contraseña de la base, claves). Si necesitas un archivo temporal con un secreto, créalo fuera del repo y bórralo al terminar.
- Antes de cualquier acción que pueda costar dinero, explícame el costo esperado.

PASOS
1. Herramientas: si no está instalado Google Cloud CLI, instálalo (en Windows: winget install --id Google.CloudSDK -e) y avísame si hay que reiniciar la terminal. Luego ejecuta gcloud auth login y dime que se abrirá el navegador para que elija mi cuenta y pulse «Permitir».
2. Proyecto: lista mis proyectos y cuentas de facturación. Crea un proyecto nuevo «booktracker-<sufijo>» (o reutiliza uno si ya hay uno claramente de Booktracker; pregúntame si dudas) y vincúlale la facturación. Si hay más de una cuenta de facturación, pregúntame cuál usar.
3. Activa solo las APIs necesarias: run, cloudbuild, artifactregistry, secretmanager, iamcredentials, sts, billingbudgets.
4. Región: us-east5 (Columbus, Ohio, junto a Supabase us-east-2) si está en el nivel de precios Tier 1 de Cloud Run (compruébalo en https://cloud.google.com/run/pricing); si no, us-east1. Explica la elección.
5. Artifact Registry: repositorio Docker en esa región, con una política de limpieza que conserve solo las 2 imágenes más recientes (la cuota gratis es de 0,5 GB; dime cuánto pesa cada imagen).
6. Variables y secretos:
   - Busca primero los valores en backend/.env (solo si apuntan a producción, al pooler de Supabase de xoygqiwdvkpysiedeixr). Si no están, lee las variables del servicio «booktracker» de Render con su API, usando la clave del archivo C:\Users\pedro\.render-api-key (si no existe, pídeme el paso B del plan). No imprimas los valores.
   - Secret Manager para lo secreto: DATABASE_URL y, si existe, GOOGLE_BOOKS_API_KEY.
   - Variables normales: BOOKTRACKER_AUTH=supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (es pública), BOOKTRACKER_CONTACT, MAX_UPLOAD_MB=30, CACHE_MAX_MB=64, BOOKTRACKER_DATA_DIR=/tmp/booktracker-data. Copia cualquier otra variable que tenga Render y explícame cada una.
   - Cuenta de servicio propia para ejecutar el servicio, con el mínimo permiso: leer esos secretos.
7. Construye con gcloud builds submit y el cloudbuild.yaml (no necesito Docker local) y despliega el servicio «booktracker»: 1 CPU, 1 GiB, mínimo 0 instancias, máximo 3, concurrencia 8 (igual a los hilos de gunicorn), tiempo límite 300 s, startup CPU boost activado y acceso público (sin autenticación de Cloud Run; la app tiene su propio inicio de sesión).
8. Control de costos:
   - Crea un presupuesto mensual de 5 USD con TOPE DE GASTO («spend cap»), que pausa el uso al llegar al límite, para los servicios que lo admitan (comprueba cuáles en la documentación de Google Cloud Billing). Para los que no lo admitan, deja alertas al 50 %, 90 % y 100 % a mi correo de facturación.
   - Explícame qué haría falta para pasar de la cuota gratis y cuánto estimas que costará el tráfico de salida hacia Colombia con mi uso actual.
9. Despliegue automático desde GitHub, todavía sin activar: configura Workload Identity Federation para MI repositorio (sácalo de git remote -v) restringido a ese repositorio y a la rama main, con una cuenta de servicio de despliegue con permisos mínimos (desplegar en Cloud Run, construir con Cloud Build, subir imágenes, actuar como la cuenta de ejecución). Escribe los valores reales en .github/workflows/deploy-cloud-run.yml en lugar de PENDIENTE_ETAPA_2. No son secretos, pero no añadas ninguna clave JSON. El disparador sigue siendo solo workflow_dispatch.
10. Verificación, y muéstrame los resultados:
   - /api/health y /api/config responden; la página principal carga.
   - Tiempo de arranque en frío (llama tras 15 minutos sin tráfico o fuerza una revisión nueva).
   - Memoria usada tras navegar un rato (consulta las métricas del servicio).
   - Que una subida de 31 MB da el mensaje claro y una de 20 MB funciona (si puedes probarlo sin sesión de usuario; si no, dime cómo lo pruebo yo).
11. Actualiza «Estado» en docs/migracion-cloud-run.md con la dirección del servicio, la región, los recursos creados y su costo esperado, y haz commit.

AL TERMINAR dime, en lenguaje sencillo y en este orden:
- La dirección nueva (https://…run.app).
- Exactamente qué debo añadir en Supabase (Redirect URLs) y el enlace directo a esa página.
- Qué debo probar en el celular (2 minutos como máximo).
- El comando git push para subir la rama.
- Lista de lo creado en Google Cloud y cómo borrarlo todo si quisiera echarme atrás.
```

## Etapa 3 — Cambio definitivo (Claude Code)

Cuando la prueba de la Etapa 2 salga bien y hayas añadido la dirección en Supabase, pega esto:

```text
Empieza en modo plan. Esta es la Etapa 3 de 3 del plan docs/migracion-cloud-run.md (léelo entero): hacer de Cloud Run el servicio principal de Booktracker, con despliegue automático desde GitHub, y que los enlaces viejos de Render redirijan a la dirección nueva. Las Etapas 1 y 2 están hechas: el servicio de Cloud Run funciona y ya probé el inicio de sesión en él.

REGLAS
- Trabaja en la rama migracion-cloud-run. Commits pequeños; NO hagas push ni merge: al final dame los comandos y los ejecuto yo.
- No toques la base de datos de producción ni apliques migraciones. No borres el servicio de Render.
- Nunca imprimas secretos.

TAREAS
1. Despliegue automático: cambia .github/workflows/deploy-cloud-run.yml para que se ejecute en cada push a main (manteniendo también workflow_dispatch). Que ignore los cambios que solo tocan docs/ o archivos .md. Que termine comprobando /api/health en la dirección del servicio y falle si no responde.
2. Redirección desde Render:
   a) Añade a la app una variable opcional BOOKTRACKER_REDIRECT_TO. Si existe, toda petición responde con una redirección 301 a la misma ruta y parámetros en esa dirección, excepto /api/health, que sigue respondiendo para que Render no marque el servicio como caído. Sin la variable, la app funciona igual que hoy. Añade tests.
   b) Con la API de Render (clave en C:\Users\pedro\.render-api-key; si no existe, pídeme el paso B del plan), pon BOOKTRACKER_REDIRECT_TO=<dirección de Cloud Run> en el servicio «booktracker» de Render. Que el cambio se aplique en el próximo despliegue de Render (el del merge a main), no antes. Explícame exactamente qué vas a cambiar en Render antes de hacerlo.
   c) Actualiza render.yaml (documenta la variable) y la cabecera de docs/publicar-en-render.md: Render queda solo como redirección.
3. Documentación:
   - docs/migracion-cloud-run.md: «Estado» (migración completada), cómo desplegar (push a main), cómo ver los registros y las métricas (con enlaces directos a la consola de mi proyecto), costos y «Cómo volver atrás».
   - README: sección de despliegue apuntando a Cloud Run.
4. Pruebas: pytest, npm test y npm run build en verde.
5. Lista de comprobación para después del merge, que harás tú cuando te avise de que hice push: que GitHub Actions desplegó bien, /api/health en Cloud Run, que la dirección vieja de Render redirige (incluida una ruta interna, por ejemplo /estudio), y las métricas de memoria y arranque en frío.

AL TERMINAR dime, en lenguaje sencillo:
- Qué cambia para los usuarios.
- Qué debo cambiar en Supabase (Site URL), con el enlace directo.
- Recuerda que el cliente OAuth del botón de Google está en OTRA cuenta de Google, no en la del servidor: no lo toques. Si el inicio de sesión fallara con un error de redirect_uri u origin, dime exactamente qué dirección debo añadir y que lo haga yo con esa otra cuenta.
- Los comandos exactos de git para hacer merge a main y push.
- Qué hacer si algo falla tras el push (cómo volver atrás en 2 minutos).
```

---

## Cómo volver atrás

- **Durante las Etapas 1 y 2:** no hay nada que deshacer para los usuarios, porque Render sigue igual. Para borrar lo creado en Google Cloud, pídeselo a Claude Code (en la Etapa 2 te deja la lista y los comandos).
- **Después de la Etapa 3:**
  1. Quita la redirección de Render. Pídeselo a Claude Code, o en Render: servicio → **Environment** → borra `BOOKTRACKER_REDIRECT_TO` → **Save, rebuild and deploy**.
  2. En Supabase, vuelve a poner la dirección de Render como **Site URL**: <https://supabase.com/dashboard/project/xoygqiwdvkpysiedeixr/auth/url-configuration>.
  3. Los datos no se tocan en ningún momento: los dos servicios usan la misma base de Supabase.

## Estado

- [x] **Etapa 1 — Preparar el código** (6 de diciembre de 2026). Rama `migracion-cloud-run`, sin push todavía.
  - La rama **parte de `sala-de-lectura`**, no de `main`: allí están los libros subidos, el audio del Estudio, los EPUB y `MAX_UPLOAD_MB`, que es lo que la Etapa 1 tenía que preparar.
- [ ] **Etapa 2 — Cloud Run en paralelo.** Aplazada (falta activar la facturación de Google Cloud).
  - **Requisito previo:** publicar antes `sala-de-lectura` en `main`, siguiendo [`docs/publicar-en-render.md`](publicar-en-render.md).
  - [x] Migraciones de `sala-de-lectura` aplicadas en la base de producción (**6 de diciembre de 2026**): `studio_audio`, `studio_books`, `libros_tertulia`, `libros_cuenta_borrada`, `libros_categorias` y `book_copies_look`. Con ellas están aplicadas las 14 de `supabase/migrations/`. Verificado: columna `book_copies.look`, bucket `studio-audio` con sus políticas, trigger de borrado de cuenta, RLS activado en todas las tablas y sin alertas de seguridad nuevas.
  - [ ] Publicar `sala-de-lectura` en `main`.
- [ ] Etapa 3 — Cambio definitivo

### Lo que dejó preparado la Etapa 1

**Variables nuevas** (todas opcionales; sin ellas, Render y el uso local funcionan como antes):

| Variable | Por defecto | En Cloud Run | Qué hace |
|---|---|---|---|
| `CACHE_MAX_MB` | 0 = sin tope en local; **64 en la imagen Docker** | 64 | Tope de `api_cache.db`. Al pasarlo se borran primero las entradas más antiguas (las caducadas siempre lo son) hasta el 80 %. Seguro con varios hilos. |
| `MAX_UPLOAD_MB` | 50 | **30** | Máximo por libro. El navegador lo lee de `/api/config` y avisa antes de enviar; si aun así Cloud Run corta la petición (413 sin JSON), el mensaje dice el límite. |
| `STREAM_ABOVE_MB` | 30 | 30 | Las respuestas más grandes salen en trozos (`Transfer-Encoding: chunked`), sin el tope de 32 MiB de Cloud Run. Cubre libros, audio, EPUB y exportaciones; `Range` y lo pequeño no cambian. |
| `TRUST_PROXY_HOPS` | 1 | 1 | `ProxyFix`: la app ve `https` y el dominio público detrás del proxy de Render o de Cloud Run (lo necesitará la redirección de la Etapa 3). |

**Contenedor:** gunicorn escucha en `${PORT}` (Cloud Run pone 8080) y, gracias a `exec`, es el proceso principal: recibe el `SIGTERM` de la plataforma y termina las peticiones en curso (Cloud Run concede 10 s). La app arranca en ~1 s (nada pesado al importar). Los archivos con hash de `/assets` se cachean un año; `index.html` se revalida siempre.

**Despliegue inactivo:** `cloudbuild.yaml`, `.gcloudignore` y `.github/workflows/deploy-cloud-run.yml` (solo a mano, con Workload Identity Federation y sin claves JSON). El workflow se niega a correr mientras quede algún `PENDIENTE_ETAPA_2`.

**Qué escribe la app en el disco en modo multiusuario** (inventario de la tarea 1b). Ningún dato de usuario vive solo en el disco:

| Dónde | Qué es | ¿Se pierde algo al reiniciar? |
|---|---|---|
| `DATA_DIR/api_cache.db` | Caché de Open Library, Google Books, Wikimedia… | No: es caché. Ahora con tope. |
| `DATA_DIR/poetry_index.db` | Índice de poemas públicos ya vistos | No: se reconstruye. Sin tope; crece despacio (mejora futura). |
| `DATA_DIR/cache/books/…` y `cache/books/copies/…` | EPUB generados de los libros del Estudio y de las copias congeladas | No: se regeneran desde la base. Uno por libro; con imágenes y audio pueden pesar (mejora futura: tope). |
| `DATA_DIR/uploads/studio/` | Imágenes del Estudio del modo local antiguo | En multiusuario las imágenes van a Postgres (`studio_images.data`) desde el primer despliegue. |
| `DATA_DIR/uploads/books`, `uploads/studio/audio` | Libros y audios del modo local | En multiusuario van a los buckets `book-files` y `studio-audio`. |
| `/tmp` del sistema | Subidas de libros y audios y construcción de EPUB mientras ocurren | No: se borran al terminar (como mucho un archivo por subida en curso). |

Avatares (Postgres), portadas de poesía (el navegador las sube directo al bucket `poetry-covers`) y exportaciones (se arman en memoria) no tocan el disco.

### Propuestas para más adelante (no implementadas)

**Subida directa del navegador a Supabase Storage (quita el límite de 32 MiB y el tráfico de entrada):**
1. `POST /api/books/upload-url` con nombre, tamaño y formato declarados: el servidor comprueba sesión, tamaño (hasta 50 MB) y formato, y pide a Supabase una URL firmada de subida (`createSignedUploadUrl`) para `book-files/<uid>/incoming/<uuid>`, válida unos minutos.
2. El navegador sube el archivo con esa URL (con progreso), sin pasar por Cloud Run.
3. `POST /api/books/upload-complete` con el `uuid`: el servidor lo descarga en streaming a un temporal, repite **todas** las comprobaciones de hoy (firma real del archivo, ZIP sin bombas ni rutas raras, SHA-256, duplicados), lo mueve a su clave definitiva `<uid>/<sha>.<ext>` y crea la fila. Si algo falla, borra el objeto. Un barrido periódico elimina lo que quede en `incoming/` sin completar.

**Descarga directa de libros, audio y portadas (ahorra tráfico de salida):** tras la misma comprobación de dueño de hoy (lo ajeno sigue en 404), el servidor respondería con una URL firmada de 60–120 s y el navegador leería de Supabase, que ya admite `Range`. Se aplazó porque toca los permisos y la Sala de lectura; mientras tanto, todo lo grande sale en streaming.
