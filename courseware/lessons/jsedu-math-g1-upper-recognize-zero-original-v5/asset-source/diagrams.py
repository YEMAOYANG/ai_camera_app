"""Render the authored counting, tick and numeral diagrams at exact coordinates."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parent.parent / "assets"
W, H = 600, 320
INK = "#183449"
BLUE = "#137f91"
RED = "#bd3930"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def card(name, paint):
    image = Image.new("RGB", (W, H), "#fff8de")
    canvas = ImageDraw.Draw(image)
    canvas.rounded_rectangle((8, 8, W - 9, H - 9), radius=30, outline=INK, width=4)
    paint(canvas)
    image.save(ASSETS / (name + ".png"))


def numeral(c, n, at, size=84, color=INK):
    c.text(at, str(n), font=ImageFont.truetype(FONT, size), fill=color, anchor="mm")


def tray(c, count, number=True, accents=False):
    c.rounded_rectangle((75, 52, 525, 214), radius=24, fill="#e1f4ee", outline=BLUE, width=7)
    for i in range(count):
        x = 130 + 82 * i
        c.ellipse((x - 22, 104, x + 22, 148), fill="#296c83", outline=INK, width=3)
    if accents:
        c.rectangle((26, 82, 53, 147), fill="#d48737")
    if number:
        numeral(c, count, (300, 265), size=72)


def scale(c, origin=0, numbers=True, missing=None, accent_origin=True):
    c.rounded_rectangle((28, 78, 571, 249), radius=16, fill="#f1e1a9", outline=INK, width=4)
    c.line((63, 115, 538, 115), fill=INK, width=8)
    for value in range(6):
        x = 65 + 94 * value
        c.line((x, 115, x, 167), fill=RED if value == 0 and accent_origin else INK, width=7)
        if numbers and value != missing:
            numeral(c, origin + value, (x, 211), size=50, color=RED if value == 0 and accent_origin else INK)
        elif value == missing:
            c.rectangle((x - 24, 184, x + 24, 235), outline=RED, width=5)


def write(c, progress, start_dot=RED):
    c.rectangle((182, 24, 417, 294), fill="#fffaf0", outline="#b54b44", width=4)
    c.line((300, 25, 300, 293), fill="#e2b4a8", width=3)
    c.line((183, 159, 416, 159), fill="#e2b4a8", width=3)
    curve = [(302, 36), (281, 46), (260, 73), (242, 107), (229, 148),
             (221, 194), (226, 236), (242, 265), (263, 279), (286, 272),
             (309, 251), (331, 215), (350, 170), (363, 125), (363, 86),
             (354, 57), (332, 39), (302, 36)]
    if progress:
        c.line(curve[:progress + 1], fill=INK, width=14, joint="curve")
    c.ellipse((292, 26, 312, 46), fill=start_dot)


def filled(c, count):
    for slot in range(5):
        x = 54 + slot * 100
        c.rounded_rectangle((x, 88, x + 80, 207), radius=18,
                            fill=BLUE if slot < count else "#fffdf1", outline=INK, width=5)
    numeral(c, 5 - count, (300, 259), size=65)


def display(c, value, mode, shade="#294952"):
    c.rounded_rectangle((119, 79, 482, 234), radius=25, fill=shade)
    c.rounded_rectangle((148, 106, 453, 203), radius=14, fill="#c4f1de")
    numeral(c, value, (267, 157), size=71)
    if mode == "mass":
        c.text((340, 159), "g", font=ImageFont.truetype(FONT, 44), fill=INK, anchor="mm")
        c.line((105, 70, 493, 70), fill=INK, width=11)


def quiz_tray(c, count):
    c.rounded_rectangle((99, 70, 501, 248), radius=62,
                        fill="#fff0be", outline="#297889", width=10)
    for i in range(count):
        x = 244 + i * 104
        c.ellipse((x - 24, 130, x + 24, 178), fill="#3863ac", outline=INK, width=4)


def render_ruler_wide():
    ruler = Image.new("RGB", (1200, 410), "#fff6d0")
    r = ImageDraw.Draw(ruler)
    for row, y in enumerate((37, 245)):
        r.rounded_rectangle((25, y - 16, 1175, y + 128), radius=18,
                            outline=INK, fill="#ffedab", width=5)
        r.line((101, y + 22, 1099, y + 22), fill=INK, width=8)
        for index in range(6):
            x = 103 + 198 * index
            color = RED if index == 0 else INK
            r.line((x, y + 22, x, y + 61), fill=color, width=10)
            if row == 1 and index == 2:
                r.rounded_rectangle((x - 31, y + 69, x + 31, y + 119),
                                    radius=6, outline=INK, width=6)
            elif row == 1 and index == 0:
                r.text((x, y + 99), "0", font=ImageFont.truetype(FONT, 68), fill=color,
                       anchor="mm", stroke_width=5, stroke_fill=color)
            else:
                numeral(r, index, (x, y + 99), size=63, color=color)
    ruler.save(ASSETS / "ruler-wide.png")


if __name__ == "__main__":
    for count in range(6):
        card(f"tray-{count}", lambda c, count=count: tray(c, count, accents=True))
        card(f"sample-{count}", lambda c, count=count: tray(c, count, number=False))
        card(f"digit-{count}", lambda c, count=count: numeral(c, count, (300, 162), size=220))
    for progress, suffix in [(0, "start"), (7, "turn"), (17, "close")]:
        card("write-" + suffix, lambda c, progress=progress: write(c, progress))
    card("ruler", scale)
    card("ruler-gap", lambda c: scale(c, missing=2))
    card("ruler-gap-new", lambda c: scale(c, missing=0))
    card("fill-four", lambda c: filled(c, 4))
    card("fill-five", lambda c: filled(c, 5))
    card("mass-zero", lambda c: display(c, 0, "mass"))
    card("dial-zero", lambda c: display(c, 0, "dial"))
    card("quiz-empty", lambda c: tray(c, 0, number=False, accents=True))
    for n, label in enumerate(("none", "one", "two")):
        card("quiz-" + label, lambda c, n=n: quiz_tray(c, n))
    for progress, name in ((8, "open"), (17, "closed"), (2, "short")):
        card("quiz-curve-" + name, lambda c, progress=progress: write(c, progress, "#e68031"))
    card("quiz-ruler", lambda c: scale(c, accent_origin=False))
    card("quiz-scale", lambda c: display(c, 0, "mass", "#355772"))
    def empty_pot(c):
        c.rounded_rectangle((155, 98, 472, 238), radius=46, fill="#e8f2fa", outline=BLUE, width=10)
        c.polygon(((92, 125), (122, 154), (92, 178), (60, 153)), fill="#d48737")
    card("quiz-no-target", empty_pot)
    card("quiz-number-display", lambda c: display(c, 0, "dial", "#6e553a"))

    render_ruler_wide()
