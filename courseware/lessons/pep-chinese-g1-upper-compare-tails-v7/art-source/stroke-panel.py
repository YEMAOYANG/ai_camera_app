"""Compose the quiz stem from the exact A/B/C option pictures, in that order."""
from pathlib import Path
from PIL import Image


def render(source):
    source = Path(source)
    panel = Image.new('RGBA', (750, 250), '#fff7e5')
    for index, name in enumerate(('q-hook', 'q-vertical', 'q-ti')):
        picture = Image.open(source / 'assets' / (name + '.png')).convert('RGBA')
        picture = picture.resize((250, 250), Image.Resampling.LANCZOS)
        panel.alpha_composite(picture, (index * 250, 0))
    return panel


if __name__ == '__main__':
    source = Path(__file__).resolve().parents[1]
    render(source).save(source / 'assets/q-pen-panel.png')
