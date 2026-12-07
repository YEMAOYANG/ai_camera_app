"""Draw quantity, alignment and remaining-item evidence from explicit counts."""
from pathlib import Path

from PIL import Image, ImageDraw

WIDTH, HEIGHT = 840, 520
PAPER, INK = "#fff6df", "#345349"
COLORS = {"guest": "#9b522f", "plate": "#297594", "spoon": "#2c7855",
          "cup": "#b94662", "dog": "#7a5646", "bone": "#7b95a8",
          "person": "#75439a", "pair": "#3e756f", "hat": "#297594",
          "square": "#7f5ac7", "bear": "#9b522f", "triangle": "#2c7855"}


def token(draw, x, y, kind, size=25):
    color = COLORS[kind]
    def oval(dx, dy, rx, ry, fill=color, outline=None):
        draw.ellipse((x + (dx-rx)*size, y + (dy-ry)*size,
                      x + (dx+rx)*size, y + (dy+ry)*size), fill=fill,
                     outline=outline, width=max(1, round(size/8)))
    def line(points, fill=color, width=.23):
        draw.line([(x+dx*size, y+dy*size) for dx, dy in points],
                  fill=fill, width=max(1, round(width*size)))
    if kind == "dog":
        oval(-.12, .19, .60, .33)
        line([(-.59, .14), (-.82, -.05), (-.82, -.36)], width=.22)
        for foot in (-.40, .28):
            line([(foot, .37), (foot, .69), (foot+.12,.69)], width=.18)
        oval(.48, -.18, .36, .34)
        oval(.38, -.06, .18, .38, "#674936")
        oval(.77, -.045, .27, .17, "#c6aa8d")
        oval(.99, -.08, .09, .09, INK)
        oval(.60, -.26, .067, .077, INK)
    elif kind in ("guest", "bear"):
        oval(-.52, -.52, .24, .3)
        oval(.52, -.52, .24, .3)
        oval(0, .06, .68, .54)
        oval(0, .25, .25, .2, "#f6ba78")
        oval(-.26, -.03, .064, .08, INK)
        oval(.26, -.03, .064, .08, INK)
    elif kind == "plate":
        oval(0, 0, .82, .53)
        oval(0, 0, .53, .29, "#cdeaf0")
    elif kind == "spoon":
        line([(-.75, .45), (.43, -.22)])
        oval(.43, -.22, .36, .25)
    elif kind == "cup":
        oval(.59, -.01, .3, .31, None, color)
        draw.rounded_rectangle((x-.63*size, y-.55*size, x+.52*size, y+.52*size),
                               radius=round(size*.22), fill=color)
        oval(-.06, -.51, .51, .13, "#f6c2bb")
    elif kind == "bone":
        line([(-.55, 0), (.55, 0)], width=.42)
        for dx in (-.57, .57):
            oval(dx, -.14, .22, .22)
            oval(dx, .14, .22, .22)
    elif kind == "person":
        oval(0, -.42, .23, .25)
        line([(0, -.15), (0, .51)], width=.38)
        line([(-.5, .02), (0, .12), (.5, .02)])
        line([(-.35, .66), (0, .36), (.35, .66)])
    elif kind == "pair":
        for dx in (-.22, .22):
            line([(dx-.23, .6), (dx+.23, -.62)], width=.16)
    elif kind == "hat":
        oval(-.05, .06, .55, .43)
        oval(.35, .35, .58, .17)
    elif kind == "square":
        draw.rectangle((x-size/2, y-size/2, x+size/2, y+size/2), fill=color)
    elif kind == "triangle":
        draw.polygon(((x, y-size*.65),(x-size*.64,y+size*.55),(x+size*.64,y+size*.55)),fill=color)


def diagram(rows, *, linked=False, stretch=False):
    image = Image.new("RGB", (WIDTH, HEIGHT), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((9, 9, WIDTH-9, HEIGHT-9), radius=30, outline="#d8c79f", width=5)
    largest = max(count for _, count in rows)
    step = min(103, 660/max(1, largest-1))
    start = (WIDTH - step*(largest-1))/2
    ys = ([260] if len(rows)==1 else [159,361] if len(rows)==2 else [104,260,416])
    if linked:
        for i in range(min(count for _,count in rows)):
            x = start + i*step
            for y in range(round(ys[0]+52), round(ys[-1]-47), 20):
                draw.line((x,y,x,y+9), fill="#96896a", width=5)
    for row, ((kind, count), y) in enumerate(zip(rows, ys, strict=True)):
        for i in range(count):
            x = start + i*(step*.74 if stretch and row==0 else step)
            token(draw, x, y, kind, min(39, step*.39))
    return image


TRANSPORT = {
    "eq-plate-2": [("guest",2),("plate",2)], "few-spoon-2": [("guest",2),("spoon",1)],
    "more-cup-2": [("guest",2),("cup",3)], "eq-plate-4": [("guest",4),("plate",4)],
    "few-spoon-4": [("guest",4),("spoon",3)], "more-cup-4": [("guest",4),("cup",5)],
    "eq-plate-6": [("guest",6),("plate",6)], "few-spoon-6": [("guest",6),("spoon",5)],
    "more-cup-6": [("guest",6),("cup",7)],
}
OPTIONS = {
    "plate-4": [("plate",4)], "plate-5": [("plate",5)], "plate-6": [("plate",6)],
    "cup-v2": [("guest",5),("cup",6)], "cup-v1": [("guest",5),("cup",5)],
    "cup-v3": [("guest",5),("cup",4)],
    "kits-a": [("plate",4),("spoon",3),("cup",5)], "kits-b": [("plate",5),("spoon",3),("cup",4)],
    "kits-c": [("plate",4),("spoon",5),("cup",3)],
    "shoes-2": [("person",3),("pair",2)], "shoes-3": [("person",3),("pair",3)],
    "shoes-4": [("person",3),("pair",4)],
    "pup-4": [("dog",5),("bone",4)], "pup-6": [("dog",5),("bone",6)], "pup-5": [("dog",5),("bone",5)],
    "show-less": [("bear",6),("triangle",4)], "show-equal": [("bear",6),("triangle",6)], "show-more": [("bear",6),("triangle",7)],
}
TEACHING = {
    "table-counts-a": [("guest",6),("plate",6)], "table-counts-b": [("guest",6),("spoon",5)],
    "table-counts-c": [("guest",6),("cup",7)], "order-meal": [("cup",7),("plate",6),("spoon",5)],
    "person-pairs": [("person",4),("pair",4)],
}


def draw_assets():
    images = {key: diagram(rows, linked=True) for key, rows in TRANSPORT.items()}
    images.update({key: diagram(rows) for key, rows in OPTIONS.items()})
    images.update({key: diagram(rows, linked=len(rows)==2) for key, rows in TEACHING.items()})
    for count in (2,3,4,5,6):
        images[f"seat-{count}"] = diagram([("guest",count)]).crop((28,178,812,342))
        images[f"dish-{count}"] = diagram([("plate",count)]).crop((28,178,812,342))
    return images


if __name__ == "__main__":
    target = Path(__file__).with_name("assets")
    for key, image in draw_assets().items():
        image.save(target/f"{key}.png", optimize=True)


def render_generated_art(source, assets):
    """Cut the two source sheets and compose exactly six distinct guests."""
    from PIL import ImageOps

    def panel(sheet, column, row):
        with Image.open(source / f'{sheet}.png') as board:
            w, h = board.size
            x, y = column*w/2, row*h/2
            return board.crop((round(x+w*.013), round(y+h*.013),
                               round(x+w*.487), round(y+h*.487))).convert('RGB')

    def cutout(canvas):
        alpha = Image.new('L', canvas.size, 255)
        alpha.putdata([1 if r > 226 and g > 200 and b > 151 and r-b < 92 else 255
                       for r, g, b in canvas.getdata()])
        ImageDraw.floodfill(alpha, (0, 0), 0)
        alpha = alpha.point(lambda value: 0 if value == 0 else 255)
        canvas.putalpha(alpha)
        return canvas.crop(alpha.getbbox())

    def save(canvas, name):
        canvas.thumbnail((920, 540), Image.Resampling.LANCZOS)
        canvas.save(assets / f'{name}.png', optimize=True)

    wood, props = 'woodland-lunch', 'lunch-game-props'
    table = panel(wood, 0, 0).resize((840, 530), Image.Resampling.LANCZOS).convert('RGBA')
    guest = cutout(panel(wood, 1, 0))
    seats = ((130, 132, 137, True), (274, 90, 130, True), (504, 90, 130, False),
             (660, 135, 137, False), (160, 342, 145, True), (568, 342, 145, False))
    for x, y, height, mirror in seats:
        art = ImageOps.mirror(guest) if mirror else guest
        art = art.resize((round(art.width*height/art.height), height), Image.Resampling.LANCZOS)
        table.alpha_composite(art, (x, y))
    save(table, 'lunch-scene')
    save(panel(wood, 0, 1), 'pantry-background')
    save(panel(wood, 1, 1), 'pond-background')
    save(cutout(panel(props, 0, 0)).transpose(Image.Transpose.ROTATE_270), 'boat')
    save(cutout(panel(props, 1, 0)), 'lunch-sticker')
