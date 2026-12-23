#!/usr/bin/env python3
"""Sample the design tokens out of Ahmed's mockup JPGs.

Rule zero: the palette and the geometry are measured from his images, never chosen.
Run this after any new image lands; it rewrites src/design/tokens.json.
"""
import colorsys, json, statistics
from PIL import Image

SOURCES = [
    "/downloads/37727-8149a32c-b135f69f.jpg",
    "/downloads/37726-868a0d03-8108c608.jpg",
]

def hex_of(colour):
    return "#%02x%02x%02x" % tuple(int(v) for v in colour)

def median_colour(image, box):
    pixels = list(image.crop(box).getdata())
    return tuple(int(statistics.median([p[i] for p in pixels])) for i in range(3))

def measure(path):
    image = Image.open(path).convert("RGB")
    width, height = image.size
    row_means = [statistics.mean(sum(image.getpixel((x, y))) for x in range(0, width, 8)) for y in range(0, height, 4)]
    col_means = [statistics.mean(sum(image.getpixel((x, y))) for y in range(0, height, 8)) for x in range(0, width, 4)]
    top = next((i * 4 for i, m in enumerate(row_means) if m > 55), 0)
    left = next((i * 4 for i, m in enumerate(col_means) if m > 55), 0)

    border = left
    previous = None
    for x in range(left, left + 400):
        total = sum(image.getpixel((x, top + 400)))
        if previous is not None and abs(total - previous) > 30:
            border = x
            break
        previous = total

    saturated = {}
    for y in range(0, height, 2):
        for x in range(0, width, 2):
            r, g, b = image.getpixel((x, y))
            hue, lightness, saturation = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            if saturation > 0.65 and 0.35 < lightness < 0.75:
                saturated.setdefault(int(hue * 360), []).append((r, g, b))
    ranked = sorted(saturated.items(), key=lambda item: -len(item[1]))[:4]
    accent = median_colour(image, (0, 0, 1, 1)) if not ranked else tuple(
        int(statistics.median([p[i] for p in ranked[0][1]])) for i in range(3))

    return {
        "source": path,
        "canvas": {"width": width, "height": height},
        "geometry": {"window_left": left, "window_top": top, "sidebar_width": border - left},
        "colors": {
            "page": hex_of(median_colour(image, (4, 4, 80, 40))),
            "sidebar": hex_of(median_colour(image, (left + 6, top + 420, border - 6, top + 520))),
            "main": hex_of(median_colour(image, (border + 40, top + 30, border + 200, top + 60))),
            "panel": hex_of(median_colour(image, (width - 120, top + 430, width - 30, top + 540))),
            "accent": hex_of(accent),
        },
    }

if __name__ == "__main__":
    tokens = {"measured_from": SOURCES, "images": [measure(path) for path in SOURCES]}
    with open("src/design/tokens.json", "w", encoding="utf8") as handle:
        json.dump(tokens, handle, indent=2)
    print(json.dumps(tokens, indent=2))
