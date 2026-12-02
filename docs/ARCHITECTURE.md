# Arquitectura de Tandem

## 1. Objetivo

Aplicación web progresiva para que un grupo ilimitado de personas gestione en un único espacio citas, medicación y planes. Cada evento mantiene un estado individual por persona y uno global derivado. Los cambios se sincronizan en tiempo real y los avisos llegan por Web Push nativo, en el idioma de cada persona.

## 2. Topología de despliegue

```text
Dispositivo (PWA)
  │  HTTPS 443/8444 vía Tailscale Serve
  ▼
Tailscale Serve (TLS, solo tailnet)
  │  http://127.0.0.1:8088
  ▼
proxy Nginx
  ├── /            → frontend Nginx (SPA Angular)
  ├── /api/        → backend:8000
  ├── /admin/      → backend:8000
  ├── /static/     → backend:8000
  └── /ws/         → backend:8000 (Upgrade)
                         │
             ┌───────────┴───────────┐
             ▼                       ▼
        PostgreSQL 17             Redis 7
             ▲                       ▲
        scheduler ───────────────────┘
        (recordatorios + horizonte)
```

- Solo el proxy publica un puerto, y únicamente en `127.0.0.1`.
- PostgreSQL y Redis viven en la red interna de Compose.
- Tailscale Serve aporta certificado válido y restringe el acceso al tailnet.
- El Caddy que ya usa la Raspberry para otros servicios no se modifica.
- Los contenedores usan `restart: unless-stopped`; `tandem.service` espera a `mnt-data.mount` y ejecuta `docker compose up -d` al arrancar, para que un corte de luz no deje la app caída.

## 3. Modelo de datos

### `accounts.Couple`

| Campo | Tipo | Notas |
|---|---|---|
| `id` | BigAuto | |
| `name` | CharField(80) | “Nuestro espacio” |
| `invite_code` | CharField(12), unique | 8 caracteres, generado y rotable |
| `invite_code_single_use` | Boolean | Fuerza la rotación tras el primer registro |
| `created_at`, `updated_at` | DateTime | |

Un `Couple` es el tenant. Todas las consultas se filtran por el espacio del usuario autenticado. No hay límite de miembros.

### `accounts.User`

Extiende `AbstractUser`.

| Campo | Notas |
|---|---|
| `couple` | FK nullable; si se borra el espacio, el usuario queda sin espacio |
| `display_name` | Nombre visible |
| `avatar_color` | Hex para el avatar |
| `timezone` | Por defecto `Europe/Madrid` |
| `language` | `es` o `en`; idioma de interfaz y notificaciones |
| `push_enabled` | Permite silenciar avisos |
| `avatar` | Imagen WebP 512×512 en el volumen `media`; fallback a iniciales |

### `accounts.PushSubscription`

| Campo | Notas |
|---|---|
| `user` | FK |
| `endpoint` | único |
| `p256dh`, `auth` | claves Web Push |
| `active` | se desactiva con 404/410 |
| `last_error` | diagnóstico |

### `budgets.BudgetAccount` / `budgets.BudgetTransaction` / `budgets.BudgetTag`

- `BudgetTag`: etiqueta compartida con `name` y `color`, única por espacio.
- `BudgetAccount`: sobre con nombre y color, único por espacio. El saldo se calcula como suma de ingresos menos gastos.
- `BudgetTransaction`: movimiento con `kind` (`expense`/`income`), `amount` decimal, `description` opcional, `tag`, `occurred_on` y `created_by`. Los tags con movimientos no se pueden borrar (`PROTECT`).
- `BudgetAccount`, `BudgetTag` y `BudgetTransaction` guardan un `client_mutation_id` UUID único para deduplicar reintentos de la cola offline.
- Al crear un espacio se crean etiquetas iniciales: Comida, Transporte, Ocio, Casa, Salud y Otros.

### `shopping.ShoppingTemplate` / `shopping.ShoppingTemplateItem`

- Plantilla compartida con nombre y lista ordenada de productos.
- Al crear una lista se puede enviar `template_id`; el backend copia los productos de la plantilla a la lista.
- Las plantillas se cachean para poder consultarlas offline, aunque crearlas/editarlas requiere conexión.

### `shopping.Supermarket` / `shopping.ShoppingList` / `shopping.ShoppingItem`

- `Supermarket`: supermercado compartido con nombre y color, único por espacio.
- `ShoppingList`: supermercado, fecha, interruptor `reflect_expense`, cuenta de gastos opcional, estado `open`/`closed`, importe total, ticket, fecha de cierre y transacción de gasto vinculada.
- `ShoppingItem`: producto de una lista con `text`, `checked`, `checked_by`, `checked_at`, `position` y `client_mutation_id`.
- Al cerrar una compra con `reflect_expense`, se crea o actualiza automáticamente un `BudgetTransaction` de tipo gasto en la cuenta elegida. Si la compra se borra, también se borra el gasto vinculado.
- Las listas, productos y supermercados creados offline usan `client_mutation_id` para no duplicarse.

### `events.Event`

Plantilla de la serie.

| Campo | Notas |
|---|---|
| `couple` | FK |
| `created_by` | autor original |
| `participants` | M2M a usuarios; 1 o 2 |
| `title`, `description`, `location` | contenido |
| `type` | `medication`, `appointment`, `other` |
| `starts_at`, `ends_at` | UTC en base de datos |
| `all_day` | bool |
| `timezone` | zona para expandir la recurrencia |
| `recurrence` | `none`, `daily`, `weekly`, `monthly`, `yearly` |
| `recurrence_interval` | 1–12 |
| `recurrence_weekdays` | JSON `[0..6]`, lunes = 0 |
| `recurrence_end_date` | fecha local inclusiva |
| `is_active` | permite ocultar la serie |

### `events.EventOccurrence`

Cada fecha materializada de una serie.

| Campo | Notas |
|---|---|
| `event` | FK |
| `starts_at`, `ends_at` | instante concreto |
| `is_cancelled` | conserva historial al editar la serie |

Restricción única `(event, starts_at)`. Se guardan 30 días de pasado y el horizonte configurado (`OCCURRENCE_HORIZON_DAYS`, 365 por defecto).

### `events.OccurrenceParticipant`

Estado individual por ocurrencia.

| Campo | Notas |
|---|---|
| `occurrence`, `user` | únicos juntos |
| `status` | `pending`, `completed`, `snoozed` |
| `completed_at` | |
| `snoozed_until` | |

`effective_status` convierte un `snoozed` caducado en `pending` para la UI.

### `events.ReminderRule`

Varias alertas por serie.

| Campo | Notas |
|---|---|
| `offset_minutes` | 0–10080 |
| `at_time` | hora local opcional, para “1 día antes a las 09:00” |
| `is_active` | |

### `events.ReminderDelivery`

Aviso concreto que procesará el scheduler.

| Campo | Notas |
|---|---|
| `occurrence`, `user`, `rule` | |
| `scheduled_at` | instante de envío |
| `sent_at`, `status` | `pending`, `sent`, `skipped`, `failed`, `cancelled` |
| `is_snooze` | distingue el aviso creado al posponer |

Posponer **no modifica** `occurrence.starts_at`; crea un `ReminderDelivery` nuevo con `is_snooze=true` y la hora elegida.

### `events.SnoozeLog`

Auditoría de posposiciones: ocurrencia, usuario, nueva hora, minutos.

## 4. Estados

### Individual

- `pending` → `completed`.
- Una persona puede desmarcar (`complete` con `completed=false`).

### Compartido

- `pending`: nadie ha actuado.
- `in_progress`: al menos uno completó o pospuso, pero no todos completaron.
- `completed`: **todos** los participantes tienen `status=completed`.
- Si una persona pospone, la otra sigue viendo su propio estado y el global pasa a “En curso”.
- Si el aviso se ignora, el estado vuelve a `pending` cuando caduca el snooze; el evento sigue en la agenda.

## 5. Recurrencia

- `dateutil.rrule` con `dtstart` en la zona horaria del evento.
- Semanal: `byweekday` según `recurrence_weekdays`.
- Mensual: día del mes del inicio.
- Anual: mes y día del inicio.
- El fin de recurrencia es inclusivo.
- Se materializan hasta 800 ocurrencias por serie y un máximo de 365 días de futuro.
- El scheduler extiende el horizonte cada 6 horas.
- Al editar una serie:
  - se actualizan las ocurrencias futuras;
  - las futuras sin acciones se cancelan (`is_cancelled=true`);
  - las pasadas y las que tienen estados se conservan.

## 6. Recordatorios y scheduler

1. Al crear/editar un evento se regeneran los `ReminderDelivery` futuros.
2. `compute_scheduled_at` calcula `starts_at - offset` y, si hay `at_time`, sustituye la hora local.
3. El contenedor `scheduler` ejecuta cada 30 s:
   - caduca snoozes vencidos;
   - envía avisos pendientes;
   - extiende el horizonte cada 6 h.
4. Si no hay suscripciones, el aviso se marca `skipped`; el evento sigue visible en la app.
5. Un 404/410 de Web Push desactiva la suscripción.

## 7. Web Push

- Claves VAPID propias; no hay Firebase ni servicios de terceros.
- `pywebpush` envía el payload al endpoint del navegador.
- El payload incluye `occurrenceId`, `eventId`, `url` y acciones `snooze`/`complete`.
- Al crear un evento, el backend avisa al otro miembro en un hilo aparte (título, fecha y lugar) para no retrasar el guardado. El aviso respeta `push_enabled` y no repite el push si la creación se reintenta con la misma clave de idempotencia.
- Al completar o posponer una tarea compartida, el resto de participantes recibe un push con la acción y, en el caso de posponer, la nueva hora. Los reintentos offline no repiten el aviso.
- Al añadir un ingreso o gasto, el otro miembro recibe un push con la cantidad, la etiqueta y el sobre; se envía en segundo plano y sin acciones de ocurrencia.
- En la compra se avisa al crear, editar o borrar una lista (con supermercado y fecha). Marcar productos solo actualiza la lista en tiempo real, sin push individual.
- `src/sw.js`:
  - precachea la app con Workbox;
  - muestra la notificación;
  - al pulsar, abre `/agenda?occurrence=...&action=...`;
  - si la app ya está abierta, la enfoca y navega.
- En iOS se exige PWA instalada en pantalla de inicio y permiso explícito.

## 8. Tiempo real

- Django Channels + Redis.
- Endpoint `ws://.../ws/tandem/?token=<access>`.
- El middleware valida el JWT y carga el usuario.
- Cada espacio tiene un grupo `couple_<id>`.
- Se emiten:
  - `event.changed`
  - `event.deleted`
  - `occurrence.changed`
  - `couple.changed`
  - `budget.changed` (sobres, movimientos y etiquetas)
  - `shopping.changed` (listas, productos y supermercados)
- El frontend reconecta con backoff, refresca el token si recibe cierre 4401 y hace polling de respaldo cada 45 s.

## 9. Autenticación

- `POST /api/auth/login/` acepta usuario o email.
- Access token: 30 minutos.
- Refresh token: 180 días, rotación y blacklist.
- “Recordarme” guarda la sesión en `localStorage`; sin él, en `sessionStorage`.
- Interceptor Angular: añade `Bearer`, refresca una vez ante 401 y reintenta.
- El registro requiere código de invitación; el espacio admite 2 personas.
- `ALLOW_NEW_COUPLES=false` evita crear espacios públicos.

## 10. API principal

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/auth/login/` | Login |
| POST | `/api/auth/register/` | Unirse con invitación |
| POST | `/api/auth/refresh/` | Rotar tokens |
| POST | `/api/auth/logout/` | Blacklist del refresh |
| GET/PATCH | `/api/auth/me/` | Perfil |
| POST/DELETE | `/api/auth/avatar/` | Subir o quitar avatar (multipart, 5 MB, WebP 512) |
| GET | `/api/auth/couple/` | Espacio + miembros |
| POST | `/api/auth/couple/rotate-invite/` | Nuevo código |
| GET/POST | `/api/events/` | Series |
| GET/PATCH/DELETE | `/api/events/{id}/` | Detalle/edición |
| GET | `/api/events/{id}/occurrences/` | Fechas de la serie |
| GET | `/api/occurrences/?from=&to=&filter=` | Calendario/agenda |
| POST | `/api/occurrences/{id}/complete/` | Marcar/desmarcar |
| POST | `/api/occurrences/{id}/snooze/` | Posponer |
| GET/POST | `/api/budget/accounts/` | Sobres y saldos |
| GET/PATCH/DELETE | `/api/budget/accounts/{id}/` | Editar/borrar sobre |
| GET/POST | `/api/budget/transactions/?account=` | Movimientos de un sobre |
| GET/PATCH/DELETE | `/api/budget/transactions/{id}/` | Editar/borrar movimiento |
| GET/POST | `/api/budget/tags/` | Etiquetas compartidas |
| GET/PATCH/DELETE | `/api/budget/tags/{id}/` | Editar/borrar etiqueta |
| GET/POST | `/api/shopping/supermarkets/` | Supermercados |
| GET/POST | `/api/shopping/templates/` | Plantillas de compra |
| GET/PATCH/DELETE | `/api/shopping/templates/{id}/` | Editar/borrar plantilla |
| GET/POST | `/api/shopping/lists/` | Listas de la compra |
| GET/PATCH/DELETE | `/api/shopping/lists/{id}/` | Detalle/edición/borrado |
| POST | `/api/shopping/lists/{id}/close/` | Cerrar compra con importe y ticket |
| PATCH | `/api/shopping/lists/{id}/purchase/` | Editar importe, ticket, cuenta o si refleja el gasto |
| GET/POST | `/api/shopping/items/?list=` | Productos de una lista |
| GET/PATCH/DELETE | `/api/shopping/items/{id}/` | Editar/marcar/borrar producto |
| GET | `/api/auth/push/public-key/` | Clave VAPID |
| POST | `/api/auth/push/subscribe/` | Alta de dispositivo |
| POST | `/api/auth/push/unsubscribe/` | Baja |
| POST | `/api/auth/push/test/` | Prueba |
| GET | `/api/health/` | Healthcheck |

Filtros de agenda: `upcoming`, `snoozed`, `completed`, `all`.

## 11. Frontend

- Angular standalone, signals y control flow nuevo.
- Servicios: `AuthService`, `EventService`, `RealtimeService`, `PushService`, `ThemeService`, `SnoozeService`, `RefreshService`.
- Layout:
  - sidebar en escritorio;
  - barra inferior + FAB en móvil;
  - hojas modales para posponer y diálogos de confirmación.
- Diseño con tokens CSS, tipografía Inter variable y respeto a `prefers-reduced-motion`.
- Service worker propio con Workbox para precache y push.
- El botón central de la barra móvil es contextual: crea un evento desde agenda/calendario y abre el formulario de movimiento desde gastos.

## 12. Modo sin conexión

- El service worker precachea la app shell y los assets; las navegaciones offline sirven `index.html`.
- Las respuestas GET de agenda, calendario, evento y espacio se guardan en `localStorage` con una marca temporal. Se limitan las cachés de ocurrencias a 30.
- Las mutaciones que fallan por red (`status 0`, 502, 503 o 504) se guardan en una cola persistente:
  - crear/editar/eliminar evento;
  - completar/desmarcar;
  - posponer.
- La UI aplica overlays optimistas sobre la caché. Los eventos creados offline reciben IDs temporales negativos, se muestran como “Pendiente de sincronizar” y no permiten acciones hasta que se crean en el servidor.
- Al recuperar red (evento `online`, una lectura correcta o un sondeo a `/api/health/` cada 15 s) se vacía la cola en orden.
- Cada `create-event` lleva un `client_mutation_id` UUID. El backend lo guarda en `Event` con índice único y devuelve el evento existente si la cola reintenta la misma creación tras un cierre, un timeout o un 502, evitando duplicados.
- Completar y desmarcar son idempotentes por estado: si la persona ya está en el estado pedido, el backend responde sin volver a avisar. Posponer lleva también un `client_mutation_id` que se guarda en `SnoozeLog`; un reintento devuelve la ocurrencia sin crear otro aviso, otra entrega ni otro push.
- `OfflineService` expone `online`, `pendingCount` y `syncing`; la barra de estado del shell y la agenda muestran “Sin conexión” en lugar de “En directo”.
- Al cerrar sesión se avisa si hay cambios pendientes y se limpian cola y cachés para no mezclar usuarios.
- Los sobres de gastos también se encolan offline: cuentas, movimientos y etiquetas. Se usan IDs temporales negativos y, al sincronizar, se mapean a los IDs reales antes de enviar las mutaciones dependientes. Las creaciones llevan `client_mutation_id` para que un reintento no duplique el sobre, el movimiento ni la etiqueta.
- La compra se encola igual: supermercados, listas, productos y cierre con importe. Los IDs temporales de supermercado/lista/producto se remapean al sincronizar. El ticket se puede añadir después desde la compra cerrada.

## 13. Avatares

- `AvatarView` valida tamaño (5 MB), decodifica con Pillow, corrige orientación EXIF, recorta en cuadrado 512×512 y guarda WebP.
- El backend escribe en `/app/media/avatars`; el proxy Nginx monta el mismo volumen en `/media` y sirve los archivos en `/uploads/` con caché de 30 días. Se evita `/media/` porque Angular publica ahí las fuentes.
- Los serializers de miembro y usuario devuelven `avatar_url`; el frontend usa `<img>` con fallback a iniciales si la imagen falla.
- Subir o quitar avatar requiere conexión.

## 14. Decisiones y límites

- **Materializar ocurrencias** simplifica estados por fecha y recordatorios; el coste es regenerar al editar series.
- **Redis** es necesario para WebSockets multi-worker; el scheduler es un proceso separado para no bloquear peticiones.
- **Tailscale Serve** evita gestionar certificados y no abre puertos a Internet.
- Las excepciones “solo esta ocurrencia” y los adjuntos quedan fuera de esta versión.
- El calendario semanal usa scroll horizontal en móviles estrechos.

## 15. Backups automáticos

- `scripts/backup.sh` genera cada ejecución:
  - `db-*.sql.gz` con `pg_dump`;
  - `media-*.tar.gz` desde `/app/media` (avatares y tickets);
  - `env-*.env.gz` con el `.env` y permisos `600`.
- `tandem-backup.timer` ejecuta el servicio a las 00:17, 06:17, 12:17 y 18:17.
- La retención elimina archivos con más de 10 días.
- Los backups viven en `/mnt/data/tandem/backups` y están excluidos de Git.


## Invitación inicial y multiusuario

- `python manage.py create_initial_invite` crea un espacio vacío (si no existe) y un código de un solo uso.
- Al registrarse la primera persona, el backend rota el código automáticamente y desactiva `invite_code_single_use`.
- El nuevo código aparece en Ajustes y puede reutilizarse para invitar a cualquier número de personas.
- `ALLOW_NEW_COUPLES=false` impide crear espacios nuevos sin código; todos los registros se unen a un espacio existente.

## Idioma

- `User.language` guarda `es` o `en`.
- El frontend usa `I18nService`, el pipe `t` y `localStorage` para cambiar la interfaz al instante.
- Las fechas y recurrencias usan el locale del idioma activo.
- Los avisos push se generan por destinatario con su idioma (`accounts.i18n`).

## Pruebas E2E

Las pruebas de Playwright usan dos usuarios fijos. En un entorno local se preparan con:

```bash
python manage.py create_e2e_users
```

Nunca deben usarse en producción.
