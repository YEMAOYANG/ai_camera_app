"""Crop the retained classroom and transparent sprite sheets."""
import argparse
from pathlib import Path
from PIL import Image

def photos(source, output):
    image=Image.open(source/'imagegen-classroom-first.png').convert('RGB')
    w,h=image.size
    for name,box in [('classroom-opening',(.018,.010,.486,.985)),('corridor',(.518,.010,.983,.985))]:
        tile=image.crop(tuple(round(v*s) for v,s in zip(box,(w,h,w,h))))
        tile.thumbnail((730,730));tile.save(output/f'{name}.png')
    sheet=Image.open(source/'imagegen-characters-first.png').convert('RGBA')
    w,h=sheet.size
    for i,name in enumerate(('robot','robot-action','rover','rover-action')):
        x,y=i%2,i//2
        tile=sheet.crop((x*w//2,y*h//2,(x+1)*w//2,(y+1)*h//2))
        alpha=tile.getchannel('A').point(lambda v:0 if v<55 else v)
        tile.putalpha(alpha)
        tile=tile.crop(alpha.getbbox())
        tile.thumbnail((252,252))
        tile.save(output/f'{name}.png')
    im=Image.new('RGBA',(110,110))
    from PIL import ImageDraw
    draw=ImageDraw.Draw(im)
    draw.rounded_rectangle((12,17,98,94),14,fill='#edc690',outline='#245e56',width=7)
    im.save(output/'seat.png')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path);parser.add_argument('output',type=Path)
    args=parser.parse_args();photos(args.source,args.output)
