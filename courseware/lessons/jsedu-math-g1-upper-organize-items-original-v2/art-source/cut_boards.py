from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art-source"
EXPECTED = {
    "craft-objects": (
        (2, 3), ("paint-brush", "thread-roll", "paint-sponge", "needle-case", "paint-tray", "sew-tray"),
    ),
    "home-and-school-bag": (
        (3, 2), ("home-backdrop", "school-bag", "bottle", "pencil-case", "toy", "sweater"),
    ),
}
ACTIVE = {"paint-brush", "thread-roll", "paint-sponge", "needle-case", "paint-tray", "sew-tray"}


def main():
    approved = ART / "approved-slices"
    approved.mkdir(exist_ok=True)
    for board, ((columns, rows), expected) in EXPECTED.items():
        with Image.open(ART / "originals" / f"{board}.png") as image:
            for index, key in enumerate(expected):
                col, row = index % columns, index // columns
                margin = 0.036 if board == "home-and-school-bag" else 0.015
                bounds = (
                    round((col + margin) * image.width / columns),
                    round((row + margin) * image.height / rows),
                    round((col + 1 - margin) * image.width / columns),
                    round((row + 1 - margin) * image.height / rows),
                )
                crop = image.crop(bounds).convert("RGB")
                crop.save(approved / f"{key}.png")
                if key in ACTIVE:
                    crop.thumbnail((336, 336), Image.Resampling.LANCZOS)
                    crop.save(ROOT / "assets" / f"{key}.png")


if __name__ == "__main__":
    main()
