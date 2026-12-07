"""Build the course assets from the three preserved original imagegen boards."""
import json
from pathlib import Path

from PIL import Image, ImageOps

SOURCE = Path(__file__).resolve().parent
ASSETS = SOURCE.parent / "assets"
CREAM = "#fff8e8"

# Rectangles are measured against the accepted inspection previews at width 800.
BOXES = [
    [(3,29,262,215),(273,29,528,216),(538,29,796,217),
     (4,234,262,420),(273,234,527,421),(538,234,797,420)],
    [(27,0,253,89),(286,0,513,89),(546,0,773,89),
     (27,91,253,177),(286,91,513,177),(546,91,773,177),
     (27,179,253,266),(286,179,513,266),(546,179,773,266)],
    [(3,0,193,198),(202,0,395,198),(402,0,595,198),(600,0,798,198),
     (3,200,193,398),(202,200,395,398),(402,200,595,398),(600,200,798,398)],
]


def crop(board, rect):
    scale = board.width / 800
    return board.crop(tuple(round(coord * scale) for coord in rect))


def sprite(part, size):
    alpha_box = part.convert("RGBA").getchannel("A").getbbox()
    if alpha_box:
        part = part.crop(alpha_box)
    result = Image.new("RGBA", size)
    part.thumbnail((size[0] - 8, size[1] - 8), Image.Resampling.LANCZOS)
    result.paste(part, ((result.width - part.width) // 2, (result.height - part.height) // 2))
    return result


def welcome_with_bark(wish, pumpkin_board):
    output = Image.new("RGB", (720, 500), CREAM)
    output.paste(ImageOps.fit(wish, (560, 500)), (160, 0))
    orange = crop(wish.resize((800, round(800 * wish.height / wish.width))), (0, 321, 201, 558))
    bark = crop(pumpkin_board, (540, 45, 558, 80))
    output.paste(ImageOps.fit(orange, (157, 240)), (0, 0))
    output.paste(ImageOps.fit(bark, (157, 240)), (0, 260))
    return output


def wish_icon(image):
    """Keep the pictogram and exclude the two decorative card wings."""
    focal = image.crop((139, 9, 343, 201))
    return sprite(focal, (208, 208))


def main():
    plan = json.loads((SOURCE / "imagegen-prompts.json").read_bytes())
    recap_wish = None
    for i, board in enumerate(plan["boards"]):
        path = SOURCE / "originals" / f"{board['id']}.png"
        picture = Image.open(path)
        for key, box in zip(board["cells"], BOXES[i]):
            part = crop(picture, box)
            if key == "wish-card":
                part = welcome_with_bark(part, picture)
            elif i == 1:
                part = sprite(part, (480, 210))
                if key == "wish-walk":
                    recap_wish = part.copy()
                if key.startswith("wish-"):
                    part = wish_icon(part)
            elif i == 2:
                part = sprite(part, (270, 270))
            part.save(ASSETS / f"{key}.png", optimize=True)
    review = Image.new("RGB", (1000, 560), CREAM)
    for i, key in enumerate(("structure", "wish-walk", "bamboo-lean", "pumpkin-cart")):
        part = recap_wish if key == "wish-walk" else Image.open(ASSETS / f"{key}.png").convert("RGBA")
        part.thumbnail((480, 260), Image.Resampling.LANCZOS)
        x = i % 2 * 500 + (500 - part.width) // 2
        y = i // 2 * 280 + (280 - part.height) // 2
        review.paste(part, (x, y), part)
    review.save(ASSETS / "garden-eight-review.png", optimize=True)


if __name__ == "__main__":
    main()
