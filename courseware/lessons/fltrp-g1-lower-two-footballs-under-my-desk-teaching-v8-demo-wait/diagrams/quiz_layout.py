"""Lay out the exact numbers and places on the new picture-check cards."""

from hashlib import sha256
import json
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SIZE = (420, 366)
FURNITURE = {
    "desk": (270, 270, 110),
    "chair": (178, 260, 78),
    "box": (244, 240, 140),
}
LAYOUTS = {
    "quiz-three-baskets-on-desk": ("basketball", 3, "on", "desk"),
    "quiz-three-baskets-under-desk": ("basketball", 3, "under", "desk"),
    "quiz-two-baskets-on-desk": ("basketball", 2, "on", "desk"),
    "quiz-one-foot-under-chair": ("football", 1, "under", "chair"),
    "quiz-one-foot-on-chair": ("football", 1, "on", "chair"),
    "quiz-two-footballs-on-chair": ("football", 2, "on", "chair"),
    "quiz-five-pings-in-box": ("ping-pong", 5, "in", "box"),
    "quiz-four-pings-on-desk": ("ping-pong", 4, "on", "desk"),
    "quiz-four-pings-in-box": ("ping-pong", 4, "in", "box"),
    "quiz-two-footballs-under-chair": ("football", 2, "under", "chair"),
    "quiz-two-footballs-under-desk": ("football", 2, "under", "desk"),
    "quiz-two-baskets-under-chair": ("basketball", 2, "under", "chair"),
    "quiz-two-baskets-in-box": ("basketball", 2, "in", "box"),
    "quiz-one-basket-in-box": ("basketball", 1, "in", "box"),
    "quiz-one-basket-on-desk": ("basketball", 1, "on", "desk"),
}
BUBBLE_PICTURES = (
    "one-basketball-under-chair", "one-basketball-on-chair", "one-football-under-chair",
    "one-football-under-desk", "two-footballs-under-desk", "two-footballs-on-desk",
    "two-basketballs-under-desk", "two-basketballs-on-desk", "three-ping-pong-on-desk",
    "three-ping-pong-in-box", "five-ping-pong-in-box",
)


def sprite(key, box):
    with Image.open(ROOT / "assets" / f"quiz-{key}.png") as source:
        image = source.convert("RGBA")
    image.thumbnail(box, Image.Resampling.LANCZOS)
    return image


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def card(ball, count, position, reference):
    canvas = Image.new("RGBA", SIZE, "#f9f1df")
    ImageDraw.Draw(canvas).rounded_rectangle((9, 9, 410, 356), 25, outline="#ac9781", width=4)
    width, height, top = FURNITURE[reference]
    furniture = sprite(reference, (width, height))
    left = (SIZE[0] - furniture.width) // 2
    canvas.alpha_composite(furniture, (left, top))

    diameter = {"basketball": 57, "football": 53, "ping-pong": 34}[ball]
    if reference == "chair":
        diameter = min(46, diameter)
    marker = sprite(ball, (diameter, diameter))
    gap = marker.width + 9
    bottom = 342
    if position == "on":
        bottom = top + round(furniture.height * (0.14 if reference == "desk" else 0.53))
    if position == "in":
        front = round(furniture.height * 0.47)
        bottom = top + front + round(marker.height * 0.24)
    placements = []
    for index in range(count):
        center = SIZE[0] / 2 + (index - (count - 1) / 2) * gap
        location = (round(center - marker.width / 2), bottom - marker.height)
        canvas.alpha_composite(marker, location)
        placements.append([*location, marker.width, marker.height])
    if position == "in":
        rim = furniture.crop((0, front, furniture.width, furniture.height))
        canvas.alpha_composite(rim, (left, top + front))
    return canvas, placements


def crop_game_picture(original):
    layout = original["derivation"]
    boxes = [layout["referenceBounds"], *layout["itemBounds"]]
    with Image.open(ROOT / original["file"]) as image:
        region = (
            max(0, min(x for x, y, w, h in boxes) - 8),
            max(0, min(y for x, y, w, h in boxes) - 8),
            min(image.width, max(x + w for x, y, w, h in boxes) + 8),
            min(image.height, max(y + h for x, y, w, h in boxes) + 8),
        )
        return image.crop(region), region


def render():
    manifest_path = ROOT / "asset-sources.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assets = {row["key"]: row for row in manifest["assets"]}
    for key, (ball, count, position, reference) in LAYOUTS.items():
        image, placements = card(ball, count, position, reference)
        file = ROOT / "assets" / f"{key}.png"
        image.save(file, optimize=True)
        assets[key] = {
            "key": key,
            "file": file.relative_to(ROOT).as_posix(),
            "sourceType": "deterministic_composite",
            "sha256": digest(file),
            "size": list(SIZE),
            "source": Path(__file__).relative_to(ROOT).as_posix(),
            "sourceSha256": digest(Path(__file__)),
            "sourceAssets": {name: assets[name]["sha256"] for name in (f"quiz-{ball}", f"quiz-{reference}")},
            "derivation": {
                "item": ball, "count": count, "relation": position, "reference": reference,
                "itemBounds": placements,
            },
            "packaged": True,
        }
    for name in BUBBLE_PICTURES:
        original = assets[name]
        cropped, region = crop_game_picture(original)
        key = "bubble-" + name
        file = ROOT / "assets" / f"{key}.png"
        cropped.save(file, optimize=True)
        assets[key] = {
            "key": key, "file": file.relative_to(ROOT).as_posix(), "sha256": digest(file),
            "size": list(cropped.size), "sourceType": "deterministic_crop",
            "source": Path(__file__).relative_to(ROOT).as_posix(), "sourceSha256": digest(Path(__file__)),
            "sourceAssets": {name: original["sha256"]},
            "derivation": {"crop": list(region), "originalLayout": original["derivation"]},
            "packaged": True,
        }
    manifest["assets"] = list(assets.values())
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    render()
