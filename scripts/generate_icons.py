"""Genera los iconos de la PWA de Tandem sin dependencias externas."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)
SCALE = 4
SIZE = 1024


def rounded_background(size: int, radius: int, color: tuple[int, int, int, int]):
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=color)
    return image


def tandem_mark(size: int, background: tuple[int, int, int, int] | None, radius: int):
    s = size * SCALE
    if background is None:
        image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    else:
        image = rounded_background(s, radius * SCALE, background)

    overlay = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    cx, cy = s // 2, s // 2
    r = int(s * 0.215)
    offset = int(s * 0.115)
    draw.ellipse(
        (cx - offset - r, cy - r, cx - offset + r, cy + r),
        fill=(255, 55, 95, 235),
    )
    draw.ellipse(
        (cx + offset - r, cy - r, cx + offset + r, cy + r),
        fill=(10, 132, 255, 225),
    )
    # Un pequeño destello blanco en el punto de encuentro.
    dot = max(2, int(s * 0.018))
    draw.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=(255, 255, 255, 230))
    image.alpha_composite(overlay)
    return image.resize((size, size), Image.LANCZOS)


def badge(size: int):
    s = size * SCALE
    image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    cx, cy = s // 2, s // 2
    r = int(s * 0.25)
    offset = int(s * 0.13)
    width = max(2, int(s * 0.06))
    draw.ellipse(
        (cx - offset - r, cy - r, cx - offset + r, cy + r),
        outline=(255, 255, 255, 255),
        width=width,
    )
    draw.ellipse(
        (cx + offset - r, cy - r, cx + offset + r, cy + r),
        outline=(255, 255, 255, 255),
        width=width,
    )
    return image.resize((size, size), Image.LANCZOS)


def main():
    normal = tandem_mark(SIZE, (9, 9, 14, 255), 224)
    normal.save(OUT / "icon-1024.png")
    normal.resize((512, 512), Image.LANCZOS).save(OUT / "icon-512.png")
    normal.resize((192, 192), Image.LANCZOS).save(OUT / "icon-192.png")
    normal.resize((180, 180), Image.LANCZOS).save(OUT / "apple-touch-icon.png")
    normal.resize((32, 32), Image.LANCZOS).save(OUT / "favicon-32.png")
    normal.resize((16, 16), Image.LANCZOS).save(OUT / "favicon-16.png")

    maskable_source = tandem_mark(SIZE, (9, 9, 14, 255), 0)
    # Zona segura: el símbolo ocupa el 62 % central.
    maskable = Image.new("RGBA", (SIZE, SIZE), (9, 9, 14, 255))
    symbol = tandem_mark(int(SIZE * 0.62), None, 0)
    maskable.alpha_composite(symbol, ((SIZE - symbol.width) // 2,) * 2)
    maskable.resize((512, 512), Image.LANCZOS).save(OUT / "maskable-512.png")

    badge(96).save(OUT / "badge-96.png")
    print(f"Iconos generados en {OUT}")


if __name__ == "__main__":
    main()
