"""Deterministic original clock-face and record-grid artwork for this lesson."""
from math import cos, radians, sin
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).parent / "assets"
PAPER = "#fff6df"
INK = "#20384a"
MINUTE = "#175b91"
HOUR = "#b44130"
TIMES = {"seven": (7, 0), "nine": (9, 0), "five": (5, 0), "five-half": (5, 30),
         "eight-half": (8, 30), "eleven-half": (11, 30), "four-half": (4, 30), "six": (6, 0),
         "ten": (10, 0), "three": (3, 0), "ten-half": (10, 30),
         "two": (2, 0), "one-half": (1, 30), "two-half": (2, 30),
         "three-half": (3, 30), "seven-half": (7, 30)}


def font(size):
    return ImageFont.load_default(size=size)


def clock(draw, x, y, radius, hour, minute):
    def at(degrees, distance):
        angle = radians(degrees - 90)
        return (x + cos(angle) * distance, y + sin(angle) * distance)

    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=PAPER, outline=INK,
                 width=round(radius * .047))
    for number in range(1, 13):
        draw.text(at(number * 30, radius * .78), str(number), font=font(round(radius * .20)),
                  anchor="mm", fill=INK)
    if hour is None and minute is None:
        return
    draw.line(((x, y), at(minute * 6, radius * .66)), fill=MINUTE, width=round(radius * .047))
    draw.line(((x, y), at((hour % 12 + minute / 60) * 30, radius * .42)), fill=HOUR,
              width=round(radius * .093))
    hub = radius * .048
    draw.ellipse((x-hub, y-hub, x+hub, y+hub), fill=INK)


def artwork(key, size, paint):
    image = Image.new("RGB", size, "#f3e9d8")
    paint(ImageDraw.Draw(image))
    image.save(ASSETS / (key + ".png"))


def record(image_name, records):
    """Assemble generated event crops with clock and timestamp drawn from their true data."""
    canvas = Image.new("RGB", (780, 420), "#f3e9d8")
    draw = ImageDraw.Draw(canvas)
    for index, (event, clock_key, time) in enumerate(records):
        left = index * 390
        draw.rounded_rectangle((left+8, 12, left+382, 406), 25, fill=PAPER, outline=INK, width=4)
        with Image.open(ASSETS / ("crop-" + event + ".png")) as illustration:
            illustration.thumbnail((300, 145))
            canvas.paste(illustration, (left + (390-illustration.width)//2, 24))
        clock(draw, left+195, 273, 91, *TIMES[clock_key])
        draw.text((left+195, 385), time, fill=INK, font=font(26), anchor="mm")
    canvas.save(ASSETS / (image_name + ".png"))


def main():
    for key, (hour, minute) in TIMES.items():
        artwork(key, (256, 256), lambda draw: clock(draw, 128, 128, 119, hour, minute))
    artwork("clock-parts", (780, 420), lambda draw: clock(draw, 390, 210, 190, 8, 10))
    artwork("clock-neutral", (256, 256), lambda draw: clock(draw, 128, 128, 119, None, None))

    def pair(draw):
        clock(draw, 195, 180, 158, 5, 0)
        clock(draw, 585, 180, 158, 5, 30)
        draw.text((195, 373), "5:00", font=font(36), fill=INK, anchor="mm")
        draw.text((585, 373), "5:30", font=font(36), fill=INK, anchor="mm")

    artwork("clock-pair", (780, 420), pair)

    def empty_record(draw):
        for left in (10, 400):
            draw.rounded_rectangle((left, 12, left+370, 407), 25, fill=PAPER, outline=INK, width=4)
            draw.ellipse((left+130, 138, left+240, 248), outline=INK, width=4)

    artwork("day-order-neutral", (780, 420), empty_record)
    for key, number in (("number-10", "10"), ("number-11", "11"), ("number-9", "9")):
        artwork(key, (256, 256), lambda draw: draw.text((128, 128), number, font=font(121), anchor="mm", fill=INK))
    for key, length, width, colour in (("minute-tip", 162, 12, MINUTE), ("hour-tip", 108, 27, HOUR)):
        artwork(key, (256, 256), lambda draw: draw.line(((49, 128), (49+length, 128)), fill=colour, width=width))
    artwork("clock-mark", (256, 256), lambda draw: draw.arc((36, 36, 220, 220), 15, 130, fill=INK, width=10))
    if all((ASSETS / name).is_file() for name in ("crop-breakfast.png", "crop-watering.png")):
        breakfast = ("breakfast", "seven", "AM 7:00")
        watering = ("watering", "four-half", "PM 4:30")
        record("day-story", (breakfast, watering))
    if all((ASSETS / name).is_file() for name in ("crop-music.png", "crop-snack.png")):
        music = ("music", "ten", "AM 10:00")
        snack = ("snack", "three-half", "PM 3:30")
        record("day-order", (music, snack))
        record("order-reversed", (snack, music))
        record("order-mixed", (("music", "three-half", "PM 3:30"), ("snack", "ten", "AM 10:00")))
    for event, time in {"breakfast": "7:00", "reading": "9:00", "watering": "4:30",
                        "music": "8:30", "snack": "5:00", "phone": "5:30"}.items():
        crop = ASSETS / ("crop-" + event + ".png")
        if not crop.is_file():
            continue
        card = Image.new("RGB", (320, 240), PAPER)
        with Image.open(crop) as illustration:
            illustration.thumbnail((300, 168))
            card.paste(illustration, ((320-illustration.width)//2, 7))
        ImageDraw.Draw(card).text((160, 205), time, fill=INK, font=font(54), anchor="mm")
        card.save(ASSETS / ("event-" + event + ".png"))


if __name__ == "__main__":
    main()
