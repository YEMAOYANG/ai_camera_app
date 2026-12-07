"""Draw the seven textbook characters and the last-dot picture choices."""
from pathlib import Path
import hashlib
import json

from PIL import Image, ImageDraw, ImageFont


PAPER, GRID, INK, ACCENT = "#fff1d8", "#d8bb8b", "#28493c", "#b74f2e"

# GF 0023—2020 printed pages 10, 23, 51, 72, 100, 230 and 277.
STROKES = {
    "吓": (
        (2, ((.16,.38),(.18,.65))), (5, ((.16,.38),(.38,.37),(.37,.65))),
        (1, ((.18,.63),(.37,.62))), (1, ((.43,.28),(.86,.26))),
        (2, ((.59,.29),(.59,.85))), (4, ((.66,.43),(.76,.51),(.83,.58))),
    ),
    "怕": (
        (4, ((.21,.40),(.18,.53))), (4, ((.32,.38),(.39,.45))),
        (2, ((.28,.21),(.28,.86))), (3, ((.62,.21),(.56,.36),(.49,.41))),
        (2, ((.45,.40),(.46,.83))), (5, ((.45,.40),(.80,.38),(.79,.82))),
        (1, ((.46,.59),(.79,.57))), (1, ((.46,.79),(.79,.77))),
    ),
    "没": (
        (4, ((.19,.20),(.25,.28))), (4, ((.14,.42),(.20,.51))),
        (1, ((.13,.73),(.29,.61))), (3, ((.47,.25),(.47,.43),(.38,.52))),
        (5, ((.47,.25),(.66,.23),(.65,.43),(.69,.46),(.80,.45))),
        (5, ((.37,.56),(.75,.54),(.64,.69),(.49,.80),(.32,.86))),
        (4, ((.45,.61),(.57,.73),(.73,.82),(.87,.86))),
    ),
    "到": (
        (1, ((.18,.25),(.58,.23))),
        (5, ((.38,.25),(.24,.43),(.52,.40))), (4, ((.49,.34),(.57,.45))),
        (1, ((.20,.55),(.56,.53))), (2, ((.38,.49),(.38,.76))),
        (1, ((.15,.79),(.58,.72))), (2, ((.68,.34),(.68,.67))),
        (2, ((.83,.19),(.83,.76),(.81,.84),(.75,.79))),
    ),
    "为": (
        (4, ((.28,.20),(.35,.29))), (3, ((.53,.18),(.48,.45),(.35,.67),(.19,.81))),
        (5, ((.25,.40),(.79,.38),(.77,.71),(.73,.82),(.66,.87),(.59,.79))),
        (4, ((.53,.55),(.60,.61),(.66,.68))),
    ),
    "家": (
        (4, ((.46,.14),(.53,.22))), (4, ((.21,.30),(.18,.42))),
        (5, ((.23,.31),(.81,.29),(.76,.42))), (1, ((.31,.44),(.71,.42))),
        (3, ((.54,.43),(.43,.54),(.27,.61))), (5, ((.46,.52),(.54,.62),(.57,.75),(.53,.86),(.46,.81))),
        (3, ((.53,.61),(.39,.70),(.24,.75))), (3, ((.55,.71),(.43,.79),(.22,.86))),
        (3, ((.71,.51),(.65,.61),(.57,.66))), (4, ((.62,.63),(.71,.75),(.85,.82))),
    ),
    "象": (
        (3, ((.42,.15),(.32,.28),(.22,.35))),
        (5, ((.38,.24),(.63,.22),(.55,.33))), (2, ((.27,.37),(.29,.52))),
        (5, ((.27,.37),(.71,.35),(.69,.52))), (1, ((.29,.50),(.69,.49))),
        (3, ((.52,.36),(.43,.52),(.29,.60))),
        (5, ((.46,.50),(.53,.59),(.56,.73),(.55,.84),(.51,.89),(.44,.83))),
        (3, ((.52,.59),(.41,.69),(.24,.74))), (3, ((.55,.70),(.41,.80),(.20,.86))),
        (3, ((.70,.54),(.64,.62),(.56,.68))), (4, ((.61,.65),(.71,.77),(.86,.85))),
    ),
}
BOARDS = {
    "write-xia-pa": ("吓","怕"), "write-mei-dao": ("没","到"),
    "write-wei-jia": ("为","家"), "write-xiang": ("象",),
}
DOTS = {
    "quiz-6-a": ((.18,.70),(.21,.75),(.25,.80)),
    "quiz-6-b": ((.85,.52),(.90,.59),(.93,.67)),
    "quiz-6-c": STROKES["为"][-1][1],
}


def glyph(draw, strokes, x, y, side, accent=False):
    draw.rounded_rectangle((x,y,x+side,y+side),radius=side*.06,fill="#fff9eb",outline=GRID,width=2)
    for start in range(4,side-4,11):
        end=min(start+5,side-4)
        draw.line((x+start,y+side/2,x+end,y+side/2),fill=GRID)
        draw.line((x+side/2,y+start,x+side/2,y+end),fill=GRID)
    width=max(2,round(side*.043))
    for i,(_,path) in enumerate(strokes):
        color=ACCENT if accent and i==len(strokes)-1 else INK
        points=[(x+a*side,y+b*side) for a,b in path]
        draw.line(points,fill=color,width=width,joint="curve")
        radius=width/2
        for px,py in (points[0],points[-1]):
            draw.ellipse((px-radius,py-radius,px+radius,py+radius),fill=color)


def writing_board(chars):
    row_height=198
    art=Image.new("RGB",(750,max(265,row_height*len(chars))),PAPER)
    draw=ImageDraw.Draw(art)
    for row,char in enumerate(chars):
        top=14+row*row_height
        strokes=STROKES[char]
        glyph(draw,strokes,25,top+6,147)
        for n in range(len(strokes)):
            glyph(draw,strokes[:n+1],201+n%6*86,top+n//6*88,78,True)
    return art


def last_dot_card(key):
    art=Image.new("RGB",(300,300),PAPER)
    glyph(ImageDraw.Draw(art),STROKES["为"][:3]+((4,DOTS[key]),),20,20,260,True)
    return art


def build(destination):
    destination.mkdir(parents=True,exist_ok=True)
    for key,chars in BOARDS.items():
        writing_board(chars).save(destination/(key+".png"),optimize=True)
    for key in DOTS:
        last_dot_card(key).save(destination/(key+".png"),optimize=True)


DISPLAY_FOCUS = {
    "吓": (0, 1, 2), "怕": (0, 1, 2), "没": (0, 1, 2),
    "到": (6, 7), "为": (3,), "家": (0, 1, 2),
}


def focused_glyph(draw, char, focus, x, y, side):
    """The full standard character stays visible; red identifies the spoken part."""
    strokes = STROKES[char]
    glyph(draw, strokes, x, y, side)
    width = max(2, round(side * .043))
    for index in focus:
        if not 0 <= index < len(strokes):
            raise ValueError('Unknown stroke index')
        points = [(x + a * side, y + b * side) for a, b in strokes[index][1]]
        draw.line(points, fill=ACCENT, width=width, joint='curve')
        radius = width / 2
        for px, py in (points[0], points[-1]):
            draw.ellipse((px-radius, py-radius, px+radius, py+radius), fill=ACCENT)


def display_writing_board(chars):
    if chars == ("象",):
        image = Image.new('RGB', (960, 340), PAPER)
        for index, focus in enumerate(((0, 1), (2, 3, 4), tuple(range(5, 11)))):
            focused_glyph(ImageDraw.Draw(image), '象', focus, 12 + index*320, 18, 302)
    else:
        if len(chars) != 2:
            raise ValueError('This lesson pairs two full writing examples')
        image = Image.new('RGB', (760, 400), PAPER)
        for index, char in enumerate(chars):
            focused_glyph(ImageDraw.Draw(image), char, DISPLAY_FOCUS[char], 15+index*380, 20, 350)
    return image


def registered_panel(source, ledger, key):
    row = ledger['assets'].get(key)
    if row is not None:
        path = source / row['file']
        if hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError('Original registered picture changed: '+key)
        return Image.open(path).convert('RGB')
    row = ledger['sourcePanels'][key]
    plate = ledger['plates'][row['plate']]
    path = source / plate['file']
    if hashlib.sha256(path.read_bytes()).hexdigest() != plate['sha256']:
        raise ValueError('Original ImageGen atlas changed')
    return Image.open(path).convert('RGB').crop(tuple(row['box']))


def display_picture_grid(source, ledger, key):
    panels = ledger['assets'][key]['panels']
    if not 3 <= len(panels) <= 4:
        raise ValueError('The grid preserves exactly the original three or four pictures')
    image = Image.new('RGB', (650, 590), PAPER)
    boxes = [(10,10,310,280), (330,10,310,280),
             (10 if len(panels)==4 else 170,300,310,280), (330,300,310,280)]
    for panel, (left,top,width,height) in zip(panels, boxes):
        picture = registered_panel(source,ledger,panel)
        picture.thumbnail((width,height), Image.Resampling.LANCZOS)
        image.paste(picture,(left+(width-picture.width)//2,top+(height-picture.height)//2))
    return image


def build_display_assets(destination):
    source = destination.parent
    ledger = json.loads((source/'asset-sources.json').read_text())
    for key, chars in BOARDS.items():
        display_writing_board(chars).save(destination/(key+'-large-v3.png'), optimize=True)
    for key in ('story-film-board','clue-examples-board','read-tone-board',
                'buffalo-questions-board','return-to-lake-board'):
        display_picture_grid(source,ledger,key).save(destination/(key+'-grid-v3.png'), optimize=True)


SEQUENCE_GROUPS = {
    'xia': ('吓', ((1,2,3),(4,5),(6,))),
    'pa': ('怕', ((1,2,3),(4,5,6),(7,8))),
    'mei': ('没', ((1,2,3),(4,5),(6,7))),
    'dao': ('到', ((1,2,3),(4,5,6),(7,8))),
    'wei': ('为', ((1,2),(3,),(4,))),
    'jia-start': ('家', ((1,2),(3,4),(5,6))),
    'jia-finish': ('家', ((7,),(8,),(9,10))),
    'xiang-start': ('象', ((1,2),(3,4),(5,))),
    'xiang-finish': ('象', ((6,7),(8,9),(10,11))),
}


def sequence_cell(draw, char, count, x, y, side):
    strokes = STROKES[char]
    if type(count) is not int or not 1 <= count <= len(strokes):
        raise ValueError('Sequence must select one true prefix of the standard character')
    glyph(draw, (), x, y, side)
    width = max(2, round(side*.043))
    # Pale tracing reference is explicitly separate from the ink already written.
    layers = [(points, '#D2D0C5') for _, points in strokes]
    layers += [(points, ACCENT if index == count-1 else INK)
               for index,(_,points) in enumerate(strokes[:count])]
    for points, color in layers:
        path = [(x+a*side,y+b*side) for a,b in points]
        draw.line(path,fill=color,width=width,joint='curve')
        radius=width/2
        for px,py in (path[0],path[-1]):
            draw.ellipse((px-radius,py-radius,px+radius,py+radius),fill=color)


def sequence_group(char, counts):
    if not counts or any(b != a+1 for a,b in zip(counts,counts[1:])):
        raise ValueError('Never omit or reorder a stroke inside a teaching group')
    cols = 1 if len(counts) <= 2 else 2
    rows = (len(counts)+cols-1)//cols
    image = Image.new('RGB',(cols*270+(cols-1)*8,rows*270+(rows-1)*8),PAPER)
    for index,count in enumerate(counts):
        sequence_cell(ImageDraw.Draw(image),char,count,14+(index%cols)*278,
                      14+(index//cols)*278,242)
    return image


def build_sequence_assets(destination):
    for page,(char,groups) in SEQUENCE_GROUPS.items():
        for index,counts in enumerate(groups,1):
            sequence_group(char,counts).save(destination/f'stroke-{page}-{index}.png',optimize=True)


# Static numbered diagrams, not a claim that a pen has moved. Two registered
# adjacent pictures form one full-size character for the existing spotlights.
NUMBERED_FOCUS = {
    'xia': ('吓', (3, 4, 5, 6)), 'pa': ('怕', (3, 4, 6)),
    'mei': ('没', (3, 5, 7)), 'dao': ('到', (2, 6, 7, 8)),
    'wei': ('为', (2, 3, 4)), 'jia-start': ('家', (3, 5, 6)),
    'jia-finish': ('家', (7, 8, 9, 10)),
    'xiang-start': ('象', (2, 4, 5)),
    'xiang-finish': ('象', (6, 7, 8, 9, 10, 11)),
}
NUMBERED_BOXES = {'left-picture': [225, 70, 294, 490],
                  'right-picture': [519, 70, 196, 490]}
REFERENCE_INK, LEADER_INK, START_INK = '#89917E', '#DDD6C4', '#D49C28'


def numbered_glyph(char, focus):
    """True stroke paths with permanent ordinals and marked start points."""
    strokes = STROKES[char]
    if (not focus or len(set(focus)) != len(focus)
            or any(type(n) is not int or not 1 <= n <= len(strokes) for n in focus)):
        raise ValueError('Focus must name actual standard strokes')
    image = Image.new('RGB', (1000, 1000), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((6, 6, 994, 994), radius=32, outline=GRID, width=4)
    for p in range(16, 985, 28):
        draw.line((p, 500, min(p+12, 984), 500), fill=GRID, width=2)
        draw.line((500, p, 500, min(p+12, 984)), fill=GRID, width=2)
    font = ImageFont.load_default(size=78)
    labels = []
    for on_left in (True, False):
        numbers = [n for n in range(1, len(strokes)+1)
                   if (strokes[n-1][1][0][0] < .6) == on_left]
        for row, number in enumerate(numbers):
            x = 58 if on_left else 942
            y = 60 + row*880/max(1, len(numbers)-1) if len(numbers)>1 else 500
            sx, sy = (v*1000 for v in strokes[number-1][1][0])
            elbow = 122 if on_left else 878
            draw.line([(x,y),(elbow,y),(elbow,sy),(sx,sy)], fill=LEADER_INK, width=7, joint='curve')
            labels.append((number,x,y))
    for number, (_, points) in enumerate(strokes, 1):
        color = ACCENT if number in focus else REFERENCE_INK
        path = [(x*1000,y*1000) for x,y in points]
        draw.line(path, fill=color, width=43, joint='curve')
        for x,y in (path[0],path[-1]):
            draw.ellipse((x-21.5,y-21.5,x+21.5,y+21.5), fill=color)
    for number,x,y in labels:
        draw.ellipse((x-50,y-50,x+50,y+50), fill='#FFF9EB', outline=INK, width=5)
        draw.text((x,y+1),str(number),font=font,fill=INK,anchor='mm')
    for number in focus:
        sx,sy=(v*1000 for v in strokes[number-1][1][0])
        # Keep the marker inside the stroke's immediate start neighborhood;
        # an oversized ring would hide the very join the teacher points at.
        draw.ellipse((sx-24,sy-24,sx+24,sy+24),fill=START_INK)
        draw.ellipse((sx-6,sy-6,sx+6,sy+6),fill=PAPER)
    return image


def numbered_parts(char, focus):
    full=numbered_glyph(char,focus)
    return full,full.crop((0,0,600,1000)),full.crop((600,0,1000,1000))


def build_numbered_assets(destination):
    for key,(char,focus) in NUMBERED_FOCUS.items():
        _,left,right=numbered_parts(char,focus)
        left.save(destination/f'numbered-{key}-left.png',optimize=True)
        right.save(destination/f'numbered-{key}-right.png',optimize=True)


def project_numbered_parts(left,right,boxes=NUMBERED_BOXES,*,inner_size=(222,125)):
    """Pure regression projection of the measured 248x140 Native card.

    Its inner 1000x562.5 canvas was 222.3x125.04 pixels in original V4 PNGs.
    This projection never substitutes for a real Native image.
    """
    canvas=Image.new('RGB',(1000,563),'#FFF6E5')
    for image,name in ((left,'left-picture'),(right,'right-picture')):
        x,y,width,height=boxes[name];aspect=image.width/image.height
        fitted=min(width,height*aspect);h=fitted/aspect
        tile=image.resize((round(fitted),round(h)),Image.Resampling.LANCZOS)
        canvas.paste(tile,(round(x+(width-fitted)/2),round(y+(height-h)/2)))
    return canvas.resize(inner_size,Image.Resampling.LANCZOS)


def projection_ink_bounds(image, roi=None):
    mask=Image.new('L',image.size);pixels=image.load();selected=mask.load()
    colors=((137,145,126),(183,79,46))
    x0,y0,x1,y1=roi or (0,0,image.width,image.height)
    for y in range(max(0,y0),min(image.height,y1)):
        for x in range(max(0,x0),min(image.width,x1)):
            if any(max(abs(pixels[x,y][i]-c[i]) for i in range(3))<=12 for c in colors):
                selected[x,y]=255
    return mask.getbbox()


if __name__=="__main__":
    build(Path(__file__).with_name("assets"))
    build_display_assets(Path(__file__).with_name("assets"))
    build_sequence_assets(Path(__file__).with_name("assets"))
    build_numbered_assets(Path(__file__).with_name("assets"))
