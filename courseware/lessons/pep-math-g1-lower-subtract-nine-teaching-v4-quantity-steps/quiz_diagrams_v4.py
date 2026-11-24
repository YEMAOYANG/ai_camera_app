"""Exact quantity diagrams for final substantive revision; preserves original questions."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
PAPER='#fff2d4';INK='#315749';GREEN='#6a957e';ORANGE='#dfaa6d'
FONT='/System/Library/Fonts/STHeiti Medium.ttc'
def total_eighteen():
    im=Image.new('RGB',(600,300),PAPER);d=ImageDraw.Draw(im)
    d.rounded_rectangle((105,25,495,217),16,fill='#e8d8b2',outline=INK,width=4)
    for i in range(18):
        x=155+(i%6)*58;y=65+(i//6)*58
        d.ellipse((x-17,y-17,x+17,y+17),fill=GREEN,outline=INK,width=3)
    d.text((300,261),'18',font=ImageFont.truetype(FONT,45),fill=INK,anchor='mm')
    return im

def display_slots():
    im=Image.new('RGB',(600,300),PAPER);d=ImageDraw.Draw(im)
    for start,n,filled,color in [(20,10,5,'#cad6af'),(330,9,4,'#e8cfa7')]:
        d.rounded_rectangle((start,32,start+250,192),13,fill=color,outline=INK,width=4)
        for i in range(n):
            x=start+16+(i%5)*46;y=53+(i//5)*67
            d.rounded_rectangle((x,y,x+35,y+42),6,fill=ORANGE if i<filled else PAPER,outline=INK,width=2)
            if i<filled:
                d.line((x+8,y+22,x+15,y+29,x+29,y+11),fill=INK,width=4)
    d.text((300,249),'10 + 9',font=ImageFont.truetype(FONT,43),fill=INK,anchor='mm')
    return im
if __name__=='__main__':
    out=Path(__file__).parent/'assets'
    total_eighteen().save(out/'q-eighteen-total.png',optimize=True)
    display_slots().save(out/'q-display-slots.png',optimize=True)
