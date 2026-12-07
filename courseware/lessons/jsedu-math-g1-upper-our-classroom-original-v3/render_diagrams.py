"""Render the original classroom diagrams and quiz assets."""
import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw


PAPER = '#f9efdb'
INK = '#215a53'
GOLD = '#e4ac57'
PALE = '#efd2aa'
TEAL = '#538477'
BLUE = '#5c82a9'
RED = '#a44947'


def arrow(draw, points, color=INK, width=15):
    draw.line(points, fill=color, width=width, joint='curve')
    x, y = points[-1]
    u, v = points[-2]
    distance = math.hypot(x-u, y-v)
    dx, dy = (x-u)/distance, (y-v)/distance
    length = width * 2.3
    wing = width * 1.35
    draw.polygon([(x,y), (x-length*dx-wing*dy,y-length*dy+wing*dx),
                  (x-length*dx+wing*dy,y-length*dy-wing*dx)], fill=color)


def symbol(draw, name, center, size):
    x,y=center
    r=size/2
    shade={'frame':TEAL,'speaker':RED,'bag':GOLD,'card':BLUE,'drawing':TEAL,
           'cup':BLUE,'shelf':TEAL,'desk':PALE,'stool':GOLD,'basket':GOLD,
           'chair':TEAL,'cabinet':TEAL,'model':RED,'toy':RED}.get(name,INK)
    rect=(x-r,y-r,x+r,y+r)
    if name=='window':
        draw.rounded_rectangle(rect,8,fill='#d7edf0',outline=INK,width=6)
        draw.line([(x,y-r),(x,y+r)],fill=INK,width=5)
        draw.line([(x-r,y),(x+r,y)],fill=INK,width=5)
    elif name=='door':
        draw.rounded_rectangle((x-r*.62,y-r,x+r*.62,y+r),8,fill=GOLD,outline=INK,width=6)
        draw.ellipse((x+r*.17,y-r*.06,x+r*.34,y+r*.12),fill=INK)
    elif name in ('duck','fox','cat'):
        ears={'duck':GOLD,'fox':RED,'cat':BLUE}[name]
        draw.ellipse((x-r*.75,y-r*.47,x+r*.75,y+r*.84),fill=ears)
        if name=='duck':
            draw.polygon([(x+r*.5,y),(x+r,y+r*.18),(x+r*.60,y+r*.38)],fill=RED)
        else:
            for side in (-1,1):
                draw.polygon([(x+side*r*.65,y-r*.94),(x+side*r*.34,y-r*.41),(x+side*r*.79,y)],fill=ears)
        draw.ellipse((x-r*.22,y-r*.08,x-r*.07,y+r*.07),fill=INK)
    elif name=='clock':
        draw.ellipse(rect, fill='#fff8e8', outline=INK, width=6)
        draw.line([(x,y-r*.52),(x,y),(x+r*.43,y+r*.16)], fill=INK,width=6)
    elif name in ('lamp','plant'):
        if name=='lamp':
            draw.polygon([(x-r*.5,y-r),(x+r*.5,y-r),(x+r*.85,y),(x-r*.85,y)],fill=GOLD)
            draw.line([(x,y),(x,y+r*.7)],fill=INK,width=6)
            draw.line([(x-r*.5,y+r*.7),(x+r*.5,y+r*.7)],fill=INK,width=6)
        else:
            draw.ellipse((x-r*.72,y-r,x+r*.72,y+r*.04),fill=TEAL)
            draw.polygon([(x-r*.62,y),(x+r*.62,y),(x+r*.42,y+r),(x-r*.42,y+r)],fill=PALE)
    elif name=='shelf':
        draw.rounded_rectangle(rect,8,fill=PALE,outline=INK,width=6)
        draw.line((x-r*.88,y+r*.21,x+r*.88,y+r*.21),fill=INK,width=5)
        for xx,yy,shade in ((-.53,-.83,RED),(-.19,-.58,BLUE),(.22,-.75,TEAL)):
            draw.rounded_rectangle((x+r*xx,y+r*yy,x+r*(xx+.20),y+r*.13),3,fill=shade)
    elif name=='stool':
        draw.line((x-r*.58,y-r*.12,x-r*.78,y+r*.82),fill=INK,width=11)
        draw.line((x+r*.58,y-r*.12,x+r*.78,y+r*.82),fill=INK,width=11)
        draw.line((x-r*.70,y+r*.48,x+r*.70,y+r*.48),fill=INK,width=8)
        draw.rounded_rectangle((x-r*.97,y-r*.50,x+r*.97,y-r*.13),8,fill=GOLD,outline=INK,width=4)
    elif name=='desk':
        draw.line((x-r*.94,y-r*.28,x-r*.94,y+r*.78),fill=INK,width=11)
        draw.line((x+r*.94,y-r*.28,x+r*.94,y+r*.78),fill=INK,width=11)
        draw.rounded_rectangle((x-r*1.40,y-r*.58,x+r*1.40,y-r*.27),7,fill=PALE,outline=INK,width=4)
        draw.rounded_rectangle((x+r*.17,y-r*.24,x+r*.77,y+r*.29),5,fill=GOLD,outline=INK,width=4)
        draw.line((x+r*.37,y+r*.02,x+r*.59,y+r*.02),fill=INK,width=5)
    elif name=='model':
        draw.polygon([(x-r*.88,y-r*.10),(x+r*.7,y-r*.13),(x+r*.99,y),
                      (x+r*.7,y+r*.13),(x-r*.86,y+r*.11)],fill=RED)
        draw.polygon([(x-r*.23,y),(x-r*.55,y-r*.62),(x-r*.19,y-r*.63),
                      (x+r*.43,y),(x-r*.14,y+r*.46),(x-r*.49,y+r*.46)],fill=RED)
        draw.polygon([(x-r*.71,y),(x-r*.93,y-r*.34),(x-r*.69,y-r*.34),(x-r*.51,y)],fill=RED)
        draw.line((x,y+r*.44,x,y+r*.48),fill=INK,width=7)
        draw.line((x-r*.3,y+r*.50,x+r*.33,y+r*.50),fill=INK,width=7)
    elif name=='basket':
        draw.arc((x-r*.64,y-r*.96,x+r*.64,y+r*.72),180,360,fill=INK,width=9)
        draw.polygon([(x-r*.95,y-r*.08),(x+r*.95,y-r*.08),(x+r*.66,y+r*.77),(x-r*.66,y+r*.77)],
                     fill=GOLD,outline=INK,width=5)
        for yy in (y+r*.20,y+r*.48):
            draw.line((x-r*.63,yy,x+r*.63,yy),fill=INK,width=4)
        for xx in (x-r*.33,x+r*.33):
            draw.line((xx,y+r*.05,xx,y+r*.66),fill=INK,width=4)
    elif name=='toy':
        draw.rounded_rectangle((x-r*.94,y-r*.04,x+r*.94,y+r*.50),13,fill=RED,outline=INK,width=4)
        draw.polygon([(x-r*.64,y),(x-r*.38,y-r*.52),(x+r*.42,y-r*.52),(x+r*.69,y)],fill=RED,outline=INK)
        draw.polygon([(x-r*.31,y-r*.43),(x+r*.32,y-r*.43),(x+r*.48,y-r*.12),(x-r*.49,y-r*.12)],fill=PAPER)
        for xx in (x-r*.57,x+r*.57):draw.ellipse((xx-r*.23,y+r*.33,xx+r*.23,y+r*.80),fill=INK)
    elif name=='flag':
        draw.line((x-r*.43,y-r*.83,x-r*.43,y+r*.81),fill=INK,width=7)
        draw.polygon([(x-r*.39,y-r*.75),(x+r*.65,y-r*.43),(x-r*.39,y-r*.06)],fill=RED)
    elif name=='paper':
        draw.polygon([(x,y-r),(x+r,y),(x,y+r),(x-r,y)],fill=RED)
    elif name=='board':
        draw.rounded_rectangle((x-r*1.5,y-r*.63,x+r*1.5,y+r*.63),9,fill=INK)
    else:
        draw.rounded_rectangle(rect, max(5,int(r*.19)),fill=shade,outline=INK,width=4)
        if name in ('card','drawing','frame','shelf','cabinet'):
            draw.line([(x-r*.65,y+r*.51),(x+r*.6,y+r*.51)],fill='#fff7e4',width=5)
            draw.line([(x-r*.65,y-r*.38),(x+r*.6,y-r*.38)],fill='#fff7e4',width=5)
        if name=='bag':
            draw.arc((x-r*.48,y-r*1.17,x+r*.48,y-r*.38),180,360,fill=INK,width=6)
        if name=='speaker':
            draw.ellipse((x-r*.43,y-r*.58,x+r*.43,y+r*.28),fill='#fff7e4')
        if name=='cup':
            draw.arc((x,y-r*.7,x+r*1.27,y+r*.64),-98,88,fill=INK,width=max(4,int(r*.15)))


def person(draw, center, ahead, clothes=TEAL, right_hand=False):
    x,y=center
    draw.ellipse((x-22,y-48,x+22,y-8), fill=GOLD,outline=INK,width=4)
    if ahead>0:
        for eye in (x-8,x+8): draw.ellipse((eye-2,y-34,eye+3,y-29),fill=INK)
    draw.rounded_rectangle((x-27,y-7,x+27,y+44),14,fill=clothes)
    draw.line([(x-26,y+12),(x-57,y+6)],fill=clothes,width=11)
    draw.line([(x+26,y+12),(x+57,y+6)],fill=clothes,width=11)
    if right_hand:
        side = 1 if ahead<0 else -1
        hand=x+side*57
        draw.ellipse((hand-10,y-4,hand+10,y+16),fill=RED,outline=PAPER,width=3)
    if ahead:
        arrow(draw,[(x,y+61),(x,y+61+ahead*42)],color=INK,width=8)


def canvas():
    image=Image.new('RGB',(1000,460),PAPER)
    return image,ImageDraw.Draw(image)


def panel(draw, x0=50, x1=950, y0=30, y1=430):
    draw.rounded_rectangle((x0,y0,x1,y1),24,outline=INK,width=6)


def positions(draw, values, xs, ys, size=81):
    for name,(x,y) in values.items():
        symbol(draw,name,(xs[x],ys[y]),size)


def render(out):
    files={}
    def save(name,image):
        path=out/(name+'.png')
        image.save(path)
        files[name]=path.name

    im,d=canvas(); panel(d,135,865,37,423)
    d.line((165,55,835,55),fill=INK,width=15)
    d.line((165,404,835,404),fill=TEAL,width=15)
    d.line((150,105,150,360),fill=BLUE,width=12)
    d.line((850,105,850,360),fill=RED,width=12)
    symbol(d,'board',(500,91),84); symbol(d,'frame',(500,368),50)
    symbol(d,'window',(199,228),64); symbol(d,'door',(806,228),60)
    for xx in (350,650):
        d.rounded_rectangle((xx-46,194,xx+46,228),8,fill=PALE,outline=INK,width=4)
    person(d,(500,244),-1, right_hand=True)
    save('room-map',im)

    im,d=canvas(); panel(d)
    positions(d,{'clock':(1,0),'board':(1,1),'card':(0,1),'speaker':(2,1)},(245,500,765),(124,291),115)
    save('front-wall',im)

    im,d=canvas(); panel(d,55,945,22,212); panel(d,55,945,231,435)
    person(d,(345,113),-1, right_hand=True); person(d,(655,113),1,right_hand=True)
    arrow(d,[(447,109),(551,109)],color=TEAL,width=12)
    positions(d,{'frame':(0,0),'board':(1,0),'bag':(2,0)},(258,500,752),(335,),105)
    save('rear-wall-and-turn',im)

    for name, side_by_side in [('board-plan',False),('board-revised',True)]:
        im,d=canvas()
        spans=[(35,465),(535,965)] if side_by_side else [(95,905)]
        for number,(left,right) in enumerate(spans):
            panel(d,left,right,61,413)
            width=right-left
            positions(d,{'drawing':(0,0),'paper':(1,0),'bag':(2,0)},tuple(left+width*f for f in (.22,.5,.78)),(162,),70 if side_by_side else 108)
            if number==1:
                x=left+width*.22
                for yy in (249,344):
                    for offset in (-44,-17,10,37):
                        d.line((x+offset,yy,x+offset+11,yy),fill=TEAL,width=5)
                for xx in (x-47,x+47):
                    for off in (0,25,50,75):
                        d.line((xx,249+off,xx,260+off),fill=TEAL,width=5)
        if side_by_side: arrow(d,[(475,236),(525,236)],width=8)
        save(name,im)

    for name,labels,heads in [('queue',('cat','duck','fox','cat'),-1),('new-queue',('cat','fox','duck'),1)]:
        im,d=canvas()
        places=[230+i*181 for i in range(len(labels))]
        span=(places[0]-90,places[-1]+90)
        for x,item in zip(places,labels,strict=True):
            glyph=Image.new('RGBA',(146,146));symbol(ImageDraw.Draw(glyph),item,(73,73),126)
            if heads<0:glyph=glyph.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            im.paste(glyph,(x-73,158),glyph)
        leader=places[0] if heads<0 else places[-1]
        symbol(d,'flag',(leader+heads*93,208),61)
        if name=='queue':symbol(d,'cup',(places[2]+52,318),48)
        arrow(d,[(span[0] if heads==1 else span[1],104),(span[1] if heads==1 else span[0],104)],width=20)
        save(name,im)

    im,d=canvas(); panel(d,28,477); panel(d,523,972)
    person(d,(252,147),1, right_hand=True);person(d,(252,306),-1,clothes=BLUE)
    for yy in range(102,403,32):d.line((628,yy,869,yy),fill=PALE,width=7)
    arrow(d,[(804,359),(804,108)],width=22);arrow(d,[(688,108),(688,359)],color=BLUE,width=22)
    save('actor-and-stairs',im)
    im,d=canvas();person(d,(505,192),1,right_hand=True);save('new-turn',im)

    im,d=canvas();panel(d)
    for x in (355,645): d.line((x,55,x,403),fill=PALE,width=12)
    for x,bend in [(211,-85),(500,0),(789,85)]:
        points=[(x,274),(x,158),(x+bend,113)] if bend else [(x,274),(x,104)]
        arrow(d,points,width=23)
        d.rounded_rectangle((x-29,300,x+29,380),13,fill=BLUE,outline=INK,width=4)
        d.polygon([(x-24,313),(x+24,313),(x,286)],fill=TEAL)
    save('lanes',im)

    for name,top,bottom in [
        ('home',{'stool':(0,0),'shelf':(1,0),'lamp':(2,0)},{'model':(1,0),'desk':(1,1)}),
        ('home-sketch',{}, {'basket':(0,1),'desk':(1,1),'toy':(0,0)}),
        ('new-wall',{'clock':(1,0),'frame':(1,1),'plant':(0,1),'lamp':(2,1)},{}),
        ('new-home',{'cup':(0,1),'lamp':(1,1),'cabinet':(2,1)},{}),
    ]:
        im,d=canvas()
        if name.startswith('new'):
            panel(d)
            positions(d,top,(245,500,755),(129,296),102)
        else:
            panel(d,48,952,22,215);panel(d,48,952,238,432)
            positions(d,top,(235,500,763),(120,165),90)
            if name=='home':
                symbol(d,'desk',(510,366),143)
                symbol(d,'model',(510,299),101)
            else:
                positions(d,bottom,(243,514,770),(279,376),104)
                d.line((178,322,309,322),fill=INK,width=8)
            if name=='home-sketch':
                symbol(d,'door',(222,106),96);person(d,(347,106),1)
            elif name=='home':
                symbol(d,'door',(125,169),44);arrow(d,[(150,179),(150,108)],width=10)
        save(name,im)

    im,d=canvas()
    for left,after in ((20,False),(525,True)):
        panel(d,left,left+455,49,414)
        d.line((left+17,365,left+441,365),fill=TEAL,width=8)
        symbol(d,'desk',(left+230,324),104)
        symbol(d,'basket',(left+90,331),90)
        d.line((left+32,206,left+148,206),fill=INK,width=8)
        if after:
            symbol(d,'toy',(left+372,325),96)
        else:
            symbol(d,'toy',(left+90,164),88)
    arrow(d,[(487,245),(515,245)],width=7)
    save('home-sketch-revised',im)

    for item in ('plant','frame','lamp','duck','cat','fox','speaker','board','bag','clock','card','cup'):
        im=Image.new('RGBA',(240,192))
        symbol(ImageDraw.Draw(im),item,(120,98),111)
        save('icon-'+item,im)

    for item in ('card','clock','lamp','plant','frame'):
        token=Image.new('RGBA',(134,134)); draw=ImageDraw.Draw(token)
        symbol(draw,item,(65,66),110)
        save('delivery-'+item,token)

    for name,tail,tip in [('turn-left',(165,121),(60,87)),('turn-right',(75,121),(180,87)),('turn-straight',(120,155),(120,45)),
                          ('arrow-up',(120,155),(120,45)),('arrow-left',(180,100),(58,100)),('arrow-right',(60,100),(182,100))]:
        im=Image.new('RGB',(240,192),PAPER)
        arrow(ImageDraw.Draw(im),[tail,tip],width=19)
        save(name,im)

    for relation,order in [('above',('clock','board')),('below',('board','clock')),('level',('clock','board'))]:
        im=Image.new('RGB',(268,170),PAPER);d=ImageDraw.Draw(im)
        if relation=='level':
            xy=((69,85),(198,85))
        else:
            xy=((134,45),(134,125))
        for thing,where in zip(order,xy): symbol(d,thing,where,62)
        save('relation-'+relation,im)

    im,d=canvas()
    for y in range(115,460,95):
        d.line((0,y,1000,y),fill='#ead6b2',width=4)
    save('neutral-game',im)
    im=Image.new('RGBA',(128,128)); d=ImageDraw.Draw(im)
    d.ellipse((7,7,121,121),fill=INK)
    star=[(64+math.sin(i*math.pi/5)*(49 if i%2==0 else 24),64-math.cos(i*math.pi/5)*(49 if i%2==0 else 24)) for i in range(10)]
    d.polygon(star,fill='#ffe49f');save('result-star',im)
    return files


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args=parser.parse_args()
    args.directory.mkdir(parents=True,exist_ok=True)
    render(args.directory)
