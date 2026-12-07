"""Bind the two received first-only images with fixed crops and verified subjects."""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageOps

TARGET = Path(__file__).resolve().parent.parent / "assets"
ORIGINALS = (Path(__file__).resolve().parents[4] / "output/courseware-lessons"
             / "jsedu-math-g1-upper-recognize-zero/imagegen-v1")
CUTOUTS = {
    "marble-frame": ((235, 90, 700, 455), (466, 267)),
    "reward-leaf": ((800, 90, 1330, 458), (1075, 278)),
    "rabbit-ready": ((35, 528, 485, 975), (290, 736)),
    "rabbit-run": ((523, 538, 1008, 975), (784, 737)),
    "rabbit-jump": ((1022, 522, 1510, 976), (1300, 737)),
}


def cutout(source, box, seed):
    sprite = source.crop(box)
    alpha = sprite.getchannel("A")
    mask = alpha.point(lambda value: 255 if value >= 145 else 0)
    ImageDraw.floodfill(mask, (seed[0] - box[0], seed[1] - box[1]), 127)
    connected = mask.point(lambda value: 255 if value == 127 else 0)
    sprite.putalpha(ImageChops.multiply(alpha, connected))
    sprite = sprite.crop(connected.getbbox())
    sprite.thumbnail((300, 300), Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (320, 320))
    cell.alpha_composite(sprite, ((320 - sprite.width) // 2, (320 - sprite.height) // 2))
    return cell


def bind():
    scenes = Image.open(ORIGINALS / "environments.png")
    for key, box in {"marble-workshop": (0, 0, 1672, 460),
                     "rabbit-bank": (0, 480, 1672, 941)}.items():
        ImageOps.fit(scenes.crop(box), (960, 540), Image.Resampling.LANCZOS).save(TARGET / (key + ".png"))
    sprites = Image.open(ORIGINALS / "characters-and-feedback.png")
    for key, (box, seed) in CUTOUTS.items():
        cutout(sprites, box, seed).save(TARGET / (key + ".png"))


if __name__ == "__main__":
    bind()
