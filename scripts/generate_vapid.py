#!/usr/bin/env python
"""Genera un par de claves VAPID para Web Push.

Uso:
    python scripts/generate_vapid.py
    python scripts/generate_vapid.py --write-env .env
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from vapid import generate  # noqa: E402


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
        print(f"\nClaves escritas / keys written: {path}")


if __name__ == "__main__":
    main()
