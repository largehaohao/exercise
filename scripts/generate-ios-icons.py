#!/usr/bin/env python3
"""Generate iOS app icon and launch mark PNGs. Requires: pip install Pillow"""

from __future__ import annotations

from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError as exc:
    raise SystemExit("Install Pillow: pip install Pillow") from exc

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "ios/DailyTrainingManager/Resources/Assets.xcassets"


def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), "#1B1F3B")
    draw = ImageDraw.Draw(img)
    for i, _ in enumerate([120, 80, 50]):
        r = int(size * (0.41 - i * 0.08))
        color = (56 + i * 20, 120 + i * 15, 255 - i * 20)
        c = size // 2
        draw.ellipse((c - r, c - r, c + r, c + r), fill=color)
    m = size // 3.2
    draw.rounded_rectangle((m, m, size - m, size - m), radius=size // 8, fill=(255, 255, 255))
    draw.rounded_rectangle(
        (size // 4, size // 2 - size // 16, 3 * size // 4, size // 2 + size // 16),
        radius=max(4, size // 32),
        fill=(27, 31, 59),
    )
    eye = size // 10
    cy = size // 3.2
    draw.ellipse((size // 2.4 - eye, cy - eye, size // 2.4 + eye, cy + eye), fill=(27, 31, 59))
    draw.ellipse((size // 1.7 - eye, cy - eye, size // 1.7 + eye, cy + eye), fill=(27, 31, 59))
    return img


def draw_launch_mark(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    m = size // 6
    d.rounded_rectangle((m, m, size - m, size - m), radius=size // 8, fill=(255, 255, 255, 255))
    d.rounded_rectangle(
        (size // 4, size // 2 - size // 16, 3 * size // 4, size // 2 + size // 16),
        radius=max(2, size // 32),
        fill=(27, 31, 59, 255),
    )
    return img


def main() -> None:
    icon_dir = ASSETS / "AppIcon.appiconset"
    icon_dir.mkdir(parents=True, exist_ok=True)
    draw_icon(1024).save(icon_dir / "AppIcon-1024.png")

    mark_dir = ASSETS / "LaunchMark.imageset"
    mark_dir.mkdir(parents=True, exist_ok=True)
    for scale, suffix in [(1, ""), (2, "@2x"), (3, "@3x")]:
        draw_launch_mark(120 * scale).save(mark_dir / f"LaunchMark{suffix}.png")

    print(f"Wrote icons under {ASSETS}")


if __name__ == "__main__":
    main()
