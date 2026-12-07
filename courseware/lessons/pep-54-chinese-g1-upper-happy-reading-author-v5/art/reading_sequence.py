"""Render two matched two-panel reading diagrams from this lesson's illustrations."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps


ASSETS = Path(__file__).resolve().parents[1] / "assets"
INK = "#2e4651"
PAPER = "#fff9e9"
PORTRAITS = ((118, 5, 248, 135), (284, 9, 421, 146))
PAGE_PICTURES = ((125, 40, 221, 127), (268, 37, 363, 124))


def round_crop(source, bounds, size, radius=10):
    crop = ImageOps.fit(source.crop(bounds), size, Image.Resampling.LANCZOS)
    mask = Image.new("L", size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius, fill=255)
    return crop, mask


def render(people, book, same_sentence):
    picture = Image.new("RGB", (620, 380), PAPER)
    draw = ImageDraw.Draw(picture)
    for step, left in enumerate((12, 340)):
        draw.rounded_rectangle((left, 12, left + 266, 368), 22, fill="#ffffff", outline=INK, width=6)
        for face, bounds in enumerate(PORTRAITS):
            crop, mask = round_crop(people, bounds, (108, 113))
            picture.paste(crop, (left + 18 + face * 123, 222), mask)

        tail = left + (72 if step == 0 else 195)
        draw.polygon([(tail - 18, 153), (tail, 208), (tail + 21, 153)], fill=INK)
        draw.polygon([(tail - 11, 153), (tail, 190), (tail + 13, 153)], fill=PAPER)
        draw.rounded_rectangle((left + 18, 39, left + 248, 160), 25, fill=PAPER, outline=INK, width=6)
        draw.polygon([(tail - 11, 149), (tail, 190), (tail + 13, 149)], fill=PAPER)

        page = 0 if same_sentence else step
        crop, mask = round_crop(book, PAGE_PICTURES[page], (94, 88))
        picture.paste(crop, (left + 37, 55), mask)
        # Non-reading line mark. The picture and line mark together identify an utterance.
        lengths = (72, 39) if page == 0 else (39, 72)
        for index, length in enumerate(lengths):
            y = 80 + index * 26
            draw.rounded_rectangle((left + 148, y, left + 148 + length, y + 10), 5, fill=INK)

    draw.polygon([(285, 172), (309, 172), (309, 154), (334, 190),
                  (309, 226), (309, 208), (285, 208)], fill=INK)
    return picture


def render_game_card(people, book, same_sentence):
    picture = Image.new("RGB", (360, 360), PAPER)
    draw = ImageDraw.Draw(picture)
    for step, top in enumerate((9, 206)):
        draw.rounded_rectangle((10, top, 350, top + 145), 16, fill="#ffffff", outline=INK, width=6)
        crop, mask = round_crop(people, PORTRAITS[step], (104, 112))
        picture.paste(crop, (27, top + 16), mask)

        draw.polygon([(115, top + 64), (154, top + 48), (154, top + 91)], fill=INK)
        draw.polygon([(131, top + 65), (158, top + 57), (158, top + 82)], fill=PAPER)
        draw.rounded_rectangle((145, top + 20, 327, top + 124), 16, fill=PAPER, outline=INK, width=6)
        draw.polygon([(132, top + 65), (153, top + 58), (153, top + 81)], fill=PAPER)

        page = 0 if same_sentence else step
        crop, mask = round_crop(book, PAGE_PICTURES[page], (78, 76))
        picture.paste(crop, (162, top + 34), mask)
        lengths = (58, 27) if page == 0 else (27, 58)
        for index, length in enumerate(lengths):
            y = top + 51 + index * 31
            draw.rounded_rectangle((251, y, 251 + length, y + 10), 5, fill=INK)

    draw.polygon([(62, 158), (85, 158), (85, 177), (106, 177),
                  (74, 203), (41, 177), (62, 177)], fill=INK)
    if not same_sentence:
        crop, mask = round_crop(book, (22, 22, 465, 162), (132, 42), radius=7)
        picture.paste(crop, (181, 159), mask)
    return picture


def main():
    with Image.open(ASSETS / "echo-read.png") as people, Image.open(ASSETS / "take-turns.png") as book:
        render(people, book, False).save(ASSETS / "quiz-turn-reading-sequence.png")
        render(people, book, True).save(ASSETS / "quiz-echo-reading-sequence.png")
        render_game_card(people, book, False).save(ASSETS / "game-turn-reading-sequence.png")
        render_game_card(people, book, True).save(ASSETS / "game-echo-reading-sequence.png")


if __name__ == "__main__":
    main()
