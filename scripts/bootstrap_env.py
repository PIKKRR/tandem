"""Genera un .env de producción listo para Tandem.

Uso:
    python scripts/bootstrap_env.py --hostname raspberrypi.tailxxxx.ts.net --port 8444
"""

from __future__ import annotations

import argparse
import base64
import re
import secrets
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

ROOT = Path(__file__).resolve().parent.parent


def vapid_keys() -> tuple[str, str]:
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    numbers = private_key.public_key().public_numbers()
    raw = b"\x04" + numbers.x.to_bytes(32, "big") + numbers.y.to_bytes(32, "big")
    public_b64 = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    return public_b64, private_pem


def replace_line(text: str, key: str, value: str) -> str:
    pattern = rf"^{re.escape(key)}=.*$"
    replacement = f"{key}={value}"
    if re.search(pattern, text, flags=re.MULTILINE):
        return re.sub(pattern, replacement, text, flags=re.MULTILINE)
    return text.rstrip() + "\n" + replacement + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--hostname", required=True, help="Nombre MagicDNS del servidor")
    parser.add_argument("--port", type=int, default=8444, help="Puerto HTTPS de Tailscale Serve")
    parser.add_argument("--output", type=Path, default=ROOT / ".env")
    parser.add_argument("--force", action="store_true", help="Sobrescribe un .env existente")
    args = parser.parse_args()

    if args.output.exists() and not args.force:
        raise SystemExit(f"{args.output} ya existe. Usa --force para sobrescribirlo.")

    template = (ROOT / ".env.example").read_text(encoding="utf-8")
    postgres_password = secrets.token_urlsafe(24)
    secret_key = secrets.token_hex(48)
    public_key, private_pem = vapid_keys()
    origin = f"https://{args.hostname}:{args.port}"

    text = template
    text = replace_line(text, "DJANGO_SECRET_KEY", secret_key)
    text = replace_line(
        text,
        "DJANGO_ALLOWED_HOSTS",
        f"localhost,127.0.0.1,backend,frontend,proxy,{args.hostname},.ts.net",
    )
    text = replace_line(
        text,
        "DJANGO_CSRF_TRUSTED_ORIGINS",
        f"{origin},https://{args.hostname},https://*.ts.net,https://*.ts.net:{args.port}",
    )
    text = replace_line(text, "DJANGO_SECURE_COOKIES", "true")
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
    text = replace_line(text, "VAPID_SUBJECT", "mailto:tandem@example.com")
    text = replace_line(text, "TANDEM_PORT", "8088")

    with args.output.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    print(f"Escrito {args.output}")
    print(f"URL: {origin}")
    print(f"Host: {args.hostname}")


if __name__ == "__main__":
    main()
