"""Genera un .env listo para Tandem.

Uso local (HTTP, sin Tailscale):
    python scripts/bootstrap_env.py --local

Uso con Tailscale Serve (HTTPS):
    python scripts/bootstrap_env.py --hostname mi-pc.tailxxxx.ts.net --port 8444
"""

from __future__ import annotations

import argparse
import re
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from vapid import generate as generate_vapid  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def replace_line(text: str, key: str, value: str) -> str:
    pattern = rf"^{re.escape(key)}=.*$"
    replacement = f"{key}={value}"
    if re.search(pattern, text, flags=re.MULTILINE):
        return re.sub(pattern, replacement, text, flags=re.MULTILINE)
    return text.rstrip() + "\n" + replacement + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--hostname",
        default="localhost",
        help="Nombre o IP por el que se abrirá Tandem (por defecto localhost)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=8088,
        help="Puerto público. Con Tailscale Serve suele ser 8444; en local, 8088",
    )
    parser.add_argument(
        "--local",
        action="store_true",
        help="Configuración para abrir en http://localhost:8088 sin HTTPS",
    )
    parser.add_argument("--output", type=Path, default=ROOT / ".env")
    parser.add_argument("--force", action="store_true", help="Sobrescribe un .env existente")
    args = parser.parse_args()

    if args.output.exists() and not args.force:
        raise SystemExit(f"{args.output} ya existe. Usa --force para sobrescribirlo.")

    template = (ROOT / ".env.example").read_text(encoding="utf-8")
    postgres_password = secrets.token_urlsafe(24)
    secret_key = secrets.token_hex(48)
    public_key, private_pem = generate_vapid()

    if args.local:
        hostname = args.hostname
        port = args.port
        origin = f"http://{hostname}:{port}"
        allowed_hosts = f"localhost,127.0.0.1,backend,frontend,proxy,{hostname}"
        csrf_origins = origin
        secure_cookies = "false"
        proxy_port = str(port)
        bind = "127.0.0.1" if hostname in {"localhost", "127.0.0.1"} else "0.0.0.0"
    else:
        hostname = args.hostname
        port = args.port
        origin = f"https://{hostname}:{port}"
        allowed_hosts = f"localhost,127.0.0.1,backend,frontend,proxy,{hostname},.ts.net"
        csrf_origins = f"{origin},https://{hostname},https://*.ts.net,https://*.ts.net:{port}"
        secure_cookies = "true"
        proxy_port = "8088"
        bind = "127.0.0.1"

    text = template
    text = replace_line(text, "DJANGO_SECRET_KEY", secret_key)
    text = replace_line(text, "DJANGO_ALLOWED_HOSTS", allowed_hosts)
    text = replace_line(text, "DJANGO_CSRF_TRUSTED_ORIGINS", csrf_origins)
    text = replace_line(text, "DJANGO_SECURE_COOKIES", secure_cookies)
    text = replace_line(text, "APP_BASE_URL", origin)
    text = replace_line(text, "POSTGRES_PASSWORD", postgres_password)
    text = replace_line(
        text,
        "DATABASE_URL",
        f"postgresql://tandem:{postgres_password}@db:5432/tandem",
    )
    text = replace_line(text, "VAPID_PUBLIC_KEY", public_key)
    text = replace_line(
        text,
        "VAPID_PRIVATE_KEY",
        '"' + private_pem.replace("\n", "\\n") + '"',
    )
    text = replace_line(text, "VAPID_SUBJECT", "mailto:admin@example.com")
    text = replace_line(text, "TANDEM_BIND", bind)
    text = replace_line(text, "TANDEM_PORT", proxy_port)
    text = replace_line(text, "ALLOW_NEW_COUPLES", "false")

    with args.output.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    print(f"Escrito / written: {args.output}")
    print(f"URL: {origin}")


if __name__ == "__main__":
    main()
