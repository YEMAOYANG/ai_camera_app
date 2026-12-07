"""Large, exact target glyphs; the adjacent story pictures remain unchanged."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

GROUPS = ('只处找', '喝着许', '石法放', '进出高')
FONT = '/System/Library/Fonts/Hiragino Sans GB.ttc'

def render(chars):
    image = Image.new('RGB', (960, 360), '#fff6e5')
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(FONT, 258)
    for index, char in enumerate(chars):
        x = index * 320
        draw.rounded_rectangle((x+8, 8, x+312, 352), 22, outline='#3f6158', width=5)
        draw.text((x+160, 172), char, font=font, fill='#213d37', anchor='mm')
    return image

if __name__ == '__main__':
    assets = Path(__file__).with_name('assets')
    for number, chars in enumerate(GROUPS, 1):
        render(chars).save(assets / f'recognition-{number}.png', optimize=True)
