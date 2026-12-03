# Security audit · Auditoría de seguridad

**Project:** Telar · **Date:** 2026-12-03 · **Version audited:** 1.1.0

This document records the security review of Telar. It is a self-hosted application, normally reachable only through localhost, a private LAN or Tailscale.

Este documento recoge la revisión de seguridad de Telar. Es una aplicación autoalojada, normalmente accesible solo por localhost, una red local privada o Tailscale.

---

## English

### Scope

- Django REST API, JWT authentication, permissions and object isolation.
- Registration, invitation codes, password handling and push subscriptions.
- Shopping receipt uploads, avatars and media serving.
- Docker Compose, nginx proxy, headers and production configuration.
- Python and npm dependencies.
- Frontend authentication storage and service worker.

### Tools and method

- Manual source review of `backend/`, `proxy/`, `docker-compose.yml` and `frontend/src/`.
- `bandit -ll -r backend`: no medium/high findings.
- `pip-audit -r backend/requirements.txt`: after updates, **no known vulnerabilities**.
- `npm audit --omit=dev`: **0 vulnerabilities** in production dependencies.
- `npm audit`: remaining advisories are in build-time/dev tooling and are documented below.
- [Vigolium](https://www.vigolium.com/) was reviewed as an agentic security scanner. Its source-audit methodology informed this review. It was not executed against production: active scanning was intentionally avoided to prevent downtime or data risk.

### Findings and fixes

| Severity | Finding | Status |
|---|---|---|
| Critical | `SECRET_KEY` fell back to a public value; anyone could forge JWTs and impersonate any user. | **Fixed.** The backend refuses to start outside development if the key is missing, public or shorter than 50 characters. |
| High | Shopping receipts accepted any file, with the original extension and predictable path, and nginx served them publicly. This allowed stored XSS, oversized files and guessable media URLs. | **Fixed.** Receipts are validated with Pillow, limited to 10 MB, re-encoded as WebP and stored with random filenames. |
| High | Django 5.2.6, DRF 3.16.1, Pillow 11.3.0 and python-dotenv 1.1.1 had known vulnerabilities. | **Fixed.** Upgraded to Django 5.2.17, DRF 3.18.2, Pillow 13.0.0 and python-dotenv 1.2.2. |
| Medium | Push subscription endpoints were not validated, allowing an authenticated user to make the server POST to arbitrary internal URLs (SSRF). | **Fixed.** Only HTTPS endpoints on known browser push services are accepted. |
| Medium | Missing Content-Security-Policy/HSTS/COOP/CORP and nginx version disclosure. | **Fixed.** Added security headers, hid nginx version and raised the body limit to 12 MB. |

### Reviewed with no critical findings

- JWT access tokens last 30 minutes; refresh tokens rotate and are blacklisted after rotation.
- Object queries are scoped by the authenticated user's shared space in events, expenses, shopping and members.
- Registration requires an invite code; the initial code is single-use and rotates after the first account.
- Password validators enforce minimum length, common-password and numeric checks.
- Avatar uploads are size-limited, verified with Pillow, cropped and re-encoded to WebP.
- Production uses `DJANGO_DEBUG=false`, `DJANGO_SECURE_COOKIES=true`, a 96-character secret and a private PostgreSQL/Redis network.
- Only the proxy is published, and only on `127.0.0.1`; PostgreSQL and Redis are internal.
- `.env`, databases, media and backups are excluded from Git.
- Backups live in a root-only directory and are created before deployments.

### Remaining recommendations

These are not blockers for the current private deployment:

1. **Token storage.** Access and refresh tokens live in `localStorage`. A future XSS could steal them. The CSP added in 1.1.0 reduces that risk. Moving to httpOnly cookies or short-lived WebSocket tickets would be the next step.
2. **WebSocket token in query string.** Tokens appear in nginx/uvicorn access logs. Avoid logging query strings or authenticate WebSockets with a header/subprotocol.
3. **Login rate limiting.** Tailscale Serve makes all clients appear as `127.0.0.1` to nginx, so a simple IP rate limit would affect everyone. A per-username application throttle or fail2ban integration is preferable.
4. **Media access.** Uploaded files are served from `/uploads/` without authentication, but new filenames are random and receipts are re-encoded. For stricter privacy, serve media through Django with permission checks or signed URLs.
5. **Dev dependency advisories.** `npm audit` still reports moderate/high issues in build tooling (`workbox-build`, `tar`, `glob`, `minimatch`). They are not part of the runtime image; production dependencies report 0 vulnerabilities.
6. **CSP `unsafe-inline` for styles.** Required by Angular component styles. Scripts remain restricted to `'self'`.

---

## Español

### Alcance

- API Django REST, autenticación JWT, permisos y aislamiento por espacio.
- Registro, códigos de invitación, contraseñas y suscripciones push.
- Subida de tickets de compra, avatares y servido de archivos.
- Docker Compose, proxy nginx, cabeceras y configuración de producción.
- Dependencias Python y npm.
- Almacenamiento de autenticación en el frontend y service worker.

### Herramientas y método

- Revisión manual de `backend/`, `proxy/`, `docker-compose.yml` y `frontend/src/`.
- `bandit -ll -r backend`: sin hallazgos medios/altos.
- `pip-audit -r backend/requirements.txt`: tras actualizar, **sin vulnerabilidades conocidas**.
- `npm audit --omit=dev`: **0 vulnerabilidades** en dependencias de producción.
- `npm audit`: los avisos restantes están en herramientas de build/desarrollo y se documentan abajo.
- Se revisó [Vigolium](https://www.vigolium.com/) como escáner de seguridad agentico. Su metodología de auditoría de código ha guiado esta revisión. No se ejecutó contra producción: se evitó un escaneo activo para no provocar caídas ni riesgos sobre los datos.

### Hallazgos y correcciones

| Severidad | Hallazgo | Estado |
|---|---|---|
| Crítica | `SECRET_KEY` usaba un valor público por defecto; cualquiera podía falsificar JWT y suplantar usuarios. | **Corregido.** El backend no arranca fuera de desarrollo si la clave falta, es pública o tiene menos de 50 caracteres. |
| Alta | Los tickets de compra aceptaban cualquier archivo, conservaban extensión y ruta predecible, y nginx los servía públicamente. Permitía XSS almacenado, archivos enormes y URLs adivinables. | **Corregido.** Se validan con Pillow, máximo 10 MB, se re-codifican a WebP y se guardan con nombre aleatorio. |
| Alta | Django 5.2.6, DRF 3.16.1, Pillow 11.3.0 y python-dotenv 1.1.1 tenían vulnerabilidades conocidas. | **Corregido.** Actualizados a Django 5.2.17, DRF 3.18.2, Pillow 13.0.0 y python-dotenv 1.2.2. |
| Media | Los endpoints push no se validaban; un usuario autenticado podía hacer que el servidor enviara peticiones a URLs internas arbitrarias (SSRF). | **Corregido.** Solo se aceptan endpoints HTTPS de servicios push conocidos. |
| Media | Faltaban Content-Security-Policy/HSTS/COOP/CORP y se mostraba la versión de nginx. | **Corregido.** Añadidas cabeceras, oculta la versión y subido el límite de subida a 12 MB. |

### Revisado sin hallazgos críticos

- Los access tokens JWT duran 30 minutos; los refresh rotan y se blacklistean.
- Las consultas de eventos, gastos, compra y miembros se filtran por el espacio del usuario autenticado.
- El registro exige invitación; el código inicial es de un solo uso y rota.
- Los validadores de contraseña exigen longitud mínima, contraseña común y no numérica.
- Los avatares se limitan, verifican con Pillow, recortan y re-codifican a WebP.
- Producción usa `DJANGO_DEBUG=false`, `DJANGO_SECURE_COOKIES=true`, una clave de 96 caracteres y red privada para PostgreSQL/Redis.
- Solo el proxy publica un puerto, y solo en `127.0.0.1`; PostgreSQL y Redis son internos.
- `.env`, bases de datos, media y backups están excluidos de Git.
- Los backups viven en un directorio solo accesible por root y se crean antes de desplegar.

### Recomendaciones pendientes

No bloquean el despliegue privado actual:

1. **Almacenamiento de tokens.** Los tokens viven en `localStorage`; un XSS futuro podría robarlos. La CSP de 1.1.0 reduce el riesgo. El siguiente paso sería usar cookies httpOnly o tickets WebSocket de corta duración.
2. **Token WebSocket en la URL.** Aparece en logs de nginx/uvicorn. Conviene no registrar query strings o autenticar el WebSocket con cabecera/subprotocolo.
3. **Límite de intentos de login.** Tailscale Serve hace que todos los clientes parezcan `127.0.0.1`; un límite por IP afectaría a todos. Mejor un throttle por usuario o fail2ban.
4. **Acceso a media.** Los archivos se sirven desde `/uploads/` sin autenticación, aunque los nombres nuevos son aleatorios y los tickets se re-codifican. Para más privacidad, servirlos con permisos o URLs firmadas.
5. **Avisos de dependencias de desarrollo.** `npm audit` mantiene avisos moderados/altos en herramientas de build (`workbox-build`, `tar`, `glob`, `minimatch`). No forman parte de la imagen de runtime; las dependencias de producción tienen 0 vulnerabilidades.
6. **CSP `unsafe-inline` para estilos.** Necesario por los estilos de componentes Angular. Los scripts siguen restringidos a `'self'`.

---

## Reporting a vulnerability

Please do not open a public issue for an unpatched vulnerability. Contact the repository owner privately and include a minimal reproduction and the affected version.
