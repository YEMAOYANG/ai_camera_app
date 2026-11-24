"""Draw picture choices for hearing length, growth and changes in colour."""

from hashlib import sha256
import json
from pathlib import Path

from PIL import Image, ImageDraw

from diagrams import grow, read, row


ROOT = Path(__file__).resolve().parent
FLOWER = (.68, .70, .34)
GRASS = (.42, .76, .29)
NONE = (0, 0, 0)


def ribbons(orange_length, green_length):
    image = Image.new("RGB", (480, 260), "#fbf2da")
    draw = ImageDraw.Draw(image)
    draw.line((52, 40, 52, 222), fill="#8b7653", width=3)
    for length, top, colour, edge in (
        (orange_length, 61, "#e77531", "#a53d18"),
        (green_length, 148, "#3c9b65", "#19643c"),
    ):
        end = 53 + length
        draw.polygon(((53, top), (end, top), (end - 18, top + 24),
                      (end, top + 48), (53, top + 48)), fill=colour, outline=edge, width=2)
    return image


def render():
    yard, flower, grass = (read(ROOT, name) for name in ("site-yard", "flower", "grass"))
    pale_grass = grow(yard, flower, grass, (NONE, GRASS), False)
    green_grass = grow(yard, flower, grass, (NONE, GRASS), True)
    with_flower = grow(yard, flower, grass, (FLOWER, GRASS), True)
    with_second_grass = grow(green_grass, flower, grass, (NONE, FLOWER), True)
    choices = {
        "ribbons-same": (ribbons(272, 272), ["rain-q1"], []),
        "ribbons-orange-longer": (ribbons(350, 198), ["rain-q1"], []),
        "ribbons-green-longer": (ribbons(198, 350), ["rain-q1"], []),
        "bed-grass-same": (row(green_grass, green_grass), ["rain-q2", "rain-q5"], ["site-yard", "grass"]),
        "bed-another-grass": (row(green_grass, with_second_grass), ["rain-q2"], ["site-yard", "grass"]),
        "bed-flower-appears": (row(green_grass, with_flower), ["rain-q2"], ["site-yard", "grass", "flower"]),
        "bed-grass-greener": (row(pale_grass, green_grass), ["rain-q5"], ["site-yard", "grass"]),
    }
    path = ROOT / "asset-sources.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    source_sha = sha256(Path(__file__).read_bytes()).hexdigest()
    for name, (image, question_ids, sources) in choices.items():
        path_out = ROOT / "assets" / (name + ".png")
        image.save(path_out, optimize=True)
        manifest["assets"][name] = {
            "file": path_out.relative_to(ROOT).as_posix(),
            "sha256": sha256(path_out.read_bytes()).hexdigest(),
            "dimensions": list(image.size),
            "usedBy": question_ids,
            "kind": "semantic-diagram",
            "generator": Path(__file__).name,
            "generatorSha256": source_sha,
            "sources": sources,
        }
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    render()
