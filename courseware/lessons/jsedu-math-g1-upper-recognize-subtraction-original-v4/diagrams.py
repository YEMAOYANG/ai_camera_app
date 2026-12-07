"""Draw the subtraction lesson's exact known quantities and number lines."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).with_name("assets")
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
PAPER = "#fbf8ed"
INK = "#254153"
TEAL = "#116c64"
ORANGE = "#ae4a28"


def canvas():
    image = Image.new("RGB", (840, 390), PAPER)
    return image, ImageDraw.Draw(image)


def tray(name, original, removed, shape):
    image, draw = canvas()
    draw.rounded_rectangle((32, 74, 803, 314), radius=25, outline=INK, width=12)
    for index in range(original):
        x = 95 + 140 * index
        hidden = index >= original - removed
        color = "#c9c4b4" if hidden else TEAL
        if shape == "square":
            draw.rounded_rectangle((x, 137, x + 90, 226), radius=12, fill=color)
        elif shape == "paper":
            draw.polygon([(x,136),(x+61,136),(x+90,166),(x+90,231),(x,231)], fill="#fff7dc", outline=color, width=7)
            draw.line((x+62,137,x+62,166,x+90,166), fill=color, width=6)
            draw.line((x+15,181,x+72,181), fill=color, width=5)
            draw.line((x+15,198,x+72,198), fill=color, width=5)
        elif shape == "pinwheel":
            draw.line((x + 45, 183, x + 45, 260), fill=INK, width=8)
            for dx, dy in ((39,0),(0,39),(-39,0),(0,-39)):
                draw.polygon([(x+45,180),(x+45+dx,180+dy),(x+45+dx-dy//2,180+dy+dx//2)], fill=color)
            draw.ellipse((x+37,172,x+53,188), fill=INK)
        else:
            draw.ellipse((x, 137, x + 90, 226), fill=color)
        if hidden:
            draw.line((x - 3, 230, x + 94, 132), fill=ORANGE, width=13)
    image.save(ASSETS / (name + ".png"))


def line(name, start, steps, direction):
    image, draw = canvas()
    x = [95 + 127 * i for i in range(6)]
    y = 215
    draw.line((48, y, 787, y), fill=INK, width=10)
    font = ImageFont.truetype(FONT, 90)
    for i, point in enumerate(x):
        draw.line((point, y - 23, point, y + 18), fill=INK, width=9)
        draw.text((point, y + 37), str(i), font=font, anchor="mt", fill=INK)
    draw.ellipse((x[start] - 17, y - 17, x[start] + 17, y + 17), fill=TEAL)
    for step in range(steps):
        origin, end = x[start + direction * step], x[start + direction * (step + 1)]
        points = [
            (origin + (end - origin) * t / 18, y - 54 - 75 * (1 - (2 * t / 18 - 1) ** 2))
            for t in range(19)
        ]
        draw.line(points, fill=ORANGE, width=12)
        draw.polygon([(end, y - 48), (end - 27 * direction, y - 52), (end - 11 * direction, y - 79)], fill=ORANGE)
    image.save(ASSETS / (name + ".png"))


if __name__ == "__main__":
    for name, original, removed in (
        ("blocks-original", 5, 0),
        ("blocks-three-away", 5, 3),
        ("sequence-four", 4, 0),
        ("sequence-three", 4, 1),
        ("sequence-two", 4, 2),
    ):
        tray(name, original, removed, "square")
    for name, original, removed in (
        ("zero-none-taken", 2, 0),
        ("zero-all-taken", 2, 2),
        ("quiz-tray-empty", 0, 0),
        ("quiz-tray-one", 1, 0),
        ("quiz-tray-two", 2, 0),
        ("quiz-tray-four", 4, 0),
        ("quiz-prompt-one-away", 3, 1),
    ):
        tray(name, original, removed, "round")
    for name, start, steps, direction in (
        ("line-three-start", 3, 0, -1),
        ("line-three-back-one", 3, 1, -1),
        ("line-three-back-two", 3, 2, -1),
        ("line-two-forward-two", 2, 2, 1),
        ("quiz-line-back-one", 4, 1, -1),
        ("quiz-line-back-two", 4, 2, -1),
        ("quiz-line-forward-one", 4, 1, 1),
    ):
        line(name, start, steps, direction)

    for original, removed in ((5,1),(3,2),(4,3),(3,0),(5,4),(2,2),(2,1),(4,1)):
        tray(f"reference-{original}-{removed}", original, removed, "square")
    for count in range(5):
        tray(f"result-{count}", count, 0, "round")

    tray("story-pinwheel-original", 5, 0, "pinwheel")
    tray("story-pinwheel-remaining", 5, 3, "pinwheel")
    tray("story-paper-remaining", 3, 2, "square")
    tray("quiz-four-none", 4, 0, "round")
    tray("quiz-take-all", 3, 3, "square")

    tray("quiz-tray-three", 3, 0, "round")
    for name, original, removed, remaining in (
        ("main-formula",5,3,2), ("sort-four-one",4,1,3), ("sort-four-two",4,2,2),
        ("quiz-formula-minus",4,1,3), ("quiz-formula-plus",4,1,5), ("quiz-formula-other",5,2,3),
    ):
        image, draw = canvas()
        sign = "+" if name == "quiz-formula-plus" else "−"
        draw.text((420, 182), f"{original} {sign} {removed} = {remaining}",
                  font=ImageFont.truetype(FONT, 118), anchor="mm", fill=INK)
        image.save(ASSETS / (name + ".png"))

    line("line-four-start-quiz", 4, 0, -1)
    image, draw = canvas()
    draw.rounded_rectangle((125, 44, 700, 345), radius=25, width=10, outline=INK)
    for x, y in ((310, 130), (520, 130), (310, 246), (520, 246)):
        draw.ellipse((x - 39, y - 39, x + 39, y + 39), fill=TEAL)
    image.save(ASSETS / "quiz-four-original.png")

    image, draw = canvas()
    for i in range(4):
        left = 96 + i * 172
        fill = "#be6644" if i == 3 else TEAL
        draw.rounded_rectangle((left, 92, left + 87, 259), radius=12, fill=fill)
        draw.polygon([(left, 249), (left + 87, 249), (left + 44, 303)], fill="#d7ae7a")
    draw.rounded_rectangle((594, 69, 727, 332), radius=15, outline=INK, width=9)
    image.save(ASSETS / "quiz-pencil-story.png")

    for name, sky, ground in (
        ("game-marbles-background", "#3b6b6a", "#618d64"),
        ("game-maze-background", "#486f81", "#6d9771"),
    ):
        image = Image.new("RGB", (1280, 720), sky)
        draw = ImageDraw.Draw(image)
        draw.ellipse((-410, 382, 1740, 1028), fill=ground)
        image.save(ASSETS / (name + ".png"))

    line("quiz-line-five-left-two", 5, 2, -1)
    line("quiz-line-five-left-one", 5, 1, -1)
    line("quiz-line-five-left-three", 5, 3, -1)
    line("line-five-start-quiz", 5, 0, -1)
    tray("story-craft-paper",5,3,"paper")
    tray("quiz-all-shells-away",3,3,"round")
    for name, formula in (
        ("same-result-subtraction","2 − 0 = 2"),
        ("same-result-addition","1 + 1 = 2"),
        ("quiz-formula-five-two","5 − 2 = 3"),
        ("quiz-formula-five-three","5 − 3 = 2"),
        ("quiz-formula-three-two","3 + 2 = 5"),
    ):
        image, draw = canvas()
        draw.text((420, 182), formula, font=ImageFont.truetype(FONT,118), anchor="mm", fill=INK)
        image.save(ASSETS / (name + ".png"))

    image, draw = canvas()
    for i in range(5):
        left = 55 + i * 150
        fill = "#be6644" if i >= 3 else TEAL
        draw.rounded_rectangle((left, 92, left + 87, 259), radius=12, fill=fill)
        draw.polygon([(left, 249), (left + 87, 249), (left + 44, 303)], fill="#d7ae7a")
    draw.rounded_rectangle((487, 69, 754, 332), radius=15, outline=INK, width=9)
    image.save(ASSETS / "quiz-five-pencil-story.png")

    for value in range(6):
        icon = Image.new("RGBA", (192, 192), (255, 255, 255, 0))
        draw = ImageDraw.Draw(icon)
        draw.rounded_rectangle((2, 2, 189, 189), radius=20, fill="#fff9ec", outline="#233447", width=6)
        font = ImageFont.truetype(FONT, 193)
        label = str(value)
        x0,y0,x1,y1 = draw.textbbox((0,0), label, font=font)
        draw.text(((192-x1+x0)//2-x0, (192-y1+y0)//2-y0), label, font=font, fill="#172b32", stroke_width=3)
        icon.save(ASSETS / f"maze-digit-{value}.png")

    fruit = Image.new("RGBA", (128,128), (255,255,255,0))
    draw = ImageDraw.Draw(fruit)
    draw.ellipse((11,31,118,124), fill="#bc5227", outline="#283c30", width=7)
    draw.ellipse((52,12,106,45), fill="#397854", outline="#283c30", width=4)
    fruit.save(ASSETS / "catch-fruit.png")
