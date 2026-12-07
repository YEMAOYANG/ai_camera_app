"""Cut the three reviewed original lesson contact sheets into PNG assets."""
from pathlib import Path
import json

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
ORIGINALS = ROOT / "art" / "originals"
MARGINS = {"lesson-scenes": 7, "lesson-objects": 0, "lesson-actions": 10}


def main():
    ASSETS.mkdir(exist_ok=True)
    for board in json.loads((ROOT / "imagegen-prompts.json").read_text()):
        columns, rows = board["grid"]
        margin = MARGINS[board["sheet"]]
        assert columns * rows == len(board["tiles"])
        with Image.open(ORIGINALS / (board["sheet"] + ".png")) as original:
            sheet = original.convert("RGB")
        width, height = sheet.size
        for index, tile in enumerate(board["tiles"]):
            x, y = index % columns, index // columns
            crop = sheet.crop((round(x*width/columns)+margin,round(y*height/rows)+margin,
                               round((x+1)*width/columns)-margin,round((y+1)*height/rows)-margin))
            crop.thumbnail((700, 700), Image.Resampling.LANCZOS)
            crop.save(ASSETS / (tile + ".png"), optimize=True)


if __name__ == "__main__":
    main()
