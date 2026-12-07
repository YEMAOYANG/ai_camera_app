from hashlib import sha256
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art-source"
ASSETS = ROOT / "assets"
PLAN = ART / "boards-no-send.json"
CROPS = {
    'contrast-stationery': [
        (104, 10, 173, 264), (368, 10, 434, 265), (527, 64, 791, 205),
        (7, 330, 274, 471), (365, 272, 435, 526), (526, 329, 789, 470),
    ],
    'family-closet': [
        (32, 40, 392, 335), (409, 40, 769, 335),
        (12, 390, 399, 684), (399, 393, 796, 686),
    ],
    'unseen-transfer': [
        (20, 6, 194, 181), (213, 7, 387, 182), (414, 9, 584, 178), (615, 9, 784, 178),
        (25, 188, 197, 320), (218, 190, 392, 322), (422, 184, 575, 336), (619, 188, 773, 338),
        (12, 319, 188, 525), (191, 353, 381, 525), (393, 353, 611, 525), (624, 390, 787, 522),
    ],
}


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def main():
    plan = json.loads(PLAN.read_bytes())
    for board in plan["boards"]:
        name = board["id"]
        master = ART / f"{name}.original.png"
        source_hash = digest(master)
        prompt = board["prompt"]
        assets = []
        with Image.open(master) as original:
            sheet = original.convert("RGBA")
            factor = sheet.width / 800
            for row, rect in zip(board["crops"], CROPS[name], strict=True):
                key = row["key"]
                box = [round(n * factor) for n in rect]
                assert box[0] < box[2] <= sheet.width and box[1] < box[3] <= sheet.height
                img = sheet.crop(box)
                output = ASSETS / f"{key}.png"
                with output.open("xb") as f:
                    img.save(f, format="PNG")
                assets.append({
                    "assetKey": key, "path": str(output.relative_to(ROOT)), "sha256": digest(output),
                    "width": img.width, "height": img.height, "source": "Codex built-in image_gen",
                    "generatedSource": str(master.relative_to(ROOT)), "generatedSourceSha256": source_hash,
                    "prompt": prompt, "promptSha256": sha256(prompt.encode()).hexdigest(),
                    "sourceCrop": box, "visualReview": "≤800px母图核物体、属性和真实轮廓，依实际边缘裁切。",
                })
        receipt = {"schemaVersion": "mira.courseware.image-atlas-receipt.v1", "atlasId": name,
                   "promptPlanSha256": digest(PLAN), "sheetPixels": list(sheet.size), "assets": assets}
        with (ART / f"{name}.atlas.json").open("x") as f:
            f.write(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
