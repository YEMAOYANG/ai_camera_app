"""Crop programmatic boards for larger equivalent glyphs in the reading rail."""
from pathlib import Path
from PIL import Image
from precision import render

def crop_for_rail():
    render()
    assets = Path(__file__).resolve().parents[1] / 'assets'
    for pattern, crop in [('g-*.png',(58,34,326,306)), ('contour-*.png',(49,63,339,301))]:
        for asset in assets.glob(pattern):
            with Image.open(asset) as original:
                rendered = original.crop(crop)
            rendered.save(asset)

if __name__ == '__main__':
    crop_for_rail()
