"""Render exact-count lesson diagrams from data and a registered imagegen unit.

Countable objects are laid out by code. The source plan is retained with each
lesson; outputs never depend on an image model's counting or geometry.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

INK = '#244c3d'
ORANGE = '#c66b38'
CREAM = '#fff8e9'


def _font(size):
    for file in ['/System/Library/Fonts/PingFang.ttc', '/System/Library/Fonts/Supplemental/Arial.ttf']:
        if Path(file).exists():
            return ImageFont.truetype(file, size)
    return ImageFont.load_default()


def validate(plan):
    if plan.get('kind') not in {'groups', 'ten-sequence', 'branch', 'numberline', 'houses', 'fixed', 'boxes'}:
        raise ValueError('Unknown diagram type')
    for key in ['left', 'right', 'moved', 'total', 'start', 'first', 'second', 'fixed', 'other', 'change']:
        if key in plan and (type(plan[key]) is not int or not 0 <= plan[key] <= 20):
            raise ValueError('Invalid exact quantity: ' + key)
    if plan['kind'] == 'ten-sequence' and not 0 <= plan['moved'] <= plan['right']:
        raise ValueError('Movement must preserve both groups')
    if plan['kind'] == 'branch' and (plan['first'] + plan['second'] != plan['right']):
        raise ValueError('A split must preserve the second group')


def render(plan, unit, house=None):
    validate(plan)
    canvas = Image.new('RGB', (1200, 700), CREAM)
    draw = ImageDraw.Draw(canvas)
    rabbit = Image.open(unit).convert('RGBA')

    def label(x, y, value, size=60, color=INK, anchor='mm'):
        draw.text((x, y), str(value), font=_font(size), fill=color, anchor=anchor)

    def group(n, region, *, frame=False, color=INK, number=True):
        x, y, w, h = region
        draw.rounded_rectangle((x, y, x+w, y+h), radius=22, fill='#f3efd9', outline=color, width=3)
        columns = 5 if frame else min(5, max(1, n))
        rows = 2 if frame else max(1, (n + columns - 1) // columns)
        cell_w, cell_h = (w-24)/columns, (h-30)/rows
        for i in range(10 if frame else n):
            cx = x+12 + (i % columns + .5)*cell_w
            cy = y+15 + (i // columns + .5)*cell_h
            if frame:
                draw.rounded_rectangle((cx-cell_w*.46, cy-cell_h*.46, cx+cell_w*.46, cy+cell_h*.46), radius=10, outline='#a9b8a0', width=2)
            if i < n:
                image = rabbit.copy(); image.thumbnail((int(cell_w*.78), int(cell_h*.88)), Image.Resampling.LANCZOS)
                canvas.paste(image, (int(cx-image.width/2), int(cy-image.height/2)), image)
        if number:
            label(x+w/2, y+h+42, n, 68, color)

    def arrow(x1, y1, x2, y2, color=ORANGE, width=8):
        draw.line((x1,y1,x2,y2), fill=color, width=width)
        if x2 >= x1: draw.polygon([(x2,y2),(x2-22,y2-14),(x2-22,y2+14)], fill=color)
        else: draw.polygon([(x2,y2),(x2+22,y2-14),(x2+22,y2+14)], fill=color)

    kind = plan['kind']
    if kind == 'groups':
        group(plan['left'], (40,130,480,390), frame=plan.get('frame',False))
        group(plan['right'], (680,130,480,390), color=ORANGE)
        label(600,330,'+',94)
        if plan.get('equation',True): label(600,625,f"{plan['left']} + {plan['right']} = {plan['left']+plan['right']}",76)
    elif kind == 'ten-sequence':
        left,right,moved=plan['left'],plan['right'],plan['moved']
        group(left,(30,20,510,215),frame=True,number=False)
        group(right,(680,20,490,215),color=ORANGE,number=False)
        label(600,118,'+',70)
        arrow(850,280,400,280);label(625,270,moved,58)
        group(left+moved,(30,330,510,215),frame=True,number=False)
        group(right-moved,(680,330,490,215),color=ORANGE,number=False)
        label(600,435,'+',70)
        label(600,625,f"{left+moved} + {right-moved} = {left+right}",78)
    elif kind == 'branch':
        left,right,a,b=plan['left'],plan['right'],plan['first'],plan['second']
        label(340,100,left,100);label(540,100,'+',90);label(780,100,right,100)
        draw.line((780,165,665,280),fill=ORANGE,width=8);draw.line((780,165,925,280),fill=ORANGE,width=8)
        label(660,335,a,98,ORANGE);label(930,335,b,98,ORANGE)
        draw.line((340,170,340,420,660,420,660,385),fill=INK,width=9)
        label(490,480,left+a,100)
        label(600,620,f"{left+a} + {b} = {left+right}",78)
    elif kind == 'numberline':
        start,first,second=plan['start'],plan['first'],plan['second']
        low=max(0,start-2);high=max(16,start+first+second+2)
        x=lambda n:70+(n-low)/(high-low)*1060
        draw.line((60,455,1150,455),fill=INK,width=5)
        for n in range(low,high+1):
            draw.line((x(n),440,x(n),473),fill=INK,width=4)
            label(x(n),520,n,48,ORANGE if n in (start,start+first,start+first+second) else INK)
        for a,b,h,c in [(start,start+first,245,INK),(start+first,start+first+second,325,ORANGE)]:
            draw.arc((x(a),h,x(b),910-h),180,360,fill=c,width=8)
            arrow(x(b)-25,432,x(b),455,c)
            label((x(a)+x(b))/2,h-40,'+'+str(b-a),78,c)
        label(600,100,f"{start} + {first+second}",84)
        label(600,635,f"{start} → {start+first} → {start+first+second}",68)
    elif kind == 'houses':
        total=plan['total']; a=plan.get('left',1)
        group(a,(40,140,480,390));group(total-a,(680,140,480,390),color=ORANGE)
        if house:
            hm=Image.open(house).convert('RGBA');hm.thumbnail((150,125));canvas.paste(hm,(200,5),hm);canvas.paste(hm,(835,5),hm)
        label(600,330,'+',90);label(600,625,f'{a} + {total-a} = {total}',76)
    elif kind == 'fixed':
        fixed,other,change=plan['fixed'],plan['other'],plan['change']
        group(fixed,(30,20,430,215),number=False);group(other,(710,20,450,215),color=ORANGE,number=False)
        group(fixed,(30,330,430,215),number=False);group(other+change,(710,330,450,215),color=ORANGE,number=False)
        label(585,125,f'{fixed+other}',92);label(585,440,f'{fixed+other+change}',92,ORANGE)
        label(250,625,fixed,64);label(930,625,f'{other} → {other+change}',64,ORANGE)
        label(585,625,'+'+str(change),58,ORANGE)
    else:
        boxes=plan['boxes']
        if len(boxes)!=3 or any(type(n)is not int or not 0<n<=20 for n in boxes):raise ValueError('Three positive exact boxes required')
        for i,n in enumerate(boxes):group(n,(25+i*400,160,350,355),color=INK if i%2==0 else ORANGE)
        label(600,80,plan['total'],100)
    return canvas


def run(lesson):
    root=Path(lesson);plans=json.loads((root/'diagram-plan.json').read_text());manifest={}
    for key,plan in plans.items():
        if not key.replace('-','').isalnum():raise ValueError('Invalid diagram key')
        unit=plan.get('unit','rabbit')
        if not unit.replace('-','').isalnum():raise ValueError('Invalid registered unit asset')
        out=root/'assets'/(key+'.png');image=render(plan,root/'assets'/(unit+'.png'),root/'assets/house.png')
        image.save(out,optimize=True);manifest[key]={'file':'assets/'+out.name,'sha256':sha256(out.read_bytes()).hexdigest(),'plan':plan}
    (root/'diagram-provenance.json').write_text(json.dumps({'rendererSha256':sha256(Path(__file__).read_bytes()).hexdigest(),'diagrams':manifest},ensure_ascii=False,indent=2)+'\n')
    return manifest


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--lesson',required=True)
    print('Rendered',len(run(parser.parse_args().lesson)),'exact-count diagrams')
