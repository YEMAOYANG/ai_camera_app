"""Slice the accepted three ImageGen boards and typeset the course composites."""

from pathlib import Path
import json

from PIL import Image, ImageOps

from render_literacy import ASSETS, CREAM, LATIN, PINE, PAPER, GUIDE, card, font, sheet

SOURCE = Path(__file__).resolve().parents[1] / "art-source"


def grid(image, columns, rows, gutter=0):
    w, h = image.size
    return [image.crop((round(w * x / columns) + gutter, round(h * y / rows) + gutter,
                        round(w * (x + 1) / columns) - gutter, round(h * (y + 1) / rows) - gutter))
            for y in range(rows) for x in range(columns)]


def fitted(canvas, part, box):
    x, y, width, height = box
    picture = ImageOps.contain(part.convert("RGBA"), (width, height))
    canvas.paste(picture, (x + (width - picture.width) // 2, y + (height - picture.height) // 2), picture)


def transparent_crop(part):
    image = part.convert("RGBA")
    alpha = image.getchannel("A").point(lambda value: 0 if value < 28 else value)
    image.putalpha(alpha)
    bounds = alpha.getbbox()
    if not bounds:
        raise ValueError("Missing approved sprite in ImageGen cell")
    return image.crop(bounds)


def notebook(school):
    art, draw = sheet((760, 480))
    fitted(art, school.crop((0, 0, round(school.width * .69), school.height)), (0, 5, 365, 470))
    card(draw, (358, 38, 747, 447))
    draw.text((551, 95), "作业本", font=font(63), fill=PINE, anchor="mm")
    for index, (label, content) in enumerate((("学校", "春芽小学"), ("班级", "一年级一班"), ("姓名", "王小禾"))):
        y = 188 + 91 * index
        draw.text((392, y), label, font=font(40), fill=PINE, anchor="lm")
        draw.text((508, y), content, font=font(33), fill=PINE, anchor="lm")
        draw.line((504, y + 25, 712, y + 25), fill=GUIDE, width=3)
    return art


def letter_direction(props):
    art, draw = sheet((760, 500))
    for index, (crop, mark, word) in enumerate(zip(grid(props, 2, 2, 8),
            ("b", "d", "f", "t"), ("lɑ̀ bǐ", "dɑ̀ mǐ", "fú tī", "dì tú"), strict=True)):
        x, y = 14 + index % 2 * 376, 14 + index // 2 * 244
        card(draw, (x, y, x + 355, y + 226))
        fitted(art, crop, (x + 15, y + 11, 201, 157))
        draw.text((x + 283, y + 91), mark, font=font(98, LATIN), fill=PINE, anchor="mm")
        draw.text((x + 176, y + 196), word, font=font(48, LATIN), fill=PINE, anchor="mm")
    return art


def recap(cues):
    art, draw = sheet((760, 480))
    for index, part in enumerate(cues):
        x, y = 14 + index % 2 * 376, 14 + index // 2 * 234
        card(draw, (x, y, x + 355, y + 216))
        fitted(art, part, (x + 12, y + 10, 331, 196))
    return art


def story_focus(story):
    # Retain the goat, all three action groups and the original illustrations;
    # remove top/bottom scenery so the subject occupies more of the lesson frame.
    return story.crop((0, 118, story.width, 401))


def main():
    plan = json.loads((SOURCE / "imagegen-prompts.json").read_bytes())
    teaching_board, objects_board, game_board = plan["boards"]
    scenes = grid(Image.open(SOURCE / (teaching_board["id"] + ".png")), *teaching_board["grid"], gutter=9)
    school, riddle, story, pinyin_backdrop, delivery_backdrop, props = scenes
    pinyin = letter_direction(props)
    cover = notebook(school)
    assets = {
        "notebook-fields": cover, "letter-direction": pinyin, "riddle-cues": riddle,
        "rabbit-sequence": story, "rabbit-sequence-focus": story_focus(story), "pinyin-backdrop": pinyin_backdrop, "delivery-backdrop": delivery_backdrop,
        "garden-recap": recap((cover, pinyin, riddle, story)),
    }
    for board in (objects_board, game_board):
        parts = grid(Image.open(SOURCE / (board["id"] + ".png")), *board["grid"], gutter=1)
        assets.update({key: transparent_crop(part) for key, part in zip(board["cells"], parts, strict=True)})
    for key, image in assets.items():
        image.save(ASSETS / (key + ".png"), optimize=True)


if __name__ == "__main__":
    main()
