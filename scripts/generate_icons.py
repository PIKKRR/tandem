"""Genera los iconos de la PWA de Telar sin dependencias externas."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)
SCALE = 4
SIZE = 1024

GREEN = (36, 60, 54, 255)
CREAM = (245, 241, 233, 255)
TERRACOTTA = (217, 154, 112, 255)
SAGE = (169, 188, 165, 255)


def _cubic(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    steps: int = 48,
) -> list[tuple[float, float]]:
    points = []
    for index in range(steps + 1):
        t = index / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        points.append((x, y))
    return points


def _scaled(points: list[tuple[float, float]], size: int, scale: float, offset: float):
    return [
        (offset + x * size * scale / 100, offset + y * size * scale / 100)
        for x, y in points
    ]


def _draw_path(
    draw: ImageDraw.ImageDraw,
    points: list[tuple[float, float]],
    color: tuple[int, int, int, int],
    width: float,
):
    if not points:
        return
    stroke = max(1, round(width))
    for start, end in zip(points, points[1:]):
        draw.line([start, end], fill=color, width=stroke)
    # Círculos en cada punto para unir segmentos y redondear los extremos.
    radius = width / 2
    for point in points:
        draw.ellipse(
            (point[0] - radius, point[1] - radius, point[0] + radius, point[1] + radius),
            fill=color,
        )


def _mark(
    size: int,
    background: tuple[int, int, int, int] | None = None,
    radius: int = 24,
    scale: float = 1.0,
    colors: tuple[
        tuple[int, int, int, int],
        tuple[int, int, int, int],
        tuple[int, int, int, int],
    ] = (CREAM, TERRACOTTA, SAGE),
    offset: int = 0,
):
    s = size * SCALE
    image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if background is not None:
        draw.rounded_rectangle(
            (0, 0, s - 1, s - 1),
            radius=radius * SCALE,
            fill=background,
        )

    cream, terracotta, sage = colors
    width = 8 * s * scale / 100
    thin = 6 * s * scale / 100
    left = _cubic((23, 35), (23, 19), (39, 18), (50, 30))
    left += [(77, 57)]
    left += _cubic((77, 57), (89, 69), (84, 84), (69, 84))
    left += _cubic((69, 84), (61, 84), (57, 79), (51, 73))
    left += [(28, 50)]

    right = _cubic((77, 35), (77, 19), (61, 18), (50, 30))
    right += [(23, 57)]
    right += _cubic((23, 57), (11, 69), (16, 84), (31, 84))
    right += _cubic((31, 84), (39, 84), (43, 79), (49, 73))
    right += [(72, 50)]

    base = offset * SCALE
    _draw_path(draw, _scaled(left, s, scale, base), cream, width)
    _draw_path(draw, _scaled(right, s, scale, base), terracotta, width)
    _draw_path(draw, _scaled([(50, 32), (50, 72)], s, scale, base), sage, thin)
    dot = 2.6 * s * scale / 100
    cx = base + 50 * s * scale / 100
    cy = base + 52 * s * scale / 100
    draw.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=cream)
    return image.resize((size, size), Image.LANCZOS)


def badge(size: int):
    s = size * SCALE
    image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    white = (255, 255, 255, 255)
    width = 9 * s / 100
    left = _cubic((23, 35), (23, 19), (39, 18), (50, 30))
    left += [(77, 57)]
    left += _cubic((77, 57), (89, 69), (84, 84), (69, 84))
    left += _cubic((69, 84), (61, 84), (57, 79), (51, 73))
    left += [(28, 50)]
    right = _cubic((77, 35), (77, 19), (61, 18), (50, 30))
    right += [(23, 57)]
    right += _cubic((23, 57), (11, 69), (16, 84), (31, 84))
    right += _cubic((31, 84), (39, 84), (43, 79), (49, 73))
    right += [(72, 50)]
    _draw_path(draw, _scaled(left, s, 1, 0), white, width)
    _draw_path(draw, _scaled(right, s, 1, 0), white, width)
    _draw_path(draw, _scaled([(50, 32), (50, 72)], s, 1, 0), white, 7 * s / 100)
    return image.resize((size, size), Image.LANCZOS)


def main():
    normal = _mark(SIZE, GREEN, 24)
    normal.save(OUT / "icon-1024.png")
    normal.resize((512, 512), Image.LANCZOS).save(OUT / "icon-512.png")
    normal.resize((192, 192), Image.LANCZOS).save(OUT / "icon-192.png")
    normal.resize((180, 180), Image.LANCZOS).save(OUT / "apple-touch-icon.png")
    normal.resize((32, 32), Image.LANCZOS).save(OUT / "favicon-32.png")
    normal.resize((16, 16), Image.LANCZOS).save(OUT / "favicon-16.png")

    maskable = Image.new("RGBA", (SIZE, SIZE), GREEN)
    symbol = _mark(int(SIZE * 0.62), None, 0, scale=1)
    maskable.alpha_composite(symbol, ((SIZE - symbol.width) // 2,) * 2)
    maskable.resize((512, 512), Image.LANCZOS).save(OUT / "maskable-512.png")

    badge(96).save(OUT / "badge-96.png")
    print(f"Iconos generados en {OUT}")


if __name__ == "__main__":
    main()
