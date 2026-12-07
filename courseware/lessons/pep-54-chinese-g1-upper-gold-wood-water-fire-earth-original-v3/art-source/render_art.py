"""Derive lesson raster assets from the three retained ImageGen boards."""
from pathlib import Path

from PIL import Image, ImageDraw

from render_diagrams import ASSETS, ROOT, count_figures, position_figures, save

BOARDS = ROOT / "art-source"


def crop(image, rect, reference):
    scale_x = image.width / reference[0]
    scale_y = image.height / reference[1]
    left, top, right, bottom = rect
    return image.crop(tuple(round(value * scale) for value, scale in
                            zip((left, top, right, bottom), (scale_x, scale_y, scale_x, scale_y))))


def clean_cutout(image, rect, reference, cutoff):
    result = crop(image, rect, reference).convert("RGBA")
    result.putalpha(result.getchannel("A").point(lambda value: 0 if value < cutoff else value))
    bounds = result.getbbox()
    if bounds is None:
        raise ValueError("Empty cutout")
    return result.crop(bounds)


def main():
    court = Image.open(BOARDS / "courtyard-story.png")
    for name, rect in {
        "garden-overview": (7, 7, 383, 213),
        "game-garden": (398, 7, 773, 213),
        "material-board": (7, 226, 383, 431),
        "time-board": (398, 226, 773, 431),
    }.items():
        save(crop(court, rect, (780, 439)), name)

    positions = Image.open(BOARDS / "relative-position-story.png")
    positions_map = {
        "bird": (8, 26, 246, 202),
        "fence": (252, 45, 515, 198),
        "branch": (522, 26, 780, 201),
        "bridge": (4, 245, 254, 405),
        "boat": (260, 250, 514, 382),
    }
    cutouts = BOARDS / "cutouts"
    cutouts.mkdir(exist_ok=True)
    for name, rect in positions_map.items():
        obj = clean_cutout(positions, rect, (780, 416), 36)
        obj.save(cutouts / f"{name}.png")
    save(crop(positions, (532, 230, 766, 383), (780, 416)).convert("RGB"), "game-stations")

    sprites = Image.open(BOARDS / "subject-cutouts.png")
    sprites_map = {
        "fruit": (4, 2, 197, 195),
        "button": (199, 15, 387, 192),
        "paper-bird": (393, 5, 581, 191),
        "sticker": (590, 7, 780, 195),
        "quiz-soil": (1, 201, 193, 389),
        "quiz-water": (198, 202, 390, 389),
        "quiz-fire": (399, 200, 588, 389),
        "reference-flag": (595, 201, 780, 389),
    }
    for name, rect in sprites_map.items():
        obj = clean_cutout(sprites, rect, (780, 390), 64 if name in {"quiz-water", "quiz-fire"} else 124)
        obj.thumbnail((400, 400), Image.Resampling.LANCZOS)
        if name in {"fruit", "button"}:
            obj.save(cutouts / f"{name}.png")
        save(obj, name)
    count_figures(cutouts)
    position_figures(cutouts)
    reading_cues()


def reading_cues():
    canvas = Image.new("RGBA", (850, 498), "#fff8e8")
    cues = ("count-five", "material-board", "garden-overview", "time-board")
    for index, cue in enumerate(cues):
        x = 14 + index % 2 * 422
        y = 12 + index // 2 * 244
        image = Image.open(ASSETS / f"{cue}.png").convert("RGBA")
        image.thumbnail((403, 226))
        canvas.alpha_composite(image, (x + (403 - image.width) // 2, y + (226 - image.height) // 2))
        ImageDraw.Draw(canvas).rounded_rectangle((x, y, x + 405, y + 228), radius=13,
                                                  outline="#395e49", width=4)
    save(canvas, "reading-cues")


if __name__ == "__main__":
    main()
