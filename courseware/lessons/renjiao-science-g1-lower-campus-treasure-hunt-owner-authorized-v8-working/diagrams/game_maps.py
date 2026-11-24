"""Render this lesson's practice maps from the exact playable map arrays."""
import re
from pathlib import Path
from PIL import Image, ImageDraw
from render import stamp, compass, arrow, circle, PAPER, MINT, RUST, GREEN

ROOT = Path(__file__).resolve().parents[1]
ICONS = {'A':'blue-bucket','B':'plum-drum','C':'ochre-bench','D':'wind-chime',
         'F':'treasure-tin','G':'notice-board','H':'wood-palette'}
STARTS = ['pot-plant','blue-book','ochre-bench']
KEYS = ['game-map-one','game-map-two','game-map-three']

def layouts():
    source = (ROOT/'pages/draw-then-drive.js').read_text()
    result = []
    for rows, route in re.findall(r'map:\[(.*?)\],route:\[(.*?)\]', source, re.S):
        grid = re.findall(r"'([#.A-Z]+)'", rows)
        stops = re.findall(r"'([A-Z])'", route) + ['E']
        positions = {char:(x,y) for y,row in enumerate(grid) for x,char in enumerate(row)
                     if char not in '#.'}
        result.append((grid, positions, ['S']+stops))
    assert len(result) == 3
    return result

def render(index):
    grid, positions, route = layouts()[index]
    im = Image.new('RGBA',(760,500),PAPER)
    draw = ImageDraw.Draw(im)
    compass(draw,(60,85),37,letter_size=24)
    cells = [(x,y) for y,row in enumerate(grid) for x,char in enumerate(row) if char!='#']
    lowx, highx = min(x for x,y in cells), max(x for x,y in cells)
    lowy, highy = min(y for x,y in cells), max(y for x,y in cells)
    scale = min(600/(highx-lowx+1),390/(highy-lowy+1))
    def xy(point):
        return (130+(point[0]-lowx+.5)*scale,55+(point[1]-lowy+.5)*scale)
    for point in cells:
        x,y=xy(point);half=scale*.47
        draw.rounded_rectangle((x-half,y-half,x+half,y+half),radius=8,fill=MINT,outline=GREEN,width=2)
    for a,b in zip(route,route[1:]):
        x,y=xy(positions[a]);xx,yy=xy(positions[b]);dx,dy=xx-x,yy-y
        arrow(draw,(x+dx*.13,y+dy*.13),(xx-dx*.13,yy-dy*.13),RUST,6)
    for char,point in positions.items():
        x,y=xy(point)
        if char=='E':
            stamp(im,'campus-flag',(x,y),(int(scale*.72),int(scale*.72)))
        else:
            key=STARTS[index] if char=='S' else ICONS[char]
            stamp(im,key,(x,y),(int(scale*.72),int(scale*.72)))
        if char=='S':circle(draw,(x,y),scale*.44,None,RUST,5)
    return im

if __name__ == '__main__':
    for index,key in enumerate(KEYS):render(index).save(ROOT/'assets'/f'{key}.png')
