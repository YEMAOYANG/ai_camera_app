"""Exact glyph, writing-grid and simulated dictionary visuals for Garden Five."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


FONT='/System/Library/Fonts/Hiragino Sans GB.ttc'
LATIN='/System/Library/Fonts/Supplemental/Arial.ttf'
PAPER='#fff5df'
INK='#294c43'
RED='#b9513d'


def text(draw,xy,value,size,color=INK,latin=False):
    draw.text(xy,value,font=ImageFont.truetype(LATIN if latin else FONT,size),fill=color,anchor='mm')


def glyph_card(word):
    im=Image.new('RGB',(320,320),PAPER);d=ImageDraw.Draw(im)
    d.rounded_rectangle((8,8,312,312),22,outline=INK,width=6)
    text(d,(160,158),word,170 if len(word)==1 else 120)
    return im


def writing():
    im=Image.new('RGB',(800,460),PAPER);d=ImageDraw.Draw(im)
    for x,ch in ((55,'饱'),(440,'抱')):
        d.rectangle((x,70,x+300,370),outline=INK,width=4)
        d.line((x,220,x+300,220),fill='#b6c2b5',width=2)
        d.line((x+150,70,x+150,370),fill='#b6c2b5',width=2)
        text(d,(x+150,215),ch,240)
        d.rectangle((x+10,80,x+136,360),outline=RED,width=4)
        text(d,(x+150,413),'左边窄　右边宽',27)
    return im


def dictionary_step(kind):
    im=Image.new('RGB',(800,460),PAPER);d=ImageDraw.Draw(im)
    if kind==1:
        text(d,(220,125),'准',130)
        text(d,(515,125),'zhǔn',84,latin=True)
        d.rounded_rectangle((415,75,461,172),10,outline=RED,width=6)
        text(d,(240,325),'z',120,latin=True)
        text(d,(545,325),'Z',120,latin=True)
        d.line((340,325,425,325),fill=INK,width=6)
        d.polygon(((450,325),(420,305),(420,345)),fill=INK)
    elif kind==2:
        text(d,(110,100),'Z',115,latin=True)
        for y,word,page in ((195,'zhu',25),(290,'zhuan',26),(385,'zhun',26)):
            text(d,(330,y),word,48,latin=True);text(d,(650,y),str(page),48,latin=True)
        d.rounded_rectangle((205,341,740,428),12,outline=RED,width=5)
        text(d,(500,45),'原创练习索引',30)
    else:
        text(d,(685,55),'26',45,latin=True)
        text(d,(390,125),'zhūn　zhǔn　zhùn',44,latin=True)
        d.rounded_rectangle((245,177,555,385),14,outline=RED,width=5)
        text(d,(400,260),'准',135)
        text(d,(400,420),'原创练习正文示例',27)
    return im


def images():
    words=['饭','饱','茶','泡','轻','穿','袍','鞭','炮','青','清','再','在','口','扌','⻊','饣','氵',
           '吃','叫','吹','唱','抱','拔','提','拍','跑','跳','踢','跟','z','Z','b','B','D','P']
    result={f'modern-glyph-{i}':glyph_card(ch) for i,ch in enumerate(words)}
    result['modern-writing']=writing()
    for kind in (1,2,3):result[f'modern-dict-{kind}']=dictionary_step(kind)
    result['modern-pairs']=glyph_card('z Z')
    table=Image.new('RGB',(800,460),PAPER);d=ImageDraw.Draw(table)
    for y,ch,syllable,lower,upper in ((65,'溪','xī','x','X'),(175,'解','jiě','j','J'),(285,'准','zhǔn','z','Z'),(395,'楼','lóu','l','L')):
        text(d,(100,y),ch,72)
        text(d,(305,y),syllable,60,latin=True)
        text(d,(545,y),lower,64,latin=True)
        text(d,(690,y),upper,64,latin=True)
        d.line((590,y,635,y),fill=RED,width=4)
    result['modern-dict-table']=table
    return result


if __name__=='__main__':
    target=Path(__file__).with_name('assets');target.mkdir(exist_ok=True)
    for key,im in images().items():im.save(target/(key+'.png'),optimize=True)
