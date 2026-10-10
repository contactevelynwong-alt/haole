"""
Shareable Story Card: a 1080x1920 PNG (phone story size) made with Pillow.

    make_story_card(title, culture) -> PNG bytes

Fonts live in assets/fonts/. If a font is missing or fails to load we use
Pillow's built-in font, so the app never crashes.
"""

import io
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from core import graph
from core.branding import APP_NAME, CREAM, GOLD, NIGHT, TAGLINE

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
W, H = 1080, 1920


def _rgb(hex_color):
    h = hex_color.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _font(filename, size, weight=None):
    """Load a .ttf at a size (and weight, for variable fonts). Falls back safely."""
    try:
        font = ImageFont.truetype(str(FONT_DIR / filename), size)
        if weight:
            try:
                axes = font.get_variation_axes()
                values = [weight if a.get("name") in (b"Weight", "Weight") else a["default"]
                          for a in axes]
                font.set_variation_by_axes(values)
            except Exception:
                pass  # not a variable font; use as-is
        return font
    except Exception:
        return ImageFont.load_default(size=size)


def _has_non_latin(text):
    return any(ord(ch) > 0x2FFF for ch in text)


def _wrap(draw, text, font, max_width):
    """Split text into lines that fit within max_width pixels."""
    words, lines, line = text.split(), [], ""
    for word in words:
        test = f"{line} {word}".strip()
        if draw.textlength(test, font=font) <= max_width:
            line = test
        else:
            if line:
                lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def _draw_sparkle(draw, x, y, r, color):
    k = r * 0.3
    draw.polygon([(x, y - r), (x + k, y - k), (x + r, y), (x + k, y + k),
                  (x, y + r), (x - k, y + k), (x - r, y), (x - k, y - k)], fill=color)


def _constellation_points(culture):
    """This culture's stars from the sky, scaled into the card's top area."""
    nodes, edges = graph.filter_graph(*graph.build_graph(), culture)
    if len(nodes) < 2:
        return {}, []
    xs = [n["x"] for n in nodes.values()]
    ys = [n["y"] for n in nodes.values()]
    box = (140, 260, W - 140, 980)  # left, top, right, bottom
    scale = min((box[2] - box[0]) / (max(xs) - min(xs) or 1),
                (box[3] - box[1]) / (max(ys) - min(ys) or 1))
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    points = {nid: (cx + (n["x"] - mx) * scale, cy - (n["y"] - my) * scale, n["type"])
              for nid, n in nodes.items()}
    return points, edges


def make_story_card(title, culture):
    gold, cream, night = _rgb(GOLD), _rgb(CREAM), _rgb(NIGHT)
    img = Image.new("RGB", (W, H), night)
    draw = ImageDraw.Draw(img, "RGBA")

    # Faint scattered background stars
    rng = random.Random(title + culture)
    for _ in range(320):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        r = rng.choice([1, 1.5, 2, 2.5])
        draw.ellipse([x - r, y - r, x + r, y + r], fill=cream + (rng.randint(25, 70),))

    # The culture's constellation in Star Gold
    points, edges = _constellation_points(culture)
    for e in edges:
        a, b = points[e["source"]], points[e["target"]]
        draw.line([a[:2], b[:2]], fill=gold + (140,), width=3)
    sizes = {"culture": 34, "skill": 16, "skill_at_risk": 16, "archive": 10, "learner": 9}
    for x, y, kind in points.values():
        color = gold + ((110,) if kind == "skill_at_risk" else (255,))
        _draw_sparkle(draw, x, y, sizes.get(kind, 10), color)

    # (Noto Sans SC is used if the title has Chinese/Japanese characters)
    # Title, large and handwritten. Shrink it until it fits on one line (or two).
    for size in (130, 116, 104, 92, 82):
        title_font = (_font("NotoSansSC.ttf", int(size * 0.72), weight=600)
                      if _has_non_latin(title) else _font("Caveat.ttf", size, weight=700))
        lines = _wrap(draw, title, title_font, W - 160)
        if len(lines) == 1 or (size <= 104 and len(lines) <= 2):
            break
    y = 1110
    for line in lines[:3]:
        draw.text((W / 2, y), line, font=title_font, fill=gold, anchor="ma")
        y += int(size * 1.1)

    # Culture name and the line underneath, in DM Sans Cream
    body = _font("DMSans.ttf", 50, weight=500)
    draw.text((W / 2, y + 40), culture, font=body, fill=cream, anchor="ma")
    draw.text((W / 2, y + 115), "Learned before it was lost.", font=_font("DMSans.ttf", 42),
              fill=cream + (210,), anchor="ma")

    # Logo + tagline at the bottom, in gold
    # The constellation mark: five stars joined into a star shape, one in the middle
    mark_x, mark_y = W / 2 - 150, H - 250
    tips = [(mark_x + 40 * math.cos(math.radians(-90 + i * 72)),
             mark_y + 40 * math.sin(math.radians(-90 + i * 72))) for i in range(5)]
    draw.line([tips[i] for i in (0, 2, 4, 1, 3, 0)], fill=gold + (190,), width=2)
    for x, y in tips:
        _draw_sparkle(draw, x, y, 9, gold)
    _draw_sparkle(draw, mark_x, mark_y, 6, gold)
    draw.text((W / 2 - 95, mark_y - 62), APP_NAME, font=_font("DMSerifDisplay.ttf", 104),
              fill=gold, anchor="la")
    draw.text((W / 2, H - 120), TAGLINE.upper(), font=_font("DMMono.ttf", 30),
              fill=gold, anchor="ma")

    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    return buffer.getvalue()
