#!/usr/bin/env python
"""Genera un par de claves VAPID para Web Push.

Uso:
    python scripts/generate_vapid.py
    python scripts/generate_vapid.py --write-env .env
"""

from __future__ import annotations

import argparse
import base64
import re
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def generate() -> tuple[str, str]:
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    numbers = private_key.public_key().public_numbers()
    raw_public = (
        b"\x04"
        + numbers.x.to_bytes(32, "big")
        + numbers.y.to_bytes(32, "big")
    )
    public_b64 = (
        base64.urlsafe_b64encode(raw_public).decode().rstrip("=")
    )
    return public_b64, private_pem


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--write-env", type=Path, help="Actualiza estas claves en un .env")
    args = parser.parse_args()

    public_key, private_pem = generate()
    print(f"VAPID_PUBLIC_KEY={public_key}")
    print('VAPID_PRIVATE_KEY="' + private_pem.replace("\n", "\\n") + '"')

    if args.write_env:
        path = args.write_env
        content = path.read_text(encoding="utf-8") if path.exists() else ""
        content = re.sub(
            r"^VAPID_PUBLIC_KEY=.*$",
            f"VAPID_PUBLIC_KEY={public_key}",
            content,
            flags=re.MULTILINE,
        )
        content = re.sub(
            r"^VAPID_PRIVATE_KEY=.*$",
            'VAPID_PRIVATE_KEY="' + private_pem.replace("\n", "\\n") + '"',
            content,
            flags=re.MULTILINE,
        )
        with path.open("w", encoding="utf-8", newline="\n") as handle:
            handle.write(content)
        print(f"\nClaves escritas en {path}")


if __name__ == "__main__":
    main()
