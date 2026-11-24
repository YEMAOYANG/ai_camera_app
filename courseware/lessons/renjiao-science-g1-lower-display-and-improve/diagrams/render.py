"""Render the precise load, viewpoints, and observation criteria for this lesson."""
from pathlib import Path

from PIL import Image, ImageDraw


ASSETS = Path(__file__).resolve().parent.parent / "assets"
CREAM = "#fff3dc"
INK = "#294940"
ORANGE = "#d77d45"
TAPE = "#e2b471"
GREEN = "#4d7865"
PENCIL = ("#b7754f", "#dba55b")


def canvas():
    image = Image.new("RGB", (640, 420), CREAM)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((10, 10, 630, 410), radius=32, outline="#dfca9e", width=5)
    return image, draw


def top(wide):
    image, draw = canvas()
    if wide:
        draw.rounded_rectangle((172, 64, 468, 352), radius=18, fill=TAPE, outline=INK, width=5)
    draw.ellipse((218, 103, 422, 307), fill=ORANGE, outline=INK, width=6)
    draw.ellipse((232, 117, 408, 293), fill="#efca95", outline=INK, width=4)
    draw.rounded_rectangle((270, 153, 306, 246), radius=4, fill=GREEN, outline=INK, width=4)
    for offset in (173, 191, 209, 227):
        draw.line((273, offset, 284, offset), fill=CREAM, width=3)
    for x, color in zip((333, 374), PENCIL):
        draw.ellipse((x - 12, 205, x + 12, 229), fill=color, outline=INK, width=4)
    return image


def side(wide):
    image, draw = canvas()
    draw.line((118, 332, 522, 332), fill=INK, width=6)
    if wide:
        draw.rounded_rectangle((173, 306, 467, 331), radius=4, fill=TAPE, outline=INK, width=5)
    model = Image.new("RGBA", (640, 420))
    cup = ImageDraw.Draw(model)
    cup.rounded_rectangle((266, 78, 302, 241), radius=4, fill=GREEN, outline=INK, width=5)
    for offset in range(92, 201, 19):
        cup.line((270, offset, 282, offset), fill=CREAM, width=3)
    for x, color in zip((333, 374), PENCIL):
        cup.polygon(((x, 144), (x - 10, 163), (x - 10, 235), (x + 10, 235), (x + 10, 163)),
                    fill=color, outline=INK, width=3)
    cup.rounded_rectangle((234, 190, 406, 307), radius=17, fill=ORANGE, outline=INK, width=5)
    cup.line((245, 198, 395, 198), fill="#f5ba79", width=7)
    if not wide:
        model = model.rotate(-19, resample=Image.Resampling.BICUBIC, center=(406, 307),
                             translate=(0, 24))
    image.paste(model, (0, 0), model)
    return image


def criterion(key):
    image, draw = canvas()
    if key in {"unstable", "stable-dock"}:
        return side(key == "stable-dock")
    if key in {"height", "height-dock"}:
        low = key == "height-dock"
        rim = 222 if low else 142
        draw.rounded_rectangle((219, rim, 421, 320), radius=16, fill=ORANGE, outline=INK, width=6)
        draw.rectangle((304, 184, 322, 294), fill=GREEN, outline=INK, width=3)
        draw.polygon(((313, 170), (304, 185), (322, 185)), fill=GREEN, outline=INK, width=3)
        draw.line((221, rim + 5, 419, rim + 5), fill=INK, width=7)
        if low:
            draw.line((335, 181, 335, 128), fill=GREEN, width=8)
            draw.polygon(((335, 113), (320, 134), (350, 134)), fill=GREEN)
    if key in {"capacity", "capacity-dock"}:
        wide = key == "capacity-dock"
        right = 470 if wide else 353
        draw.rounded_rectangle((164, 165, right, 330), radius=18, fill=ORANGE, outline=INK, width=6)
        for x in (205, 249, 293, 337, 381, 425):
            y = 205 if x + 20 < right else 347
            draw.rounded_rectangle((x, y, x + 17, y + 35), radius=5, fill=GREEN, outline=INK, width=3)
    if key in {"organization", "organization-dock"}:
        draw.rounded_rectangle((168, 93, 472, 334), radius=18, fill=TAPE, outline=INK, width=6)
        separate = key == "organization-dock"
        if separate:
            draw.line((335, 98, 335, 329), fill=INK, width=8)
        for i in range(3):
            x = 214 if separate else 224 + 30 * i
            y = 154 + 47 * i if separate else 175 + 25 * i
            draw.rounded_rectangle((x, y, x + 88, y + 14), radius=6, fill=GREEN, outline=INK, width=3)
        for x, y in ((380, 190), (386, 230)) if separate else ((266, 183), (299, 218)):
            draw.ellipse((x, y, x + 25, y + 42), outline=INK, width=5)
    return image


def home_layout(adjusted):
    image, draw = canvas()
    draw.rounded_rectangle((112, 76, 528, 346), radius=20, fill=TAPE, outline=INK, width=7)
    division = 407 if adjusted else 326
    draw.line((division, 81, division, 341), fill=INK, width=8)
    if adjusted:
        draw.rectangle((138, 118, 379, 301), fill="#d8e8d8", outline=INK, width=5)
        draw.rounded_rectangle((155, 138, 211, 177), radius=4, outline=GREEN, width=4)
    else:
        draw.polygon(((138, 118), (301, 118), (301, 301), (138, 301)),
                     fill="#d8e8d8", outline=INK, width=5)
        draw.rounded_rectangle((155, 138, 211, 177), radius=4, outline=GREEN, width=4)
        draw.polygon(((220, 118), (301, 199), (220, 199)), fill="#b0cbb2", outline=INK, width=4)
    center = (division + 528) // 2
    draw.ellipse((center - 36, 168, center + 36, 240), fill=ORANGE, outline=INK, width=5)
    draw.ellipse((center - 10, 194, center + 10, 214), fill=TAPE, outline=INK, width=4)
    draw.line((center + 8, 204, center + 20, 251, center + 39, 264), fill=INK, width=4)
    return image


def main():
    for name, wide in (("before", False), ("after", True), ("repeat", True)):
        top(wide).save(ASSETS / (name + "-top.png"), optimize=True)
        side(wide).save(ASSETS / (name + "-side.png"), optimize=True)
    for name in ("unstable", "stable-dock", "height", "height-dock",
                 "capacity", "capacity-dock", "organization", "organization-dock"):
        criterion(name).save(ASSETS / (name + ".png"), optimize=True)
    home_layout(False).save(ASSETS / "home-layout-first.png", optimize=True)
    home_layout(True).save(ASSETS / "home-layout-revised.png", optimize=True)


if __name__ == "__main__":
    main()
