"""Build this lesson's exact diagrams and reversible atlas derivatives.

The ordinary illustrations are original built-in imagegen PNGs. This module
only selects their isolated subjects, resizes without stretching, and composes
them. Footprints, the crescent, grids and continuous pen paths are knowledge
diagrams. It never changes a source board or any historical publication.
"""
from __future__ import annotations
from pathlib import Path
import hashlib
import json
import math
from PIL import Image, ImageDraw, ImageOps
from courseware.tools import glyph_picture
from io import BytesIO

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art-source"
ASSETS = ROOT / "assets"
CREAM = "#fff7e6"
PINE = "#234d43"
INK = "#28594e"
SUBJECTS = (
    "chick", "dog", "duck", "horse",
    "bamboo-leaf", "plum-blossom", "maple-leaf", "frog-shelter",
    "snowball", "firefly-folded", "firefly-open", "snow-sticker",
)
ACTIVITIES = ("child-paint", "child-read", "child-sled", "child-snowman")
STROKES = {
    "vertical-fold": ((152, 58), (152, 244), (398, 244)),
    "double-fold-hook": ((151, 46), (151, 190), (381, 190),
                         (381, 253), (370, 273), (341, 259)),
    "horizontal-fold-hook": ((133, 59), (381, 59), (381, 250),
                             (370, 273), (340, 259)),
}


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def runs(values):
    found, start = [], None
    for i, value in enumerate(list(values) + [0]):
        if value and start is None:
            start = i
        elif not value and start is not None:
            found.append((start, i))
            start = None
    return found


def subject_regions(image):
    """Prepare crops in memory using alpha gutters, not equal-width boxes.

    The original PNG remains untouched. Alpha values 1--2 are invisible
    encoding residue on this frozen board; retain every pixel at alpha >=3.
    """
    if image.mode != "RGBA" or image.size != (1448, 1086):
        raise ValueError("unexpected frozen subject board")
    alpha = image.getchannel("A").point(lambda n: 0 if n < 3 else n)
    image.putalpha(alpha)
    result = []
    for row in range(3):
        top, bottom = row * 362, (row + 1) * 362
        band = alpha.crop((0, top, image.width, bottom))
        occupied = band.point(lambda n: 255 if n >= 20 else 0).getprojection()[0]
        spans = runs(occupied)
        if len(spans) != 4:
            raise ValueError("subject gutter is not uniquely separable")
        any_alpha = band.getprojection()[0]
        outer_left = [x for x in range(spans[0][0]) if not any_alpha[x]]
        outer_right = [x + 1 for x in range(spans[-1][1], image.width)
                       if not any_alpha[x]]
        if not outer_left or not outer_right:
            raise ValueError("subject board has no transparent outer margin")
        cuts = [min(outer_left)]
        for left, right in zip(spans, spans[1:]):
            middle = (left[1] + right[0]) / 2
            empty = [x for x in range(left[1] + 1, right[0])
                     if not any_alpha[x - 1] and not any_alpha[x]]
            if not empty:
                raise ValueError("subject gutter has no fully transparent cut")
            cuts.append(min(empty, key=lambda x: abs(x - middle)))
        cuts.append(max(outer_right))
        for col in range(4):
            box = (cuts[col], top, cuts[col + 1], bottom)
            result.append(box)
    return result


def contain(image, size, margin=12, color=(0, 0, 0, 0)):
    out = Image.new("RGBA", size, color)
    item = ImageOps.contain(image.convert("RGBA"),
                            (size[0] - margin * 2, size[1] - margin * 2),
                            Image.Resampling.LANCZOS)
    out.alpha_composite(item, ((size[0] - item.width) // 2,
                              (size[1] - item.height) // 2))
    return out


def footprint(kind, mud=False):
    """One abstract textbook-linked imprint; not zoological identification."""
    image = Image.new("RGBA", (512, 340), "#e5c69c" if mud else (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    fill = "#644b36" if mud else INK
    if kind == "chick":
        # Three thin outward toes share a central junction.
        for end in ((145, 92), (254, 52), (370, 100), (246, 280)):
            draw.line(((255, 190), end), fill=fill, width=21)
            draw.ellipse((end[0] - 10, end[1] - 10,
                          end[0] + 10, end[1] + 10), fill=fill)
        draw.ellipse((243, 178, 267, 202), fill=fill)
    elif kind == "dog":
        # Four separate toe pads and one larger central pad.
        draw.ellipse((193, 165, 318, 290), fill=fill)
        for x, y in ((160, 128), (217, 81), (292, 81), (350, 128)):
            draw.ellipse((x - 30, y - 34, x + 30, y + 34), fill=fill)
    elif kind == "duck":
        draw.polygon(((138, 196), (144, 84), (218, 140),
                      (256, 46), (296, 140), (368, 84),
                      (378, 196), (285, 279), (227, 279)),
                     fill=fill)
    elif kind == "horse":
        draw.ellipse((123, 38, 385, 307), fill=fill)
        draw.ellipse((177, 7, 421, 272),
                     fill="#e5c69c" if mud else (0, 0, 0, 0))
        if not mud:
            # Ellipse subtraction can leave a detached one-pixel tip. Retain
            # the connected crescent, rather than a second knowledge mark.
            pixels = image.load()
            pending = {(x, y) for y in range(image.height)
                       for x in range(image.width) if pixels[x, y][3]}
            components = []
            while pending:
                seed = pending.pop()
                component, todo = {seed}, [seed]
                while todo:
                    x, y = todo.pop()
                    for p in ((x - 1, y), (x + 1, y),
                              (x, y - 1), (x, y + 1)):
                        if p in pending:
                            pending.remove(p)
                            component.add(p)
                            todo.append(p)
                components.append(component)
            connected = max(components, key=len)
            for component in components:
                if component is not connected:
                    for x, y in component:
                        pixels[x, y] = (0, 0, 0, 0)
    else:
        raise ValueError("unknown footprint")
    return image


def stroke_picture(name):
    image = Image.new("RGBA", (512, 340), CREAM)
    draw = ImageDraw.Draw(image)
    for x in (86, 256, 426):
        draw.line((x, 25, x, 315), fill="#c7d8cc", width=2)
    for y in (25, 170, 315):
        draw.line((86, y, 426, y), fill="#c7d8cc", width=2)
    points = STROKES[name]
    draw.line(points, fill=INK, width=19, joint="curve")
    for x, y in points:
        draw.ellipse((x - 9, y - 9, x + 9, y + 9), fill=INK)
    sx, sy = points[0]
    draw.ellipse((sx - 16, sy - 16, sx + 16, sy + 16), fill="#e99455")
    # A small arrow along the first segment marks direction; no extra stroke.
    a, b = points[:2]
    ux, uy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(ux, uy)
    ux, uy = ux / length, uy / length
    x, y = a[0] + (b[0] - a[0]) * .57, a[1] + (b[1] - a[1]) * .57
    draw.polygon(((x + ux * 14, y + uy * 14),
                  (x - ux * 12 - uy * 13, y - uy * 12 + ux * 13),
                  (x - ux * 12 + uy * 13, y - uy * 12 - ux * 13)),
                 fill="#efad6d")
    return image


def render():
    receipts = json.loads((ART / "imagegen-receipts.json").read_text())
    boards = {x["boardId"]: x for x in receipts["boards"]}
    for row in boards.values():
        if sha(ART / (row["boardId"] + ".png")) != row["sha256"]:
            raise ValueError("frozen imagegen board changed")
    ASSETS.mkdir(exist_ok=True)
    manifest = []

    def save(key, image, *, method, sources=(), **extra):
        file = ASSETS / (key + ".png")
        image.save(file, optimize=True)
        row = {"assetId": key, "file": "assets/" + file.name,
               "sha256": sha(file), "byteSize": file.stat().st_size,
               "dimensions": list(image.size), "method": method,
               "drawingSource": {"path": str(Path(__file__).resolve()),
                                 "sha256": sha(__file__)},
               "sources": list(sources), **extra}
        manifest.append(row)
        return image

    atlas = Image.open(ART / "snow-subjects-v1.png")
    for key, box in zip(SUBJECTS, subject_regions(atlas)):
        region = atlas.crop(box)
        bbox = region.getchannel("A").point(lambda n: 255 if n >= 3 else 0).getbbox()
        if not bbox:
            raise ValueError("empty selected subject")
        # The real alpha gutter encloses the whole subject, including feathers.
        cropped = region.crop((max(0, bbox[0] - 3), max(0, bbox[1] - 3),
                               min(region.width, bbox[2] + 3),
                               min(region.height, bbox[3] + 3)))
        save(key, contain(cropped, (320, 320), 14),
             method="builtin-imagegen-isolated-atlas-crop",
             sources=[boards["snow-subjects-v1"]], crop=list(box),
             contentCrop=list(bbox),
             alphaCleanup="in-memory only: alpha 1--2 becomes 0; alpha >=3 unchanged")

    activity_board = Image.open(ART / "winter-activities-v1.png")
    for i, key in enumerate(ACTIVITIES):
        col, row = i % 2, i // 2
        box = (col * 768 + 8, row * 512 + 10,
               (col + 1) * 768 - 16, (row + 1) * 512 - 12)
        save(key, activity_board.crop(box).resize((600, 395),
                                                  Image.Resampling.LANCZOS),
             method="builtin-imagegen-activity-panel",
             sources=[boards["winter-activities-v1"]], crop=list(box))

    background = Image.open(ART / "winter-yard-v1.png").convert("RGBA")
    background = ImageOps.contain(background, (960, 541), Image.Resampling.LANCZOS)
    save("winter-yard", background, method="builtin-imagegen-background",
         sources=[boards["winter-yard-v1"]])
    group = background.copy()
    imprint_placements = []
    for i, key in enumerate(("chick", "dog", "duck", "horse")):
        imprint = footprint(key)
        imprint = contain(imprint.crop(imprint.getchannel("A").getbbox()),
                          (48, 48), 3)
        for j in range(2):
            position = (116 + i * 200 + j * 50, 484 + j * 8)
            group.alpha_composite(imprint, position)
            imprint_placements.append({"animal": key, "position": list(position)})
    for i, key in enumerate(("chick", "dog", "duck", "horse")):
        actor = Image.open(ASSETS / (key + ".png")).convert("RGBA")
        actor = contain(actor, (195, 240), 3)
        group.alpha_composite(actor, (80 + i * 200, 265))
    group_crop = (55, 240, 905, 541)
    group = group.crop(group_crop)
    save("winter-group", group, method="code-exact-group-composition",
         sources=[boards["winter-yard-v1"], boards["snow-subjects-v1"]],
         semanticDiagram=False, placement="one of each of the four authored subjects",
         crop=list(group_crop), imprintPlacements=imprint_placements,
         imprintKnowledgeSource="footprint(kind): two matching schematic imprints per animal")

    for kind in ("chick", "dog", "duck", "horse"):
        diagram = footprint(kind)
        bbox = diagram.getchannel("A").getbbox()
        diagram = contain(diagram.crop(bbox), (320, 320), 14)
        save("track-" + kind, diagram,
             method="code-textbook-shape-diagram", semanticDiagram=True,
             scope="Schematic poem-linked outline, not arbitrary-species recognition")
    for kind in ("chick", "duck"):
        im = footprint(kind, True)
        save("mud-" + kind, im,
             method="code-new-context-shape-diagram", semanticDiagram=True,
             scope="Same relevant outline in a new mud context for the picture quiz")
    snow_detail = background.copy()
    horse_imprint = Image.open(ASSETS / "track-horse.png").convert("RGBA")
    snow_detail.alpha_composite(contain(horse_imprint, (420, 350), 10), (270, 180))
    save("horse-snow", snow_detail,
         method="code-knowledge-imprint-in-builtin-snow-context",
         sources=[boards["winter-yard-v1"]], semanticDiagram=False,
         diagramSource={"assetId": "track-horse", "sha256": sha(ASSETS / "track-horse.png")},
         placement="One enlarged curved imprint on the visible snowy ground")
    moon = footprint("horse")
    # The same exact curved boundary is the compared knowledge feature.
    px = moon.load()
    for y in range(moon.height):
        for x in range(moon.width):
            if px[x, y][:3] == (40, 89, 78):
                px[x, y] = (222, 159, 68, 255)
    moon = contain(moon.crop(moon.getchannel("A").getbbox()), (320, 320), 14)
    save("crescent", moon, method="code-crescent-shape-diagram", semanticDiagram=True)

    for name in STROKES:
        save("stroke-" + name, stroke_picture(name),
             method="code-continuous-single-stroke", semanticDiagram=True,
             points=[list(p) for p in STROKES[name]],
             scope="One continuous stroke only, not complete-character stroke order")
    overview = Image.new("RGBA", (1200, 360), CREAM)
    for i, name in enumerate(STROKES):
        overview.alpha_composite(contain(stroke_picture(name), (400, 340), 5),
                                 (i * 400, 10))
    save("strokes-overview", overview,
         method="code-three-single-strokes-in-original-order", semanticDiagram=True,
         order=list(STROKES))
    word_pair = Image.new("RGBA", (1000, 440), CREAM)
    for i, key in enumerate(("child-paint", "child-read")):
        image = Image.open(ASSETS / (key + ".png"))
        word_pair.alpha_composite(contain(image, (480, 420), 0), (10 + i * 500, 10))
    save("word-use-contrast", word_pair, method="code-layout-of-builtin-vignettes",
         sources=[boards["winter-activities-v1"]])
    recognition_spec = {"groups": [{"cells": [{"glyph": "\u7684"},
                                               {"glyph": "\u5bb6"},
                                               {"glyph": "\u9e21"}]}],
                        "size": [900, 320]}
    recognition = Image.new("RGBA", (900, 680), CREAM)
    letters = Image.open(BytesIO(glyph_picture.render_picture(recognition_spec))).convert("RGBA")
    recognition.alpha_composite(letters, (0, 0))
    chick = Image.open(ASSETS / "chick.png").convert("RGBA")
    recognition.alpha_composite(contain(chick, (350, 340), 4), (275, 330))
    save("recognition-first", recognition,
         method="code-target-glyphs-with-builtin-chick",
         sources=[boards["snow-subjects-v1"]], glyphSpec=recognition_spec,
         glyphRenderer={"path": str(Path(glyph_picture.__file__).resolve()),
                        "sha256": sha(glyph_picture.__file__)})

    out = {"schemaVersion": "mira.courseware.illustration-provenance.v1",
           "lessonSlug": ROOT.name,
           "builtinReceipts": {"path": str(ART / "imagegen-receipts.json"),
                               "sha256": sha(ART / "imagegen-receipts.json")},
           "assets": manifest,
           "codeGlyphDefinitions": [
               {"assetId": key, "spec": value["glyph"],
                "renderSource": {"path": str(Path(glyph_picture.__file__).resolve()),
                                 "sha256": sha(glyph_picture.__file__)}}
               for key, value in json.loads((ROOT / "lesson.json").read_text())["images"].items()
               if "glyph" in value],
           "legacyTwentyImagesUsed": False}
    (ROOT / "illustration-provenance.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps({"assets": len(manifest),
                      "totalPngBytes": sum(x["byteSize"] for x in manifest),
                      "manifestSha256": sha(ROOT / "illustration-provenance.json")}))
    return out


if __name__ == "__main__":
    render()
