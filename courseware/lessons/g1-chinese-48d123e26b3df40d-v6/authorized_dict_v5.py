"""Large, precise dictionary teaching diagrams; preserve the original artwork."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parent
FONT='/System/Library/Fonts/Hiragino Sans GB.ttc'
LATIN='/System/Library/Fonts/Supplemental/Arial.ttf'
PAPER='#fff5df';INK='#294c43';RED='#b9513d'
def label(d,xy,value,size,latin=False):
    d.text(xy,value,font=ImageFont.truetype(LATIN if latin else FONT,size),fill=INK,anchor='mm')
def images():
    result={}
    im=Image.new('RGB',(760,332),PAPER);d=ImageDraw.Draw(im)
    label(d,(140,90),'准',122);label(d,(470,85),'zhǔn',112,True)
    d.rounded_rectangle((345,28,410,151),10,outline=RED,width=6)
    label(d,(215,247),'z',112,True);label(d,(560,247),'Z',112,True)
    d.line((318,247,437,247),fill=RED,width=7);d.polygon(((460,247),(432,230),(432,264)),fill=RED)
    result['modern-dict-1']=im
    im=Image.new('RGB',(760,332),PAPER);d=ImageDraw.Draw(im)
    label(d,(90,165),'Z',130,True)
    for y,word,page in [(64,'zhu',25),(163,'zhuan',26),(262,'zhun',26)]:
        label(d,(355,y),word,76,True);label(d,(650,y),str(page),76,True)
    d.rounded_rectangle((190,213,730,311),10,outline=RED,width=5)
    result['modern-dict-2']=im
    im=Image.new('RGB',(760,332),PAPER);d=ImageDraw.Draw(im)
    for x,word in [(140,'zhūn'),(385,'zhǔn'),(630,'zhùn')]:label(d,(x,64),word,76,True)
    d.rounded_rectangle((270,10,500,111),10,outline=RED,width=5)
    label(d,(385,225),'准',150);label(d,(670,230),'26',76,True)
    result['modern-dict-3']=im
    im=Image.new('RGB',(760,332),PAPER);d=ImageDraw.Draw(im)
    for y,ch,word,lower,upper in [(43,'溪','xī','x','X'),(125,'解','jiě','j','J'),(207,'准','zhǔn','z','Z'),(289,'楼','lóu','l','L')]:
        label(d,(75,y),ch,64);label(d,(305,y),word,68,True);label(d,(535,y),lower,70,True);label(d,(680,y),upper,70,True)
        d.line((575,y,620,y),fill=RED,width=5)
    result['modern-dict-table']=im
    return result
if __name__=='__main__':
    for key,im in images().items():im.save(ROOT/'assets'/('v5-'+key+'.png'),optimize=True)
