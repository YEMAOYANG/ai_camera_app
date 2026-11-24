"""Editable exact badge diagrams: five-per-group demonstration and masked prediction."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FONT='/System/Library/Fonts/STHeiti Medium.ttc'
PAPER='#fff6e4'; INK='#284c43'; BLUE='#548b9b'; YELLOW='#e8b94c'; RED='#b64b38'

def render(kind):
    im=Image.new('RGB',(800,420),PAPER);d=ImageDraw.Draw(im)
    def text(x,y,t,size=25,color=INK):d.text((x,y),t,font=ImageFont.truetype(FONT,size),fill=color,anchor='mm')
    def xx(i):return 112+i*21+(i//5)*10
    transfer=kind.startswith('transfer');hidden=kind=='transfer';a,b=(15,9) if transfer else (19,26)
    upper,lower=120,230
    text(48,upper,'红' if transfer else '蓝');text(48,lower,'绿' if transfer else '黄')
    for count,color,y in [(a,RED if transfer else BLUE,upper),(b,'#659a76' if transfer else YELLOW,lower)]:
        if hidden and y==lower:continue
        for g in range((count+4)//5):
            first=g*5;last=min(count-1,first+4)
            d.rounded_rectangle((xx(first)-12,y-17,xx(last)+12,y+17),7,fill='#f0e7d5',outline='#d6c7a7',width=1)
        for i in range(count):
            x=xx(i)
            if not hidden and i<min(a,b):d.line((x,upper+19,x,lower-19),fill='#c2c9bd',width=1)
            d.ellipse((x-8,y-8,x+8,y+8),fill=color,outline=INK,width=1)
    text(48,upper+38,str(a));text(48,lower+38,'?' if kind in ('compare','transfer') else str(b))
    if hidden:
        d.rounded_rectangle((95,202,xx(a-1)+15,258),9,fill='#d4ddd4',outline=INK,width=2)
        text((95+xx(a-1)+15)/2,230,'数量盖住了',27)
        text(400,53,'绿比红少6枚',28)
        text(400,330,'先求绿色有多少，再求两种一共多少',29)
        text(400,380,'盖板只遮住数量；长短不表示多少',24)
        return im
    start,end=min(a,b),max(a,b);gap_y=upper if transfer else lower
    d.rounded_rectangle((xx(start)-13,gap_y-23,xx(end-1)+13,gap_y+23),8,outline=RED,width=3)
    text((xx(start)+xx(end-1))/2,gap_y+47 if transfer else gap_y-46,'多6' if transfer else '多7',24,RED)
    if kind in ('total','transfer-answer'):
        d.rounded_rectangle((87,lower-25,xx(b-1)+18,lower+26),9,outline='#659a76' if transfer else '#d39b13',width=5)
        d.rounded_rectangle((12,65,758,294),12,outline=RED,width=5)
        text(400,335,f'{a} + {b} = {a+b}',39,RED)
        text(400,382,'示范核对：两排都算，每枚只算一次',24)
    else:
        text(400,335,'配上的19枚，再添多出的7枚',32)
        text(400,382,'每个浅色小组5枚；不足5枚的一组逐枚数',23)
    return im

if __name__=='__main__':
    for k in ['compare','total','transfer','transfer-answer']:
        render(k).save(Path(__file__).parent/'assets'/f'badge-r2-{k}.png',optimize=True)
