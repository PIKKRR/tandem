# Changelog

All notable changes to Telar. Format based on [Keep a Changelog](https://keepachangelog.com/) and [Semantic Versioning](https://semver.org/).

Todos los cambios relevantes de Telar. Formato basado en [Keep a Changelog](https://keepachangelog.com/) y [Semantic Versioning](https://semver.org/).

---

## English

### [1.0.0] - 2026-12-02

#### Added — New name: Telar

- The app is renamed from Tandem to **Telar** to avoid confusion with the language-exchange app.
- New wordmark, PWA manifest, page titles, interface strings, notifications and documentation use the Telar name.
- Internal identifiers, volumes, service and `TANDEM_*` variables are kept so existing installations and databases keep working.

#### Added — Unlimited multi-user spaces

- Removed the two-person limit per space. Any number of people can join with the same invite code.
- Agenda, individual statuses, push notifications, expenses and shopping work with any number of participants.
- The shared space is presented as “Our space”, without couple-specific wording.

#### Added — Single-use initial invite

- New `create_initial_invite` command to prepare an empty space and generate a single-use invite code.
- Deployment scripts `scripts/initial_invite.sh` and `scripts/initial_invite.ps1`.
- When the first person signs up, the code rotates automatically and the new code in Settings can be reused to invite more people.

#### Added — Spanish and English

- Language selector in **Settings → Language**, saved in each person's profile.
- Full English interface: agenda, calendar, events, expenses, shopping, settings, authentication and shared components.
- Dates, times, recurrences and reminders adapt to the language.
- Push notifications are generated in each recipient's language.
- Quick language selector on the sign-in and sign-up screens.

#### Added — Clean deployment

- New bilingual, step-by-step `README.md` to install Telar on any mini PC or homelab.
- Generic `.env.example` with no sample data.
- `scripts/bootstrap_env.py` generates secrets and VAPID keys for a new installation, with local and Tailscale modes.
- Startup no longer runs any seeder or creates sample users, events, purchases or accounts.

#### Removed

- `seed_demo` command and `SEED_*` variables: the repository is clean of sample users, events, purchases and transactions.
- Two-member limit and wording that assumed a couple.

### [2026-11-29]

#### Added — Shared shopping

- New **Shopping** section with shared shopping lists.
- Manageable supermarkets with name and color, with initial supermarkets: Mercadona, Carrefour, Lidl, Aldi, Dia, Eroski, Alcampo and Other.
- Lists with supermarket, date and a switch to reflect the expense in an expense account.
- Reusable shopping templates with name and products; when creating a list you can import a template or start empty.
- Product editing from the edit modal itself, both in open lists and closed purchases.
- Notion-style products: one line per product, checkbox, strikethrough when checked, and edit/delete for each line.
- Closing a purchase with amount and optional receipt photo.
- When editing a closed purchase you can assign, move or remove the expense account, showing the current account if it was already linked.
- Closing a purchase with the expense switch enabled automatically creates or updates an expense in the chosen envelope. Deleting the purchase also deletes that expense.
- Recent purchases history sorted by closing date, with supermarket, date and amount.
- Gestures on closed purchases:
  - swipe left/right to delete with confirmation;
  - long-press to edit amount or receipt;
  - single click to see details, products and photo.
- Contextual central button: in **Shopping** it creates a list; in **Expenses** it opens a transaction; in **Agenda/Calendar** it creates an event.
- Push when creating, editing or deleting a list (includes supermarket and date).
- Push when checking a product: “Antonio picked up Tomatoes”.
- Offline mode for supermarkets, lists, products and closing with an amount, with temporary IDs, remapping on sync and idempotency keys.
- The receipt can be added after closing the purchase; offline the amount is saved and the photo uploads when the connection returns.

#### Added — Automatic backups

- Backup every 6 hours of PostgreSQL, media and `.env`.
- Automatic retention of the last 10 days.
- systemd timer and service included in `deploy/systemd/`.
- Backups are stored in `/mnt/data/tandem/backups` and excluded from Git.

#### Improved

- The “+ New” envelope button on mobile becomes a compact icon-only button.
- The envelope strip allows touch horizontal scrolling and the new account button is always visible.
- All new screens are responsive, keeping the existing tokens, cards, typography and visual patterns.
- The bottom bar adds **Shopping** and keeps the contextual central button.

#### Fixed

- Products and lists created offline are not duplicated when retrying.
- Repeated offline deletions are treated as successful if the server already returned 404.
- 5xx errors stay in the queue instead of losing changes.
- The confirmation dialog stays above modals (templates, supermarkets, purchases) and “Delete” can now be pressed.

#### Removed

- Push notification for each checked product in a shopping list. Checks are still shown in real time but do not generate individual alerts.

### [2026-11-28]

#### Added — Expense envelopes

- Expense accounts (“envelopes”) with name, color, balance, income and expenses.
- Dashboard with tabs per envelope and balance calculated as income − expenses.
- Income/expense transactions with amount, date, optional description and required tag.
- Configurable tags with name and color, with initial tags.
- Avatars of who created each transaction.
- Push notifications to the other member when adding a transaction.
- Offline mode for accounts, transactions and tags, with persistent queue, temporary IDs and idempotency keys.
- Swipe to delete transactions and long-press to edit.
- Long-press to edit/delete envelopes.
- Tag management link from Settings.

#### Improved

- The central button becomes contextual: transaction in Expenses and event in Agenda/Calendar.
- The Expenses section is added to the side and bottom navigation.
- Amounts accept comma and decimal point (`32,13` = `32.13`).

#### Fixed

- Idempotency for creating envelopes, transactions and tags.
- Offline retries without duplicating data or notifications.
- Repeated deletions do not generate errors when syncing.

### [2026-11-27]

#### Added — Application foundation

- Shared agenda for two people with individual and shared events.
- Per-person status and shared completion: the event is only completed when both mark it.
- Daily, weekly by days, monthly and yearly recurrence.
- Multiple reminders per event.
- Snooze without changing the original time.
- Month/week/day calendar and agenda with filters.
- JWT login with long-lived refresh and “remember me” option.
- Invitations to join the shared space.
- Avatars with upload, 512×512 square crop, WebP and initials fallback.
- Light/dark/automatic theme.
- Installable PWA with service worker and app cache.
- Native Web Push with own VAPID keys.
- WebSockets with Django Channels and Redis for real-time changes.
- Docker Compose with PostgreSQL, Redis, backend, scheduler, frontend and Nginx proxy.
- Raspberry Pi deployment with Tailscale Serve and HTTPS.

#### Added — Agenda offline

- Cache of agenda, calendar, events and couple in `localStorage`.
- Persistent queue for creating/editing/deleting events, completing/uncompleting and snoozing.
- Optimistic overlays with negative temporary IDs.
- Automatic sync when the network returns and health polling every 15 seconds.
- Idempotency keys to avoid duplicate events when retrying.

#### Added — Status push

- Notification when creating an event.
- Notification when completing or snoozing a shared task.
- Notifications respect `push_enabled` and are not sent to yourself.

#### Fixed

- Duplicate events created offline when restarting the app: a unique `client_mutation_id` and backend deduplication were added.
- WebSocket timeouts due to `redis-py` 8 incompatibility with `channels-redis`: pinned `redis==5.2.1`.
- Duplicate notifications when retrying complete or snooze.
- Offline occurrence deletions treated as successful if the server no longer finds them.

#### Infrastructure

- Automatic startup with `restart: unless-stopped`.
- `tandem.service` waits for `/mnt/data` and runs `docker compose up -d`.
- systemd drop-in so Docker starts after the mount.
- Redis without persistence, since it is only used as an ephemeral channel.
- Deployment, backup, VAPID, icon and environment bootstrap scripts.

### [Initial]

- Telar project: private agenda for two people, self-hosted and accessible via Tailscale.

---

## Español

### [1.0.0] - 2026-12-02

#### Añadido — Nuevo nombre Telar

- La aplicación pasa de llamarse Tandem a **Telar** para evitar confusiones con la app de intercambio de idiomas.
- Nuevo logotipo textual, manifiesto PWA, títulos de página, textos de interfaz, notificaciones y documentación con el nombre Telar.
- Se mantienen los identificadores internos, volúmenes, servicio y variables `TANDEM_*` para no romper instalaciones existentes ni la base de datos.

#### Añadido — Multiusuario sin límite

- Se ha eliminado el límite de dos personas por espacio. Ahora pueden unirse tantas personas como se quiera con el mismo código de invitación.
- La agenda, los estados individuales, los avisos push, los gastos y la compra funcionan con cualquier número de participantes.
- El espacio compartido se presenta como «Nuestro espacio», sin referencias a una pareja.

#### Añadido — Invitación inicial de un solo uso

- Nuevo comando `create_initial_invite` para preparar un espacio vacío y generar un código de invitación de un solo uso.
- Scripts de despliegue `scripts/initial_invite.sh` y `scripts/initial_invite.ps1`.
- Al registrar la primera persona, el código se renueva automáticamente y el nuevo código de Ajustes queda disponible para invitar a más personas.

#### Añadido — Español e inglés

- Selector de idioma en **Ajustes → Idioma**, guardado en el perfil de cada persona.
- Interfaz completa traducida al inglés: agenda, calendario, eventos, gastos, compra, ajustes, autenticación y componentes compartidos.
- Fechas, horas, recurrencias y recordatorios adaptados al idioma.
- Notificaciones push generadas en el idioma de cada destinatario.
- Selector rápido de idioma en las pantallas de entrar y registrarse.

#### Añadido — Despliegue limpio

- Nuevo `README.md` bilingüe, paso a paso, pensado para instalar Telar en cualquier mini PC u homelab.
- `.env.example` genérico y sin datos de ejemplo.
- `scripts/bootstrap_env.py` genera secretos y claves VAPID para una instalación nueva, con modo local y modo Tailscale.
- El arranque ya no ejecuta ningún seeder ni crea usuarios, eventos, compras o cuentas de ejemplo.

#### Eliminado

- Comando `seed_demo` y variables `SEED_*`: el repositorio queda limpio de usuarios, eventos, compras y movimientos de ejemplo.
- Límite de dos miembros y textos que asumían una pareja.

### [2026-11-29]

#### Añadido — Compra compartida

- Nueva sección **Compra** con listas de la compra compartidas.
- Supermercados gestionables con nombre y color, con supermercados iniciales: Mercadona, Carrefour, Lidl, Aldi, Dia, Eroski, Alcampo y Otros.
- Listas con supermercado, fecha e interruptor para reflejar el gasto en una cuenta de gastos.
- Plantillas de compra reutilizables con nombre y productos; al crear una lista se puede importar una plantilla o empezar vacía.
- Edición de productos desde el propio modal de edición, tanto en listas abiertas como en compras cerradas.
- Productos en formato Notion: una línea por producto, checkbox, texto tachado al marcarlo y edición/borrado de cada línea.
- Cierre de compra con importe y foto opcional del ticket.
- Al editar una compra cerrada se puede asignar, mover o quitar la cuenta de gastos, mostrando la cuenta actual si ya estaba asociada.
- Al cerrar una compra con el gasto activado se crea o actualiza automáticamente un gasto en el sobre elegido. Al borrar la compra se borra también ese gasto.
- Historial de últimas compras ordenado por fecha de cierre, con supermercado, fecha e importe.
- Gestos en compras cerradas:
  - deslizar a izquierda/derecha para borrar con confirmación;
  - pulsación larga para editar importe o ticket;
  - clic simple para ver el detalle, productos y foto.
- Botón central contextual: en **Compra** crea una lista; en **Gastos** abre un movimiento; en **Agenda/Calendario** crea un evento.
- Push al crear, editar o borrar una lista (incluye supermercado y fecha).
- Push al marcar un producto: “Antonio ha cogido Tomates”.
- Modo offline para supermercados, listas, productos y cierre con importe, con IDs temporales, remapeo al sincronizar y claves de idempotencia.
- El ticket se puede añadir después de cerrar la compra; en offline se guarda el importe y la foto se sube al recuperar conexión.

#### Añadido — Backups automáticos

- Backup cada 6 horas de PostgreSQL, media y `.env`.
- Retención automática de los últimos 10 días.
- Timer y servicio systemd incluidos en `deploy/systemd/`.
- Los backups quedan en `/mnt/data/tandem/backups` y están excluidos de Git.

#### Mejorado

- El botón “+ Nueva” de sobres en móvil pasa a ser un botón compacto solo con icono.
- La tira de sobres permite scroll horizontal táctil y el botón de nueva cuenta queda siempre visible.
- Todas las pantallas nuevas son responsive, manteniendo los tokens, tarjetas, tipografía y patrones visuales existentes.
- La barra inferior incorpora **Compra** y mantiene el botón central contextual.

#### Corregido

- Los productos y listas creados offline no se duplican al reintentar.
- Los borrados offline repetidos se consideran correctos si el servidor ya devolvió 404.
- Los errores 5xx se conservan en cola en lugar de perder cambios.
- El diálogo de confirmación queda por encima de los modales (plantillas, supermercados, compras) y ya se puede pulsar “Eliminar”.

#### Eliminado

- Notificación push por cada producto marcado en una lista de la compra. Los checks se siguen viendo en tiempo real, pero no generan avisos individuales.

### [2026-11-28]

#### Añadido — Sobres de gastos

- Cuentas de gastos («sobres») con nombre, color, saldo, ingresos y gastos.
- Dashboard con tabs por sobre y saldo calculado como ingresos − gastos.
- Movimientos de ingreso/gasto con importe, fecha, descripción opcional y etiqueta obligatoria.
- Etiquetas configurables con nombre y color, con etiquetas iniciales.
- Avatares de quién creó cada movimiento.
- Avisos push al otro miembro al añadir un movimiento.
- Modo offline para cuentas, movimientos y etiquetas, con cola persistente, IDs temporales y claves de idempotencia.
- Borrado de movimientos deslizando y edición con pulsación larga.
- Edición/borrado de sobres con pulsación larga.
- Enlace de gestión de etiquetas desde Ajustes.

#### Mejorado

- El botón central pasa a ser contextual: movimiento en Gastos y evento en Agenda/Calendario.
- Se añade la sección Gastos a la navegación lateral e inferior.
- Los importes aceptan coma y punto decimal (`32,13` = `32.13`).

#### Corregido

- Idempotencia de creación de sobres, movimientos y etiquetas.
- Reintentos offline sin duplicar datos ni notificaciones.
- Los borrados repetidos no generan errores al sincronizar.

### [2026-11-27]

#### Añadido — Base de la aplicación

- Agenda compartida para dos personas con eventos individuales y compartidos.
- Estado por persona y finalización compartida: el evento solo se completa cuando ambos lo marcan.
- Recurrencia diaria, semanal por días, mensual y anual.
- Múltiples recordatorios por evento.
- Posponer sin cambiar la hora original.
- Calendario mes/semana/día y agenda con filtros.
- Login JWT con refresh de larga duración y opción «recordarme».
- Invitaciones para unirse al espacio compartido.
- Avatares con subida, recorte cuadrado 512×512, WebP y fallback a iniciales.
- Modo claro/oscuro/automático.
- PWA instalable con service worker y caché de la app.
- Web Push nativo con claves VAPID propias.
- WebSockets con Django Channels y Redis para cambios en tiempo real.
- Docker Compose con PostgreSQL, Redis, backend, scheduler, frontend y proxy Nginx.
- Despliegue en Raspberry Pi con Tailscale Serve y HTTPS.

#### Añadido — Offline de la agenda

- Caché de agenda, calendario, eventos y pareja en `localStorage`.
- Cola persistente de creación/edición/borrado de eventos, completar/desmarcar y posponer.
- Overlays optimistas con IDs temporales negativos.
- Sincronización automática al recuperar red y sondeo de salud cada 15 segundos.
- Claves de idempotencia para evitar eventos duplicados al reintentar.

#### Añadido — Push de estado

- Aviso al crear un evento.
- Aviso al completar o posponer una tarea compartida.
- Los avisos respetan `push_enabled` y no se envían a uno mismo.

#### Corregido

- Duplicado de eventos creados offline al reiniciar la app: se añadió `client_mutation_id` único y deduplicación en backend.
- Timeouts de WebSocket por incompatibilidad de `redis-py` 8 con `channels-redis`: se fijó `redis==5.2.1`.
- Notificaciones duplicadas al reintentar completar o posponer.
- Borrados offline de ocurrencias tratados como éxito si el servidor ya no los encuentra.

#### Infraestructura

- Arranque automático con `restart: unless-stopped`.
- `tandem.service` espera a `/mnt/data` y ejecuta `docker compose up -d`.
- Drop-in de systemd para que Docker arranque después del montaje.
- Redis sin persistencia, ya que solo se usa como canal efímero.
- Scripts de despliegue, backup, VAPID, iconos y bootstrap de entorno.

### [Inicial]

- Proyecto Telar: agenda privada para dos personas, autoalojada y accesible por Tailscale.
