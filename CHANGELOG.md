# Changelog

Todas las cambios relevantes de Tandem. Formato basado en Keep a Changelog.

## [2026-12-02]

### Añadido — Multiusuario sin límite

- Se ha eliminado el límite de dos personas por espacio. Ahora pueden unirse tantas personas como se quiera con el mismo código de invitación.
- La agenda, los estados individuales, los avisos push, los gastos y la compra funcionan con cualquier número de participantes.
- El espacio compartido se presenta como «Nuestro espacio», sin referencias a una pareja.

### Añadido — Invitación inicial de un solo uso

- Nuevo comando `create_initial_invite` para preparar un espacio vacío y generar un código de invitación de un solo uso.
- Scripts de despliegue `scripts/initial_invite.sh` y `scripts/initial_invite.ps1`.
- Al registrar la primera persona, el código se renueva automáticamente y el nuevo código de Ajustes queda disponible para invitar a más personas.

### Añadido — Español e inglés

- Selector de idioma en **Ajustes → Idioma**, guardado en el perfil de cada persona.
- Interfaz completa traducida al inglés: agenda, calendario, eventos, gastos, compra, ajustes, autenticación y componentes compartidos.
- Fechas, horas, recurrencias y recordatorios adaptados al idioma.
- Notificaciones push generadas en el idioma de cada destinatario.
- Selector rápido de idioma en las pantallas de entrar y registrarse.

### Añadido — Despliegue limpio

- Nuevo `README.md` bilingüe, paso a paso, pensado para instalar Tandem en cualquier mini PC u homelab.
- `.env.example` genérico y sin datos de ejemplo.
- `scripts/bootstrap_env.py` genera secretos y claves VAPID para una instalación nueva, con modo local y modo Tailscale.
- El arranque ya no ejecuta ningún seeder ni crea usuarios, eventos, compras o cuentas de ejemplo.

### Eliminado

- Comando `seed_demo` y variables `SEED_*`: el repositorio queda limpio de usuarios, eventos, compras y movimientos de ejemplo.
- Límite de dos miembros y textos que asumían una pareja.

## [2026-11-29]

### Añadido — Compra compartida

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

### Añadido — Backups automáticos

- Backup cada 6 horas de PostgreSQL, media y `.env`.
- Retención automática de los últimos 10 días.
- Timer y servicio systemd incluidos en `deploy/systemd/`.
- Los backups quedan en `/mnt/data/tandem/backups` y están excluidos de Git.

### Mejorado

- El botón “+ Nueva” de sobres en móvil pasa a ser un botón compacto solo con icono.
- La tira de sobres permite scroll horizontal táctil y el botón de nueva cuenta queda siempre visible.
- Todas las pantallas nuevas son responsive, manteniendo los tokens, tarjetas, tipografía y patrones visuales existentes.
- La barra inferior incorpora **Compra** y mantiene el botón central contextual.

### Corregido

- Los productos y listas creados offline no se duplican al reintentar.
- Los borrados offline repetidos se consideran correctos si el servidor ya devolvió 404.
- Los errores 5xx se conservan en cola en lugar de perder cambios.
- El diálogo de confirmación queda por encima de los modales (plantillas, supermercados, compras) y ya se puede pulsar “Eliminar”.

### Eliminado

- Notificación push por cada producto marcado en una lista de la compra. Los checks se siguen viendo en tiempo real, pero no generan avisos individuales.

## [2026-11-28]

### Añadido — Sobres de gastos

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

### Mejorado

- El botón central pasa a ser contextual: movimiento en Gastos y evento en Agenda/Calendario.
- Se añade la sección Gastos a la navegación lateral e inferior.
- Los importes aceptan coma y punto decimal (`32,13` = `32.13`).

### Corregido

- Idempotencia de creación de sobres, movimientos y etiquetas.
- Reintentos offline sin duplicar datos ni notificaciones.
- Los borrados repetidos no generan errores al sincronizar.

## [2026-11-27]

### Añadido — Base de la aplicación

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

### Añadido — Offline de la agenda

- Caché de agenda, calendario, eventos y pareja en `localStorage`.
- Cola persistente de creación/edición/borrado de eventos, completar/desmarcar y posponer.
- Overlays optimistas con IDs temporales negativos.
- Sincronización automática al recuperar red y sondeo de salud cada 15 segundos.
- Claves de idempotencia para evitar eventos duplicados al reintentar.

### Añadido — Push de estado

- Aviso al crear un evento.
- Aviso al completar o posponer una tarea compartida.
- Los avisos respetan `push_enabled` y no se envían a uno mismo.

### Corregido

- Duplicado de eventos creados offline al reiniciar la app: se añadió `client_mutation_id` único y deduplicación en backend.
- Timeouts de WebSocket por incompatibilidad de `redis-py` 8 con `channels-redis`: se fijó `redis==5.2.1`.
- Notificaciones duplicadas al reintentar completar o posponer.
- Borrados offline de ocurrencias tratados como éxito si el servidor ya no los encuentra.

### Infraestructura

- Arranque automático con `restart: unless-stopped`.
- `tandem.service` espera a `/mnt/data` y ejecuta `docker compose up -d`.
- Drop-in de systemd para que Docker arranque después del montaje.
- Redis sin persistencia, ya que solo se usa como canal efímero.
- Scripts de despliegue, backup, VAPID, iconos y bootstrap de entorno.

## [Inicial]

- Proyecto Tandem: agenda privada para dos personas, autoalojada y accesible por Tailscale.
