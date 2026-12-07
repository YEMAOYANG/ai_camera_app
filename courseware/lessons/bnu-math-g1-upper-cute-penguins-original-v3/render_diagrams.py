"""Crop the approved contact sheets and draw all exact lesson quantities."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

COLORS = ('#fbf4e3', '#315e59', '#bf5529')
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def frame(size=(1000, 460)):
    image = Image.new('RGB', size, COLORS[0])
    return image, ImageDraw.Draw(image)


def count_row(canvas, sprite, n, x, y, step, size, slots=False):
    image, draw = canvas
    for index in range(n):
        left = x + index * step
        if slots:
            draw.rounded_rectangle((left, y, left + size, y + size), 9, outline=COLORS[1], width=4)
        else:
            art = sprite.resize((size, size))
            image.paste(art, (left, y), art)


def number(draw, x, y, value, size=57):
    draw.text((x, y), str(value), font=ImageFont.truetype(FONT, size), fill=COLORS[1], anchor='mm')


def setup_sprites(boards, dest):
    sheet = Image.open(boards / 'imagegen-sprites-first.png').convert('RGBA')
    names = ('penguin','fish','cart','boat','boat-blow','block','seal','mug','toy-car')
    crops = [(142,55,426,370),(570,87,935,349),(1061,62,1464,366),
             (102,400,474,652),(565,397,951,654),(1047,424,1457,629),
             (62,690,480,985),(604,691,949,983),(1026,690,1470,982)]
    result = {}
    for name, rect in zip(names, crops):
        source = sheet.crop(rect)
        alpha = source.getchannel('A').point(lambda x: max(0,min(255,(x-38)*255//184)))
        source.putalpha(alpha)
        source = source.crop(alpha.getbbox())
        source.thumbnail((188,188))
        art = Image.new('RGBA',(192,192))
        art.alpha_composite(source,((192-source.width)//2,(192-source.height)//2))
        art.save(dest / f'{name}.png')
        result[name] = art
    return result


def story(dest, sprites, ice):
    panel = ice.crop((15,58,492,959))
    mountain = ice.crop((533,232,1006,700))
    mountain.putalpha(mountain.convert('L').point(lambda x: 0 if x > 229 else 255))
    for stage in range(1,5):
        scene = frame()
        image, draw = scene
        for index,(n,label) in enumerate(zip((8,8,5,2),('1','2','3','4'))):
            if index >= stage:
                break
            x, y = 30 + (index%2)*487, 12 + (index//2)*225
            bg = panel.crop((0,300,477,680)).resize((452,194))
            image.paste(bg,(x,y))
            number(draw,x+24,y+22,label,23)
            if index == 1:
                count_row(scene,sprites['penguin'],7,x+13,y+103,39,43)
                count_row(scene,sprites['penguin'],1,x+305,y+103,39,43)
            else:
                count_row(scene,sprites['penguin'],n,x+12,y+103,41,43)
            art = mountain.resize((108,108))
            image.paste(art,(x+343,y+62),art)
            if index == 3:
                number(draw,x+397,y+116,'?',62)
        image.save(dest/f'story-{stage}.png')


def counters(dest, sprites):
    for key, revealed in [('split',False),('split-result',True),('fill',False),('fill-result',True)]:
        canvas = frame()
        image, draw = canvas
        for col in range(8):
            x = 82 + col*107
            if key.startswith('split'):
                if not revealed or col >= 2:
                    lift = 58 if revealed and col >= 2 else 0
                    draw.ellipse((x,105+lift,x+77,182+lift),fill=COLORS[1])
                else:
                    draw.ellipse((x,105,x+77,182),fill=COLORS[2])
            else:
                points = ((x,182),(x+39,104),(x+77,182))
                if col < 2 or revealed:
                    draw.polygon(points,fill=COLORS[2] if col<2 else COLORS[1])
                else:
                    draw.line((*points,points[0]),fill=COLORS[1],width=5)
        draw.line((280,83,280,211), fill=COLORS[1], width=7)
        number(draw,183,251,2)
        number(draw,598,251,6 if revealed else '?')
        if revealed:
            number(draw,500,375,'8 - 2 = 6' if key.startswith('split') else '2 + 6 = 8')
        image.save(dest/f'{key}.png')
    for key, values, reveal in [('changes',(8,5,2),False),('changes-result',(8,5,2),True),('quiz-changes',(9,6,4),False)]:
        canvas = frame()
        image, draw = canvas
        for i,n in enumerate(values):
            y = 12 + i*139
            count_row(canvas,sprites['penguin'] if key.startswith('changes') else sprites['seal'],n,100,y,83,81)
            number(draw,49,y+38,n,44)
            if key == 'quiz-changes':
                draw.polygon(((856,y+81),(915,y+7),(979,y+81)), fill='#779c91', outline=COLORS[1])
        if reveal:
            number(draw,825,105,'8 - 5 = 3',36)
            number(draw,825,254,'5 - 2 = 3',36)
            number(draw,825,406,'3 + 3 = 6',36)
        image.save(dest/f'{key}.png')
    for key,sprite,total,seen in [('family','block',6,4),('quiz-mug','mug',6,3),('quiz-seal','seal',7,3),('quiz-cars','toy-car',7,6)]:
        canvas = frame()
        image, draw = canvas
        number(draw,62,124,total)
        count_row(canvas,sprites[sprite],total,115,48,115,102,key=='quiz-cars')
        if key == 'quiz-cars':
            count_row(canvas,sprites[sprite],seen,120,53,115,90)
        else:
            count_row(canvas,sprites[sprite],seen,115,244,115,102)
            if key == 'quiz-seal':
                draw.polygon(((627,392),(748,216),(894,392)),fill='#64a0a5',outline=COLORS[1])
                number(draw,753,337,'?',79)
            else:
                draw.rounded_rectangle((627,221,894,392),16,fill='#64a0a5',outline=COLORS[1],width=6)
                if key == 'quiz-mug':
                    for x in range(642,894,24):
                        draw.line((x,229,x,382),fill='#b2d2cf',width=3)
                number(draw,749,310,'?',79)
        image.save(dest/f'{key}.png')
    canvas = frame()
    image, draw = canvas
    count_row(canvas, sprites['block'], 4, 54, 143, 124, 106)
    draw.rounded_rectangle((578,101,953,303),16,outline=COLORS[1],width=6)
    count_row(canvas, sprites['block'], 2, 624, 143, 139, 106)
    image.save(dest/'family-result.png')
    for subject, amounts in [('penguin',range(1,9)),('mug',(2,3,4)),('toy-car',(1,2,3)),('seal',(4,5,6))]:
        for n in amounts:
            compact = subject == 'penguin'
            canvas = frame((420,280))
            image, draw = canvas
            size = 82 if compact else 92
            columns = min(n,4)
            count_row(canvas,sprites[subject],columns,(420-columns*size)//2,45 if n>4 else 92,size,size)
            if n>4:
                count_row(canvas,sprites[subject],n-4,(420-(n-4)*size)//2,142,size,size)
            image.save(dest/f'{subject}-group-{n}.png')
    for mark, section in [('front',0),('behind',1),('all',2)]:
        canvas = frame((420,280))
        image, draw = canvas
        count_row(canvas,sprites['seal'],3,18,95,55,56)
        draw.polygon(((191,217),(270,59),(392,217)),fill='#64a0a5',outline=COLORS[1])
        if section==2:
            draw.rounded_rectangle((7,48,410,233),15,outline=COLORS[2],width=8)
        number(draw,(94,271,207)[section],(195,170,42)[section],'?',69)
        image.save(dest/f'where-{mark}.png')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('boards',type=Path)
    parser.add_argument('dest',type=Path)
    args=parser.parse_args()
    args.dest.mkdir(parents=True,exist_ok=True)
    sprites=setup_sprites(args.boards,args.dest)
    ice=Image.open(args.boards/'imagegen-ice-first.png').convert('RGB')
    ice.crop((15,58,492,959)).resize((477,901)).save(args.dest/'snow.png')
    ice.crop((1040,58,1519,959)).resize((479,901)).save(args.dest/'bay.png')
    story(args.dest,sprites,ice)
    counters(args.dest,sprites)
    Image.new('RGBA', (4, 4)).save(args.dest / 'retained-board-token.png')

if __name__=='__main__':
    main()
