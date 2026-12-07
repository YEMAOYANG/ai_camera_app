"""Temporary draft pictograms. The formal subject artwork has its own asset plan."""
from pathlib import Path
from PIL import Image, ImageDraw

ASSETS = Path(__file__).with_name('assets')
INK = '#264b41'
PAPER = '#fff2d9'
ORANGE = '#dc7c45'
BLUE = '#50849a'
GREEN = '#739372'


def icon(key):
    image = Image.new('RGB', (280, 200), PAPER)
    d = ImageDraw.Draw(image)
    if key == 'book':
        d.rounded_rectangle((68,36,210,162),radius=11,fill=BLUE,outline=INK,width=5)
        d.line((92,43,92,155),fill=INK,width=5)
        d.line((107,141,196,141),fill='#f2e9d7',width=6)
    elif key == 'pencil':
        d.polygon(((68,132),(176,47),(197,70),(91,154),(60,154)),fill=ORANGE,outline=INK,width=5)
        d.line((73,134,91,154),fill=INK,width=4)
    elif key == 'shirt':
        d.polygon(((116,48),(100,48),(55,81),(80,119),(100,108),(100,160),(178,160),
                   (178,108),(199,119),(225,81),(181,48),(165,48),(151,67),(128,67)),fill=GREEN,outline=INK,width=5)
    elif key == 'hat':
        d.pieslice((69,44,201,167),180,360,fill=ORANGE,outline=INK,width=5)
        d.ellipse((95,94,232,115),fill=ORANGE,outline=INK,width=4)
    elif key == 'ball':
        d.ellipse((78,36,202,160),fill=ORANGE,outline=INK,width=5)
        d.arc((92,36,185,160),70,290,fill=INK,width=5)
        d.line((79,98,200,98),fill=INK,width=5)
    elif key == 'car':
        d.rounded_rectangle((50,93,226,144),radius=19,fill=BLUE,outline=INK,width=5)
        d.polygon(((89,93),(111,63),(168,63),(196,93)),fill=GREEN,outline=INK,width=4)
        for x in (80,181):d.ellipse((x,127,x+29,157),fill=INK)
    elif key == 'sparrow':
        d.ellipse((87,74,187,126),fill=BLUE)
        d.ellipse((158,57,194,88),fill=BLUE)
        d.polygon(((186,68),(209,76),(187,83)),fill=ORANGE)
        d.polygon(((134,102),(164,32),(109,58)),fill=GREEN)
        d.polygon(((102,98),(53,79),(88,121)),fill=BLUE)
        d.ellipse((180,66,184,70),fill=INK)
    elif key == 'butterfly':
        for x in (56,138):
            d.ellipse((x,49,x+84,119),fill=ORANGE,outline=INK,width=3)
            d.ellipse((x+12,91,x+70,148),fill=BLUE,outline=INK,width=3)
        d.rounded_rectangle((134,66,147,149),radius=6,fill=INK)
        d.line((132,48,138,70,149,47),fill=INK,width=3)
    elif key == 'rabbit':
        d.ellipse((65,99,166,152),fill=GREEN)
        d.ellipse((147,69,195,119),fill=GREEN)
        d.ellipse((146,25,166,84),fill=GREEN)
        d.ellipse((169,18,189,86),fill=GREEN)
        d.ellipse((182,83,187,88),fill=INK)
        d.ellipse((58,96,78,116),fill=BLUE)
    elif key == 'turtle':
        d.pieslice((76,57,184,142),180,360,fill=GREEN,outline=INK,width=5)
        d.ellipse((172,94,209,118),fill=GREEN,outline=INK,width=4)
        for x in (94,150):d.ellipse((x,99,x+27,121),fill=GREEN,outline=INK,width=3)
        d.ellipse((195,100,199,104),fill=INK)
    else:raise ValueError(key)
    return image


def board(name, slots):
    image = Image.new('RGB',(560,330),PAPER)
    d = ImageDraw.Draw(image)
    for index,keys in enumerate(slots):
        x = 12+index*180
        d.rounded_rectangle((x,12,x+176,319),radius=12,outline=INK,width=4)
        for n,key in enumerate(keys):
            image.paste(icon(key).resize((135,96)),(x+21,42+n*142))
    image.save(ASSETS/(name+'.png'))


if __name__=='__main__':
    keys=('book','pencil','shirt','hat','ball','car','sparrow','butterfly','rabbit','turtle')
    for key in keys:icon(key).save(ASSETS/(key+'.png'))
    board('groups-right',[['book','pencil'],['shirt','hat'],['ball','car']])
    board('groups-wrong',[['book','hat'],['shirt','pencil'],['ball','car']])
