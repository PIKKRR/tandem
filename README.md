<div align="center">

# Telar

<img src="docs/images/telar-banner.svg" alt="Telar" width="420">

**A private, shared life organizer for your home.**<br>
**Una agenda privada y compartida para tu casa.**

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![Latest release](https://img.shields.io/github/v/release/PIKKRR/telar?label=latest&style=flat-square)](https://github.com/PIKKRR/telar/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/PIKKRR/telar/total?label=downloads&style=flat-square)](https://github.com/PIKKRR/telar/releases)
[![Stars](https://img.shields.io/github/stars/PIKKRR/telar?label=stars&style=flat-square)](https://github.com/PIKKRR/telar/stargazers)
[![Forks](https://img.shields.io/github/forks/PIKKRR/telar?label=forks&style=flat-square)](https://github.com/PIKKRR/telar/forks)

**[Download Telar 1.1](https://github.com/PIKKRR/telar/releases/latest)** · [English](#english) · [Español](#español)

</div>

**English:** a private, shared life organizer for your home: appointments, medication, plans, reminders, shared money envelopes and shopping lists. Everyone has their own status inside each event, and an event is completed when everyone marks it.

**Español:** una agenda privada y compartida para tu casa: citas, medicación, planes, recordatorios, sobres de dinero y listas de la compra. Cada persona tiene su propio estado dentro de cada evento, y un evento se completa cuando todas las personas lo marcan.

- ♾️ Unlimited people in the same shared space.
- 🌍 Spanish and English, switchable from **Settings → Language**.
- 📱 Installable on iPhone, Android and desktop.
- 🔔 Native push notifications.
- 🔒 Self-hosted: your data stays on your device.
- 💾 Easy backups.

> ⭐ **If Telar is useful to you, give it a star on GitHub** → [PIKKRR/telar](https://github.com/PIKKRR/telar). It helps other people discover the project.
>
> ⭐ **Si Telar te resulta útil, dale una estrella en GitHub** → [PIKKRR/telar](https://github.com/PIKKRR/telar). Ayuda a que más gente lo descubra.

## Releases / Versiones

| Version | Date | Highlights |
|---|---|---|
| **[1.1.0](https://github.com/PIKKRR/telar/releases/tag/v1.1.0)** | 3 December 2026 | Security hardening: secret-key guard, receipt validation, push SSRF protection, dependency updates, CSP/HSTS and a full security audit. |
| **[1.0.0](https://github.com/PIKKRR/telar/releases/tag/v1.0.0)** | 2 December 2026 | First public release: unlimited shared spaces, Spanish/English, single-use invite, expenses, shopping, push, offline mode and backups. |

[All releases](https://github.com/PIKKRR/telar/releases)

---

## English

### What you need

- A mini PC, laptop, Raspberry Pi, NAS or any computer that stays on.
- About 15 minutes.
- No technical knowledge required. You will copy and paste a few commands.

> **Important:** Telar keeps all your data on the computer where you install it. Nothing is sent to a third party.

### What each module does

**Agenda** — your day-to-day list. It groups upcoming, snoozed and completed events, shows each person's status and lets you create appointments, medication doses or shared plans. An event is only completed when everyone participating marks it.

**Calendar** — the same agenda in month, week and day views. Tap any day to see its plans, check who is participating and add something new without losing context.

**Expenses** — a simple envelope savings system. Create expense accounts (for example Fun, Fuel or Holidays), add income and expenses, assign a colored tag and always see the balance. Every member shares the same envelopes and transactions.

**Shopping** — shared shopping lists for the home. Choose a supermarket, import a reusable template, check products as you put them in the cart, and close the purchase with the total and an optional receipt. If you want, the amount can be reflected automatically in an expense envelope.

### Step 1 · Install Docker

Docker is the program that runs Telar in the background.

**Windows or macOS**

1. Download **Docker Desktop** from <https://www.docker.com/products/docker-desktop/>.
2. Install it and open it.
3. Wait until Docker says it is running.

**Linux (Ubuntu, Debian, Raspberry Pi OS…)**

Install Docker Engine and the Compose plugin from <https://docs.docker.com/engine/install/>. On Raspberry Pi OS and Debian/Ubuntu, the short version is:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

Close the terminal, open it again, and check that it works:

```bash
docker --version
docker compose version
```

### Step 2 · Download Telar

Download the project from GitHub:

<https://github.com/PIKKRR/telar>

If you use Git:

```bash
git clone https://github.com/PIKKRR/telar.git
cd telar
```

If you do not use Git, click **Code → Download ZIP**, unzip it, and open a terminal inside that folder.

### Step 3 · Create the configuration

Telar needs a configuration file called `.env`. It contains the passwords and secret keys for your installation.

The easiest way is to let the included helper create it for you.

**Windows (PowerShell):**

```powershell
python scripts\bootstrap_env.py --local
```

**macOS or Linux:**

```bash
python3 scripts/bootstrap_env.py --local
```

If Python is not installed, you can create the file by hand:

1. Copy `.env.example` and rename the copy to `.env`.
2. Open `.env` with any text editor.
3. Replace these values with your own long random text:
   - `DJANGO_SECRET_KEY`
   - `POSTGRES_PASSWORD`
   - `DATABASE_URL` (use the same password inside it)

> Keep `.env` private. Never upload it to GitHub or send it to anyone.

### Step 4 · Start Telar

In the same folder, run:

```bash
docker compose up -d --build
```

The first start can take a few minutes. When it finishes, open:

**<http://localhost:8088>**

Open it from the same computer. To use Telar from your phone or another device, follow **Step 10** (Tailscale is the easiest and safest option).

### Step 5 · Create the first invitation code

For security, the first account cannot be created without an invitation code. Generate a **single-use** code with:

**macOS or Linux:**

```bash
./scripts/initial_invite.sh
```

**Windows (PowerShell):**

```powershell
.\scripts\initial_invite.ps1
```

The command prints something like:

```text
Código de invitación de un solo uso / Single-use invite code: AB12CD34
```

Copy that code. It can only be used once. After the first account is created, Telar automatically creates a new code that you can reuse to invite more people.

### Step 6 · Create your account

1. Open **<http://localhost:8088/register>**.
2. Enter the single-use code from the previous step.
3. Choose your name, username and password.
4. Click **Join**.

You are in. 🎉

### Step 7 · Invite everyone else

1. Open **Settings**.
2. Find **Our space**.
3. Copy the invitation code shown there.
4. Send it to the next person.
5. They open `/register`, enter the code, and create their account.

You can repeat this as many times as you want. There is no limit on the number of people in the same space.

### Step 8 · Choose the language

Open **Settings → Language** and choose **Español** or **English**. The choice is saved in each person's profile and also applies to push notifications.

### Step 9 · Install it on your phone (optional)

1. Open Telar in Safari (iPhone) or Chrome (Android).
2. Tap **Share → Add to Home Screen**.
3. Open Telar from the new icon.

Push notifications work best after installing the app. On iPhone they require iOS 16.4 or later and an **HTTPS** address. On a computer, `http://localhost` is also allowed.

### Step 10 · Access from outside your home with Tailscale (optional)

Tailscale is **not required** to use Telar on the computer where it is installed. It is the recommended option if you want:

- to open Telar from your phone, tablet or another network;
- a valid **HTTPS** address without opening ports on your router;
- push notifications and installation on iPhone.

**What Tailscale is:** a private encrypted network that connects only your own devices. It does not store your Telar data and does not expose Telar to the public internet.

1. Create a free account at <https://tailscale.com>.
2. Install Tailscale on the Telar computer and on your phone or tablet, and sign in with the same account on both.
3. On the Telar computer, run:

   ```bash
   tailscale serve --bg --https=8444 http://127.0.0.1:8088
   ```

4. Check that it is active:

   ```bash
   tailscale serve status
   ```

5. Open the HTTPS address Tailscale shows you, normally something like `https://your-computer.your-tailnet.ts.net:8444`. From then on, use that address on your phone instead of `localhost`.

With HTTPS, notifications and installation on iPhone work correctly. If Tailscale gives you a different address, update these values in `.env` by hand and run `docker compose up -d` again:

```text
APP_BASE_URL=https://your-computer.your-tailnet.ts.net:8444
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,backend,frontend,proxy,your-computer.your-tailnet.ts.net
DJANGO_CSRF_TRUSTED_ORIGINS=https://your-computer.your-tailnet.ts.net:8444
```

> Do not regenerate `.env` with `--force` once Telar has data: it would create a new database password and could break the connection.

#### Alternative: use it only on your home Wi-Fi

If you do not want Tailscale, you can open Telar from other devices connected to the same router. This is less private, so only do it on a trusted home network.

1. Find the local IP of the Telar computer, for example `192.168.1.50`.
2. Open `.env` and change:
   ```text
   TELAR_BIND=0.0.0.0
   DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,backend,frontend,proxy,192.168.1.50
   APP_BASE_URL=http://192.168.1.50:8088
   ```
3. Run `docker compose up -d`.
4. Open `http://192.168.1.50:8088` on your phone.

Push notifications and installation on iPhone need HTTPS, so Tailscale is still recommended.

### Day-to-day commands

| What you want | Command |
|---|---|
| Start Telar | `docker compose up -d` |
| Stop Telar | `docker compose down` |
| See if it is running | `docker compose ps` |
| Update to the latest version | `git pull` then `docker compose up -d --build` |
| Make a manual backup | `./scripts/backup.sh` |
| Create a new invitation code | `./scripts/initial_invite.sh` |

> `docker compose down` keeps your data. Do **not** add `-v` unless you really want to delete everything.

### Where is my data?

Telar stores its data in Docker volumes on the same computer:

- The database (users, events, expenses, shopping lists).
- Uploaded photos (avatars and receipts).
- Configuration in the `.env` file.

You can create a backup at any time with `./scripts/backup.sh` (macOS/Linux). On Linux, the included systemd timer can create one automatically every 6 hours; see `deploy/systemd/`.

### If something does not work

- **The page does not open:** wait 2–3 minutes on the first start, then run `docker compose ps`. All services should say `running` or `healthy`.
- **Port 8088 is busy:** open `.env`, change `TELAR_PORT=8088` to another number such as `8090`, and run `docker compose up -d` again.
- **The invite code is rejected:** it may have already been used. Run `./scripts/initial_invite.sh` again and use the new code.
- **No notifications on iPhone:** install Telar on the Home Screen and open it from there. The address must be HTTPS.
- **I forgot my password:** ask another member of the space, or an administrator, to create a new account for you. There is no public password reset.

### Good to know

- Telar is designed for a private home network. Do not expose it directly to the internet without HTTPS and a secure login.
- Everyone in the same space can see the shared events, expenses and shopping lists.
- The interface and the notifications respect each person's chosen language.

### ⭐ Support the project

If Telar saves you time or helps your home stay organized, please give the repository a star. It is free, takes one click, and helps more people find it:

**<https://github.com/PIKKRR/telar>**

---

## Español

### Qué necesitas

- Un mini PC, portátil, Raspberry Pi, NAS o cualquier ordenador que se quede encendido.
- Unos 15 minutos.
- No hace falta saber programar. Solo copiar y pegar unos comandos.

> **Importante:** Telar guarda todos los datos en el ordenador donde lo instalas. No se envía nada a terceros.

### Qué hace cada módulo

**Agenda** — tu día a día. Agrupa los eventos próximos, pospuestos y completados, muestra el estado de cada persona y permite crear citas, tomas de medicación o planes compartidos. Un evento solo se completa cuando todas las personas participantes lo marcan.

**Calendario** — la misma agenda en vista de mes, semana y día. Toca cualquier día para ver sus planes, consultar quién participa y añadir algo nuevo sin perder el contexto.

**Gastos** — un sistema de ahorro sencillo con sobres. Crea cuentas de gasto (por ejemplo Ocio, Gasolina o Vacaciones), apunta ingresos y gastos, asígnales una etiqueta de color y consulta siempre el saldo. Todas las personas comparten los mismos sobres y movimientos.

**Compra** — listas de la compra compartidas para la casa. Elige el supermercado, importa una plantilla reutilizable, marca los productos según los vas cogiendo y cierra la compra con el importe y el ticket opcional. Si quieres, el gasto se refleja automáticamente en un sobre.

### Paso 1 · Instalar Docker

Docker es el programa que ejecuta Telar en segundo plano.

**Windows o macOS**

1. Descarga **Docker Desktop** desde <https://www.docker.com/products/docker-desktop/>.
2. Instálalo y ábrelo.
3. Espera hasta que Docker indique que está funcionando.

**Linux (Ubuntu, Debian, Raspberry Pi OS…)**

Instala Docker Engine y el complemento Compose desde <https://docs.docker.com/engine/install/>. En Raspberry Pi OS y Debian/Ubuntu, la versión corta es:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

Cierra la terminal, vuelve a abrirla y comprueba que funciona:

```bash
docker --version
docker compose version
```

### Paso 2 · Descargar Telar

Descarga el proyecto desde GitHub:

<https://github.com/PIKKRR/telar>

Si usas Git:

```bash
git clone https://github.com/PIKKRR/telar.git
cd telar
```

Si no usas Git, pulsa **Code → Download ZIP**, descomprime el archivo y abre una terminal dentro de esa carpeta.

### Paso 3 · Crear la configuración

Telar necesita un archivo de configuración llamado `.env`. Dentro se guardan las contraseñas y las claves secretas de tu instalación.

Lo más fácil es dejar que el asistente incluido lo cree por ti.

**Windows (PowerShell):**

```powershell
python scripts\bootstrap_env.py --local
```

**macOS o Linux:**

```bash
python3 scripts/bootstrap_env.py --local
```

Si no tienes Python instalado, puedes crear el archivo a mano:

1. Copia `.env.example` y renombra la copia a `.env`.
2. Abre `.env` con cualquier editor de texto.
3. Cambia estos valores por un texto largo y aleatorio propio:
   - `DJANGO_SECRET_KEY`
   - `POSTGRES_PASSWORD`
   - `DATABASE_URL` (usa la misma contraseña dentro)

> Mantén `.env` en privado. No lo subas a GitHub ni se lo envíes a nadie.

### Paso 4 · Arrancar Telar

En la misma carpeta, ejecuta:

```bash
docker compose up -d --build
```

El primer arranque puede tardar unos minutos. Cuando termine, abre:

**<http://localhost:8088>**

Ábrelo desde el mismo ordenador. Para usar Telar desde el móvil u otro dispositivo, sigue el **Paso 10** (Tailscale es la opción más fácil y segura).

### Paso 5 · Crear el código de invitación inicial

Por seguridad, la primera cuenta no se puede crear sin un código de invitación. Genera un código de **un solo uso** con:

**macOS o Linux:**

```bash
./scripts/initial_invite.sh
```

**Windows (PowerShell):**

```powershell
.\scripts\initial_invite.ps1
```

El comando mostrará algo parecido a:

```text
Código de invitación de un solo uso / Single-use invite code: AB12CD34
```

Copia ese código. Solo se puede usar una vez. Cuando se cree la primera cuenta, Telar generará automáticamente un código nuevo que podrás reutilizar para invitar a más personas.

### Paso 6 · Crear tu cuenta

1. Abre **<http://localhost:8088/register>**.
2. Escribe el código de un solo uso del paso anterior.
3. Elige tu nombre, nombre de usuario y contraseña.
4. Pulsa **Unirme**.

Ya estás dentro. 🎉

### Paso 7 · Invitar al resto

1. Abre **Ajustes**.
2. Busca **Nuestro espacio**.
3. Copia el código de invitación que aparece.
4. Envíaselo a la siguiente persona.
5. Esa persona abre `/register`, introduce el código y crea su cuenta.

Puedes repetirlo tantas veces como quieras. No hay límite de personas en el mismo espacio.

### Paso 8 · Elegir el idioma

Abre **Ajustes → Idioma** y elige **Español** o **English**. La elección se guarda en el perfil de cada persona y también se aplica a las notificaciones push.

### Paso 9 · Instalarla en el móvil (opcional)

1. Abre Telar en Safari (iPhone) o Chrome (Android).
2. Pulsa **Compartir → Añadir a pantalla de inicio**.
3. Abre Telar desde el nuevo icono.

Las notificaciones push funcionan mejor después de instalar la app. En iPhone necesitan iOS 16.4 o superior y una dirección **HTTPS**. En un ordenador, `http://localhost` también está permitido.

### Paso 10 · Acceder desde fuera de casa con Tailscale (opcional)

Tailscale **no es obligatorio** para usar Telar en el ordenador donde está instalado. Es la opción recomendada si quieres:

- abrir Telar desde el móvil, la tablet u otra red;
- una dirección **HTTPS** válida sin abrir puertos en el router;
- notificaciones push e instalación en iPhone.

**Qué es Tailscale:** una red privada y cifrada que conecta solo tus propios dispositivos. No guarda los datos de Telar ni expone Telar a internet.

1. Crea una cuenta gratuita en <https://tailscale.com>.
2. Instala Tailscale en el ordenador donde está Telar y en tu móvil o tablet, e inicia sesión con la misma cuenta en ambos.
3. En el ordenador de Telar, ejecuta:

   ```bash
   tailscale serve --bg --https=8444 http://127.0.0.1:8088
   ```

4. Comprueba que está activo:

   ```bash
   tailscale serve status
   ```

5. Abre la dirección HTTPS que te muestre Tailscale, normalmente algo como `https://tu-ordenador.tu-tailnet.ts.net:8444`. A partir de ahí, usa esa dirección en el móvil en lugar de `localhost`.

Con HTTPS, las notificaciones y la instalación en iPhone funcionan correctamente. Si Tailscale te da otra dirección, cambia estos valores en `.env` a mano y vuelve a ejecutar `docker compose up -d`:

```text
APP_BASE_URL=https://tu-ordenador.tu-tailnet.ts.net:8444
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,backend,frontend,proxy,tu-ordenador.tu-tailnet.ts.net
DJANGO_CSRF_TRUSTED_ORIGINS=https://tu-ordenador.tu-tailnet.ts.net:8444
```

> No vuelvas a generar `.env` con `--force` cuando Telar ya tenga datos: crearía una contraseña nueva de la base de datos y podría romper la conexión.

#### Alternativa: usarlo solo en el Wi-Fi de casa

Si no quieres usar Tailscale, puedes abrir Telar desde otros dispositivos conectados al mismo router. Es menos privado, así que hazlo solo en una red doméstica de confianza.

1. Averigua la IP local del ordenador donde está Telar, por ejemplo `192.168.1.50`.
2. Abre `.env` y cambia:
   ```text
   TELAR_BIND=0.0.0.0
   DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,backend,frontend,proxy,192.168.1.50
   APP_BASE_URL=http://192.168.1.50:8088
   ```
3. Ejecuta `docker compose up -d`.
4. Abre `http://192.168.1.50:8088` en el móvil.

Las notificaciones push y la instalación en iPhone necesitan HTTPS, así que Tailscale sigue siendo lo recomendado.

### Comandos del día a día

| Lo que quieres hacer | Comando |
|---|---|
| Arrancar Telar | `docker compose up -d` |
| Parar Telar | `docker compose down` |
| Ver si está funcionando | `docker compose ps` |
| Actualizar a la última versión | `git pull` y después `docker compose up -d --build` |
| Hacer una copia de seguridad manual | `./scripts/backup.sh` |
| Crear un código de invitación nuevo | `./scripts/initial_invite.sh` |

> `docker compose down` conserva tus datos. **No** añadas `-v` salvo que quieras borrarlo todo de verdad.

### ¿Dónde están mis datos?

Telar guarda los datos en volúmenes de Docker dentro del mismo ordenador:

- La base de datos (usuarios, eventos, gastos y listas de la compra).
- Las fotos subidas (avatares y tickets).
- La configuración en el archivo `.env`.

Puedes crear una copia de seguridad cuando quieras con `./scripts/backup.sh` (macOS/Linux). En Linux, el temporizador systemd incluido puede crearlas automáticamente cada 6 horas; consulta `deploy/systemd/`.

### Si algo no funciona

- **La página no abre:** espera 2–3 minutos en el primer arranque y ejecuta `docker compose ps`. Todos los servicios deben aparecer como `running` o `healthy`.
- **El puerto 8088 está ocupado:** abre `.env`, cambia `TELAR_PORT=8088` por otro número como `8090` y vuelve a ejecutar `docker compose up -d`.
- **El código de invitación no funciona:** puede que ya se haya usado. Ejecuta `./scripts/initial_invite.sh` otra vez y usa el código nuevo.
- **No llegan notificaciones al iPhone:** instala Telar en la pantalla de inicio y ábrela desde ahí. La dirección debe ser HTTPS.
- **He olvidado mi contraseña:** pide a otra persona del espacio o a quien administre el servidor que te cree una cuenta nueva. No hay recuperación pública de contraseña.

### Conviene saber

- Telar está pensado para una red doméstica privada. No lo expongas directamente a internet sin HTTPS y un inicio de sesión seguro.
- Todas las personas del mismo espacio ven los eventos, gastos y listas compartidas.
- La interfaz y las notificaciones respetan el idioma elegido por cada persona.

### ⭐ Apoya el proyecto

Si Telar te ahorra tiempo o ayuda a organizar tu casa, dale una estrella al repositorio. Es gratis, es un clic y ayuda a que más gente lo encuentre:

**<https://github.com/PIKKRR/telar>**

---

## For developers

Technical documentation, architecture and local development instructions are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Changes are recorded in [`CHANGELOG.md`](CHANGELOG.md). Security findings and recommendations are in [`SECURITY.md`](SECURITY.md).

## License / Licencia

Telar is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License v3.0** as published by the Free Software Foundation, either version 3 of the License, or any later version.

Telar es software libre: puedes redistribuirlo y/o modificarlo bajo los términos de la **GNU General Public License v3.0** publicada por la Free Software Foundation, en su versión 3 o cualquier versión posterior.

See [`LICENSE`](LICENSE) · Copyright © 2026 PIKKRR.
