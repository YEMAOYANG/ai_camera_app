"""Slice and mask the three accepted i u ü contact sheets."""
from pathlib import Path
import hashlib
import json

from PIL import Image, ImageDraw

from importlib.util import spec_from_file_location, module_from_spec


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
ASSETS = ROOT / 'assets'
CROPS = {
    'mouths': {'i-mouth': (10,18,253,246), 'u-mouth': (276,18,518,246),
               'umlaut-mouth': (543,18,785,246)},
    'arcade': {'game-backdrop': (7,8,396,261), 'game-sticker': (480,12,711,257),
               'rover-neutral': (71,290,327,519), 'rover-move': (424,287,734,518)},
    'cover-scenes': {'balloon-cover': (11,7,256,262), 'depot-cover': (277,7,524,262),
                     'home-picture': (546,7,790,262)},
}
THUMB_HEIGHT = {'mouths': 267, 'arcade': 533, 'cover-scenes': 269}


def crop(image, box, thumbnail_height):
    width, height = image.size
    x1, y1, x2, y2 = box
    return image.crop((round(x1*width/800), round(y1*height/thumbnail_height),
                       round(x2*width/800), round(y2*height/thumbnail_height))).convert('RGB')


def remove_plain_background(image):
    image = image.convert('RGBA')
    # Convert only the edge-connected white studio background, preserving
    # cream parts of the cart, sticker and the pale colored motion marks.
    mask = Image.new('L', image.size)
    white = lambda pixel: min(pixel[:3]) >= 236 and max(pixel[:3]) - min(pixel[:3]) <= 19
    mask.putdata([255 if white(pixel) else 0 for pixel in image.getdata()])
    border = Image.new('L', (image.width + 2, image.height + 2), 255)
    border.paste(mask, (1, 1))
    ImageDraw.floodfill(border, (0, 0), 128)
    mask = border.crop((1, 1, image.width + 1, image.height + 1))
    image.putalpha(mask.point([0 if value == 128 else 255 for value in range(256)]))
    return image.crop(image.getbbox())


def add_letter(image, asset):
    spec = spec_from_file_location('precision', ROOT / 'diagrams' / 'precision.py')
    precision = module_from_spec(spec)
    spec.loader.exec_module(precision)
    base = {'i-mouth':'i','u-mouth':'u','umlaut-mouth':'umlaut'}[asset]
    label = Image.new('RGBA', (384, 384), (255, 255, 255, 0))
    precision.letter(ImageDraw.Draw(label), base)
    label = label.crop(label.getbbox())
    label.thumbnail((round(image.width*0.18), round(image.height*0.34)), Image.Resampling.LANCZOS)
    image = image.convert('RGBA')
    image.alpha_composite(label, (round(image.width*0.80-label.width/2), round(image.height*0.55-label.height/2)))
    return image.convert('RGB')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def render():
    evidence = {'version': 1, 'sources': [], 'reviewBasisMaxPixels': 800}
    for sheet, panels in CROPS.items():
        original = HERE / (sheet+'.png')
        outputs = []
        with Image.open(original) as original_sheet:
            for asset, coordinates in panels.items():
                image = crop(original_sheet, coordinates, THUMB_HEIGHT[sheet])
                if asset in {'game-sticker', 'rover-neutral', 'rover-move'}:
                    image = remove_plain_background(image)
                if sheet == 'mouths':
                    image = add_letter(image, asset)
                image.thumbnail((800,800), Image.Resampling.LANCZOS)
                output = ASSETS / (asset + '.png')
                image.save(output, optimize=True)
                outputs.append({'assetId':asset,'thumbnailCrop':coordinates,'width':image.width,'height':image.height,'sha256':sha(output)})
        evidence['sources'].append({'sheet':sheet,'originalPath':str(original.relative_to(ROOT)),'sha256':sha(original),'assets':outputs})
    (HERE / 'crop-evidence.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    render()
