"""Place separately reviewed object art into the exact, declared cabinets."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).parent


def compose(names):
    board = Image.new('RGB',(560,330),'#fff2d9')
    draw = ImageDraw.Draw(board)
    for index, objects in enumerate(names):
        left=12+index*180
        draw.rounded_rectangle((left,12,left+176,319),radius=12,outline='#264b41',width=4)
        for row,key in enumerate(objects):
            with Image.open(ROOT/'assets'/f'{key}.png') as source:
                image = ImageOps.contain(source.convert('RGB'),(142,119),Image.Resampling.LANCZOS)
            board.paste(image,(left+88-image.width//2,26+row*149+(119-image.height)//2))
    return board


if __name__ == '__main__':
    for name, objects in json.loads((ROOT/'cabinet-layouts.json').read_bytes()).items():
        compose(objects).save(ROOT/'assets'/f'{name}.png',optimize=True)
