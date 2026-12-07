"""Rebuild the small raster cutouts from the three preserved ImageGen boards."""
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ART = Path(__file__).resolve().parent
ASSETS = ART.parent / 'assets'


def cut(image, rect, chroma=None):
    factor = image.width / 800
    piece = image.crop(tuple(round(point * factor) for point in rect)).convert('RGBA')
    if chroma is None:
        return piece
    rgb = piece.convert('RGB')
    color = ImageChops.subtract(rgb.getchannel('R'), rgb.getchannel('B'))
    colored = color.point(lambda value: 255 if value > chroma else 0)
    darker = rgb.getchannel('R').point(lambda value: 255 if value < 214 else 0)
    alpha = ImageChops.lighter(colored,darker).filter(ImageFilter.MedianFilter(5))
    alpha = alpha.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(.8))
    piece.putalpha(alpha)
    return piece.crop(alpha.getbbox())


def export_all(board, items):
    with Image.open(ART/'originals'/f'{board}.png') as image:
        for name, box, chroma in items:
            asset = cut(image,box,chroma)
            edge = 330 if name.startswith('prop-') else 680
            asset.thumbnail((edge,edge),Image.Resampling.LANCZOS)
            asset.save(ASSETS/f'{name}.png', optimize=True)


def main():
    ASSETS.mkdir(exist_ok=True)
    export_all('taking-bus-backgrounds', [
        ('street',(8,7,393,259),None),('building',(405,7,793,259),None),
        ('rehearsal',(7,272,393,525),None),('craft',(405,272,793,525),None),
    ])
    export_all('taking-bus-game-art', [
        ('maze-stage',(8,8,394,358),None),('beat-stage',(406,8,792,358),None),
        ('prop-shuttle',(22,427,381,650),82),('prop-beat-ball',(481,427,709,645),78),
    ])
    export_all('taking-bus-countable-props', [
        ('prop-child-one',(12,11,190,193),78),('prop-child-two',(208,11,394,193),78),
        ('prop-book',(428,41,575,175),80),('prop-fruit',(625,35,778,174),84),
        ('prop-shell',(26,231,180,368),64),('prop-flower',(236,208,367,390),69),
        ('prop-checker',(437,245,562,349),84),('prop-vase',(621,228,773,384),None),
    ])


if __name__ == '__main__':
    main()
