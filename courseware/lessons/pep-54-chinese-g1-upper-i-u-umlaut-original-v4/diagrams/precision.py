"""Render the lesson's letter, tone, and writing-grid teaching assets."""
from pathlib import Path
from PIL import Image, ImageDraw
import math

ASSETS = Path(__file__).resolve().parents[1] / "assets"
INK = "#183d35"
MID = "#a94630"
EDGE = "#6d8b79"
PAPER = "#fff4d9"
CONTOURS = {
    "flat": [(80, 180), (305, 180)],
    "rise": [(80, 252), (305, 111)],
    "dip": [(80, 137), (179, 258), (305, 105)],
    "fall": [(80, 102), (305, 251)],
}

def picture():
    image = Image.new("RGB", (384, 384), PAPER)
    return image, ImageDraw.Draw(image)

def arrow(draw, points, color, width=18, head=35):
    draw.line(points, fill=color, width=width, joint="curve")
    start, tip = points[-2:]
    angle = math.atan2(tip[1] - start[1], tip[0] - start[0])
    draw.polygon([tip, *((
        tip[0] - head * math.cos(angle + sign * 0.48),
        tip[1] - head * math.sin(angle + sign * 0.48),
    ) for sign in [-1, 1])], fill=color)

def letter(draw, base, tone=None, *, point_y=111, canvas_grid=False, both=False):
    stroke = 18 if not canvas_grid else 15
    if base == "i":
        draw.line([(192, 148), (192, 274)], fill=INK, width=stroke)
    else:
        draw.line([(133, 148), (133, 215)], fill=INK, width=stroke)
        draw.arc((125, 145, 256, 274), 0, 180, fill=INK, width=stroke)
        draw.line([(247, 148), (247, 274)], fill=INK, width=stroke)
    if (base == "i" and tone is None) or both:
        draw.ellipse((184, point_y - 7, 200, point_y + 9), fill=INK)
    if base == "umlaut":
        for x in (163, 222):
            draw.ellipse((x - 8, point_y - 7, x + 8, point_y + 9), fill=INK)
    marks = {
        1: [(160, 70), (224, 70)],
        2: [(173, 83), (213, 55)],
        3: [(165, 56), (192, 79), (219, 56)],
        4: [(173, 55), (213, 83)],
    }
    if tone:
        draw.line(marks[tone], fill=MID, width=10, joint="curve")

def rule_grid(draw):
    for y in (66, 144, 277, 338):
        draw.line([(37, y), (347, y)], fill=EDGE, width=3)

def glyph_asset(name, base, tone=None, *, point_y=111, grid=False, both=False):
    image, draw = picture()
    if grid:
        rule_grid(draw)
    letter(draw, base, tone, point_y=point_y, canvas_grid=grid, both=both)
    image.save(ASSETS / (name + ".png"))

def contour_asset(name, contour, ribbon=False):
    image, draw = picture()
    if ribbon:
        draw.rounded_rectangle((34, 53, 350, 330), radius=32, fill="#f1cf90")
        draw.line(CONTOURS[contour], fill="#e9ab83", width=33, joint="curve")
    arrow(draw, CONTOURS[contour], MID if ribbon else INK)
    image.save(ASSETS / (name + ".png"))

def tone_overview():
    """Pair each written i with its matching spoken pitch contour."""
    chart = Image.new("RGB", (1024, 244), PAPER)
    board = ImageDraw.Draw(chart)
    for index, points in enumerate(CONTOURS.values()):
        left = 256 * index
        board.rounded_rectangle((left + 6, 6, left + 249, 237), radius=22, outline=EDGE, width=3)
        glyph, draw = picture()
        letter(draw, "i", index + 1)
        chart.paste(glyph.crop((110, 44, 274, 286)).resize((80, 118), Image.Resampling.LANCZOS),
                    (left + 88, 14))
        arrow(board, [(left + x * .62 + 8, y * .31 + 123) for x, y in points], INK,
              width=13, head=25)
    chart.save(ASSETS / "tone-overview.png")

def writing_strip():
    strip = Image.new("RGB", (1152, 384), PAPER)
    for index, base in enumerate(("i", "u", "umlaut")):
        image, draw = picture()
        rule_grid(draw)
        letter(draw, base, canvas_grid=True)
        if base == "i":
            direction = [[(174, 155), (174, 247)], [(169, 93), (181, 104)]]
        else:
            direction = [[(116, 154), (116, 214), (135, 249), (174, 259)],
                         [(265, 154), (265, 247)]]
            if base == "umlaut":
                direction += [[(140, 91), (154, 103)], [(198, 91), (213, 104)]]
        for steps in direction:
            arrow(draw, steps, MID, width=5, head=13)
        strip.paste(image, (384 * index, 0))
    strip.save(ASSETS / "writing-grid.png")

def mark_comparison():
    chart = Image.new("RGB", (880, 528), PAPER)
    for row, base in enumerate(("i", "u", "umlaut")):
        for col, tone in enumerate((None, 1, 2, 3, 4)):
            card, draw = picture()
            letter(draw, base, tone)
            chart.paste(card.resize((176, 176), Image.Resampling.LANCZOS), (176 * col, 176 * row))
    chart.save(ASSETS / "mark-compare.png")

def render():
    ASSETS.mkdir(exist_ok=True)
    for name in CONTOURS:
        contour_asset("contour-" + name, name)
    tone_overview()
    for mood in ["dip", "rise", "fall"]:
        contour_asset("quiz-ribbon-" + mood, mood, ribbon=True)
    for base in ("i", "u", "umlaut"):
        glyph_asset("g-" + base, base)
        glyph_asset("quiz-letter-" + base, base)
    for base, tones in (("u", [2, 3, 4]), ("umlaut", [2, 3, 4]), ("i", [2])):
        for tone in tones:
            glyph_asset(f"g-{base}{tone}", base, tone)
    for name, tone, both in (("dot-only", None, False), ("dot-and-bar", 1, True), ("bar-only", 1, False)):
        glyph_asset("quiz-i-" + name, "i", tone, both=both)
    for name, y in (("top", 103), ("middle", 182), ("bottom", 311)):
        glyph_asset("quiz-grid-two-" + name, "umlaut", point_y=y, grid=True)
    mark_comparison()
    writing_strip()

if __name__ == "__main__":
    render()
