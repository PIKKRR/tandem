# Tandem

Agenda privada para dos personas: citas, medicación, planes, avisos compartidos, sobres de gastos y listas de la compra. Cada evento tiene el estado de cada uno y solo se completa cuando ambas personas lo marcan.

> **Despliegue:** instancia privada autoalojada en una Raspberry Pi 5, accesible solo por Tailscale.

Historial de cambios en [CHANGELOG.md](CHANGELOG.md).


PWA instalable, responsive, con modo claro/oscuro, notificaciones Web Push nativas y sincronización en tiempo real. Pensada para ejecutarse en una Raspberry Pi 5 y accederse por Tailscale.

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Python 3.13 · Django 5.2 · Django REST Framework |
| Tiempo real | Django Channels + Redis |
| Base de datos | PostgreSQL 17 |
| Frontend | Angular 20 · TypeScript · Signals |
| PWA / Push | Service Worker con Workbox · VAPID nativo |
| Infraestructura | Docker · Docker Compose · Nginx |
| Acceso remoto | Tailscale Serve (HTTPS sin abrir puertos) |
| Pruebas | Django TestCase · Playwright E2E |

## Estado actual

- Login JWT con refresh de larga duración y opción “recordarme”.
- Dos cuentas en un espacio compartido (Raquel y Antonio en el seeder).
- Eventos individuales y compartidos, con estado por persona.
- Recurrencia diaria, semanal (días), mensual y anual.
- Múltiples recordatorios por evento.
- Posponer sin cambiar la hora original.
- Regla de finalización compartida.
- WebSockets para reflejar cambios al instante.
- Push nativo con claves VAPID propias.
- Aviso push al otro miembro cuando uno crea un evento, lo completa o lo pospone, con título y fecha.
- Calendario mes/semana/día y agenda con filtros.
- Sobres de gastos compartidos: cuentas con saldo, ingresos/gastos, etiquetas con color, tiempo real y aviso push al añadir un movimiento.
- Listas de la compra compartidas: supermercados con color, plantillas de productos reutilizables, productos con checkbox estilo Notion, cierre con importe y ticket, gasto opcional en un sobre, tiempo real y avisos push por lista. Las compras cerradas se pueden editar para cambiar importe, ticket, cuenta de gastos o productos.
- Backup automático cada 6 horas de PostgreSQL, media y `.env`, con retención de 10 días.
- Botón central contextual: en Agenda y Calendario crea un evento; en Gastos abre un movimiento sobre la cuenta seleccionada.
- Avatar propio con recorte cuadrado y fallback a iniciales.
- Modo sin conexión: caché de la última agenda, cola de cambios y sincronización automática al volver la red, con claves de idempotencia para no duplicar eventos, completados, posposiciones, sobres, movimientos ni etiquetas al reintentar.
- Instalación como PWA en iOS/Android/escritorio.

## Arquitectura

```text
Navegador / PWA
      │ HTTPS (Tailscale Serve, 8444)
      ▼
proxy Nginx ──────────────► frontend Nginx (Angular)
      │                           │
      ├── /api, /admin, /static ──┤
      └── /ws ────────────────────┤
                                  ▼
                          backend (uvicorn + Channels)
                            │                 │
                        PostgreSQL          Redis
                            ▲
                      scheduler (recordatorios cada 30 s)
```

Detalle completo en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Desarrollo local

Requisitos: Python 3.13+, Node 22+, npm.

### Backend

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r backend\requirements.txt

$env:DB_ENGINE = "sqlite"
$env:DJANGO_DEBUG = "true"
$env:REDIS_URL = "none"   # usa la capa en memoria; en la Pi sí se usa Redis
$env:SEED_PASSWORD = "elige-una-contraseña-local"
cd backend
..\.venv\Scripts\python manage.py migrate
..\.venv\Scripts\python manage.py seed_demo --reset-passwords
# Añade --with-events si quieres los eventos de ejemplo

..\.venv\Scripts\uvicorn config.asgi:application --host 127.0.0.1 --port 8000 --reload
```

`DB_ENGINE=sqlite` es solo para desarrollo rápido. Producción usa PostgreSQL mediante `DATABASE_URL` y Redis para WebSockets.

### Frontend

```powershell
cd frontend
npm install
npm start
```

Abre `http://localhost:4200`. El proxy de Angular reenvía `/api` y `/ws` al backend.

### Credenciales del seeder

El seeder crea dos cuentas usando los valores de `.env`:

| Variable | Por defecto |
|---|---|
| `SEED_USER_A_USERNAME` / `SEED_USER_A_NAME` | `raquel` / Raquel |
| `SEED_USER_B_USERNAME` / `SEED_USER_B_NAME` | `antonio` / Antonio |
| `SEED_PASSWORD` | valor de tu `.env` |

Define `SEED_PASSWORD` antes del primer arranque (o cámbiala después en **Ajustes**). No reutilices contraseñas de ejemplo.

## Despliegue en Raspberry Pi

La carpeta de destino es `/mnt/data/tandem`. El `docker-compose.yml` levanta PostgreSQL, Redis, backend, scheduler, frontend y proxy Nginx.

### 1. Copiar el proyecto

```bash
rsync -av --exclude node_modules --exclude .venv --exclude frontend/dist \
  ./ pi@raspberrypi:/mnt/data/tandem/
```

### 2. Generar `.env`

En un equipo con Python y las dependencias instaladas:

```bash
python scripts/bootstrap_env.py \
  --hostname raspberrypi.tailXXXX.ts.net \
  --port 8444
```

O copia `.env.example` a `.env` y cambia todos los secretos. El script genera `DJANGO_SECRET_KEY`, contraseña de PostgreSQL y claves VAPID.

### 3. Construir y arrancar

```bash
cd /mnt/data/tandem
docker compose build
docker compose up -d
docker compose ps
```

El backend ejecuta migraciones, `collectstatic` y `seed_demo` al arrancar. Por defecto el seeder solo asegura las dos cuentas y el espacio, **sin crear eventos**; usa `seed_demo --with-events` si quieres ejemplos. El scheduler espera a que el backend esté sano.

### 4. Publicar por Tailscale

```bash
tailscale serve --bg --https=8444 8088
tailscale serve status
```

La URL será:

```text
https://raspberrypi.tailXXXX.ts.net:8444
```

El Caddy existente de la Pi no se toca: Tandem escucha en `127.0.0.1:8088` y Tailscale Serve añade TLS y acceso solo desde tu tailnet.

### 5. Comprobar

```bash
curl -fsS http://127.0.0.1:8088/api/health/
curl -fsS https://raspberrypi.tailXXXX.ts.net:8444/api/health/
```

### 6. Arranque automático tras un reinicio

Los servicios usan `restart: unless-stopped`, así que Docker los levanta al arrancar. Para asegurar que `/mnt/data` esté montado antes y que el proyecto se reconcilie aunque los contenedores se hayan parado:

```bash
sudo cp deploy/systemd/tandem.service /etc/systemd/system/tandem.service
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo cp deploy/systemd/docker.service.d/10-wait-mnt-data.conf \
  /etc/systemd/system/docker.service.d/10-wait-mnt-data.conf
sudo systemctl daemon-reload
sudo systemctl enable --now tandem.service
systemctl is-enabled docker tailscaled tandem.service
```

`tandem.service` espera a `mnt-data.mount`, comprueba que el disco está montado y ejecuta `docker compose up -d`. Si el disco externo no está disponible, no arranca Tandem en lugar de crear volúmenes vacíos. Tailscale conserva la configuración de `tailscale serve` entre reinicios.

## Notificaciones push

- Las claves VAPID se generan con `scripts/bootstrap_env.py` o `scripts/generate_vapid.py`.
- La app pide permiso desde **Ajustes → Notificaciones**.
- Al crear un evento, el otro miembro recibe un push inmediato con el título y la fecha. Se envía en segundo plano para no retrasar el guardado y respeta `push_enabled`.
- Cuando alguien completa o pospone una tarea compartida, el resto de participantes recibe también un push con la acción y la nueva hora. No se avisa a quien ya la tenía completada ni a uno mismo.
- Al añadir un ingreso o gasto, el otro miembro recibe un push con la cantidad, la etiqueta y el sobre.
- Al crear, editar o borrar una lista de la compra se avisa al otro con el supermercado y la fecha.
- Marcar productos no genera push individual; los cambios se ven en tiempo real dentro de la lista.
- En iPhone hay que instalar primero la PWA en la pantalla de inicio y abrirla desde ahí (iOS 16.4+). Safari no permite push en una pestaña normal.
- El scheduler revisa avisos cada 30 segundos y envía los que correspondan.
- Posponer crea un aviso nuevo sin modificar la hora original del evento.

## Pruebas

### Backend

```bash
cd backend
DB_ENGINE=sqlite DJANGO_DEBUG=true python manage.py test
```

### E2E con Playwright

Con backend y frontend de desarrollo arrancados:

```bash
cd frontend
npx playwright install chromium
npm run e2e
```

Contra producción:

```bash
E2E_BASE_URL=https://raspberrypi.tailXXXX.ts.net:8444 npm run e2e
```

Pruebas opcionales que necesitan HTTPS y service worker:

```bash
E2E_BASE_URL=https://raspberrypi.tailXXXX.ts.net:8444 E2E_PUSH=1 npm run e2e
E2E_BASE_URL=https://raspberrypi.tailXXXX.ts.net:8444 E2E_OFFLINE=1 npm run e2e
```

El test de push abre un navegador con interfaz (`headless: false`) porque Chromium headless deniega el permiso de notificaciones; es la única forma de validar la suscripción real.

Las pruebas cubren login, persistencia de sesión, calendario, selección de fecha, tema, alta de evento, posposición, finalización individual, regla compartida, tiempo real, filtros, edición, borrado, avatar, responsive móvil, sobres de gastos, saldo, etiquetas, listas de la compra, productos, cierre con importe, push y cola offline.

## Backups

Backup automático cada 6 horas con retención de 10 días:

- PostgreSQL: `backups/db-*.sql.gz`.
- Media (avatares y tickets): `backups/media-*.tar.gz`.
- Configuración: `backups/env-*.env.gz` con permisos `600`.

El timer de systemd ejecuta `scripts/backup.sh` a las 00:17, 06:17, 12:17 y 18:17. Para instalarlo en la Raspberry:

```bash
sudo cp deploy/systemd/tandem-backup.service /etc/systemd/system/
sudo cp deploy/systemd/tandem-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now tandem-backup.timer
sudo systemctl start tandem-backup.service
systemctl list-timers tandem-backup.timer
```

Restaurar la base de datos:

```bash
gunzip -c backups/db-2026-11-29_18-54-34.sql.gz \
  | docker compose exec -T db psql -U tandem tandem
```

Restaurar media:

```bash
docker compose exec -T backend tar xzf - -C /app/media \
  < backups/media-2026-11-29_18-54-34.tar.gz
```

Los backups están excluidos de Git porque contienen secretos y datos personales.

## Estructura

```text
tandem/
├── backend/
│   ├── accounts/          usuarios, pareja, JWT, push
│   ├── events/            eventos, ocurrencias, estados, recordatorios
│   ├── budgets/           sobres, ingresos/gastos y etiquetas
│   ├── shopping/          listas de la compra, productos y supermercados
│   ├── config/            settings, ASGI, URLs, canales
│   └── Dockerfile
├── frontend/
│   ├── src/app/core/      auth, API, realtime, tema, push
│   ├── src/app/features/  auth, agenda, calendario, eventos, gastos, compra, ajustes
│   ├── src/app/shared/    componentes reutilizables
│   ├── src/sw.js          service worker (Workbox + push)
│   └── Dockerfile
├── proxy/nginx.conf       API, WebSocket y SPA
├── scripts/               seeder, VAPID, entorno, iconos
├── docs/ARCHITECTURE.md
├── docker-compose.yml
└── .env.example
```

## Seguridad

- La app no se expone a Internet: Tailscale Serve solo escucha en la interfaz del tailnet.
- JWT con access token corto, refresh de 180 días, rotación y blacklist.
- PostgreSQL y Redis no publican puertos al host.
- El proxy solo publica `127.0.0.1:8088`.
- `SECRET_KEY`, contraseña de base de datos y claves VAPID viven en `.env` (permisos `600`).
- Cambia `SEED_PASSWORD` tras el primer acceso si el dispositivo no es de confianza.

## Limitaciones conocidas

- La vista semanal usa columnas con scroll horizontal en pantallas muy pequeñas.
- La edición de una serie conserva el historial pasado, pero no implementa “solo esta ocurrencia” (excepciones por fecha).
- Las notificaciones push dependen del navegador; iOS exige PWA instalada.
- El calendario materializa un año de ocurrencias y el scheduler extiende el horizonte automáticamente.
- Sin conexión se puede consultar la última agenda cacheada y crear/editar/completar/posponer; los cambios se envían al recuperar red. Los eventos creados offline no admiten acciones hasta sincronizarse y la vista detalle de esos borradores no está disponible.
- El avatar se sirve desde `/uploads/` (volumen `media`) y se recorta a 512×512 WebP.
- En la compra offline se guardan listas, productos, cambios de estado y el importe de cierre. La foto del ticket requiere conexión; el importe se puede añadir después.
