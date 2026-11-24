"""Deterministic base-ten models and number lines for this review."""
from hashlib import sha256
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
INK = "#234b40"
PAPER = "#fff4dc"
GREEN = "#5b947c"
ORANGE = "#e4a265"
FONT = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def panel(size=(720, 420)):
    image = Image.new("RGB", size, PAPER)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((3, 3, size[0]-4, size[1]-4), 20, outline="#b8aa84", width=3)
    return image, draw


def label(draw, x, y, value, size=36, color=INK):
    draw.text((x, y), str(value), font=ImageFont.truetype(FONT, size), fill=color, anchor="mm")


def blocks(draw, x, y, tens, ones, unit=10):
    assert 0 <= tens <= 10 and 0 <= ones <= 19
    for i in range(tens):
        xx = x + i * (unit+5)
        draw.rectangle((xx, y, xx+unit, y+10*unit), fill=GREEN, outline=INK, width=1)
        for j in range(1, 10):
            draw.line((xx, y+j*unit, xx+unit, y+j*unit), fill=PAPER)
    for i in range(ones):
        xx = x + 165 + (i % 5) * (unit+5)
        yy = y + (i // 5) * (unit+5)
        draw.rectangle((xx, yy, xx+unit, yy+unit), fill=ORANGE, outline=INK)


def arrow(draw, x, y, end, color=INK):
    draw.line((x, y, end, y), fill=color, width=4)
    draw.polygon(((end, y), (end-12, y-7), (end-12, y+7)), fill=color)


def quantity(value, title=None):
    im, d = panel()
    label(d, 360, 65, title if title is not None else value, 48)
    blocks(d, 190, 160, *divmod(value, 10), 13)
    return im


def number_card(value):
    im, d = panel((300, 200))
    label(d, 150, 100, value, 88)
    return im


def counter(value):
    im, d = panel()
    digits = [value//100, value//10 % 10, value % 10]
    for i, digit in enumerate(digits):
        x = 190+i*170
        d.line((x, 75, x, 300), fill=INK, width=5)
        d.line((x-52, 300, x+52, 300), fill=INK, width=4)
        for bead in range(digit):
            y = 281-bead*24
            d.ellipse((x-37, y-8, x+37, y+8), fill=ORANGE, outline=INK, width=2)
        label(d, x, 340, ("100", "10", "1")[i], 26)
        label(d, x, 385, digit, 31)
    return im


def number_line(start, end, marks):
    im, d = panel()
    d.line((50, 240, 670, 240), fill=INK, width=3)
    for n in range(start, end+1):
        x = 50+(n-start)*620/(end-start)
        d.line((x, 230, x, 250), fill=INK, width=2)
        label(d, x, 279, n, 22)
    for i, n in enumerate(marks):
        x = 50+(n-start)*620/(end-start)
        d.ellipse((x-11, 225, x+11, 247), fill=ORANGE, outline=INK, width=2)
        label(d, x, 180-i%2*50, n, 35)
    return im


def calculation(a, sign, b, result=False):
    im, d = panel()
    label(d, 360, 50, f"{a} {sign} {b}"+(f" = {a+b if sign=='+' else a-b}" if result else ""), 40)
    blocks(d, 30, 125, *divmod(a, 10), 8)
    label(d, 350, 175, sign, 42)
    blocks(d, 405, 125, *divmod(b, 10), 8)
    return im


def exchange(tens, ones, title, to_tens, to_ones):
    im, d = panel()
    label(d, 360, 43, title, 36)
    blocks(d, 55, 95, tens, ones, 9)
    arrow(d, 328, 180, 391)
    blocks(d, 405, 95, to_tens, to_ones, 9)
    label(d, 170, 310, f"{10*tens} + {ones}", 26)
    label(d, 550, 310, f"{10*to_tens} + {to_ones}", 26)
    return im


def hundred():
    im, d = panel()
    for row in range(10):
        for col in range(10):
            x, y = 45+col*24, 60+row*24
            d.rectangle((x, y, x+24, y+24), fill="#c9ddbc", outline=INK)
    arrow(d, 340, 190, 405)
    c = counter(100).resize((270, 270), Image.Resampling.LANCZOS)
    im.paste(c, (425, 70))
    label(d, 180, 350, "100", 38)
    return im


def number_map():
    im, d = panel((720, 480))
    for start, end in (((290,205),(260,165)),((430,205),(460,165)),
                       ((290,275),(260,325)),((430,275),(460,325))):
        d.line((*start,*end), fill=INK, width=3)
    for box in ((20, 35, 260, 165), (460, 35, 700, 165), (20, 325, 260, 455), (460, 325, 700, 455)):
        d.rounded_rectangle(box, 12, outline=INK, width=2)
    d.ellipse((290, 180, 430, 300), fill="#d8dfb2", outline=INK, width=3)
    label(d, 360, 240, 68, 55)
    label(d, 140, 80, "60 + 8", 27)
    label(d, 140, 127, 68, 32)
    label(d, 580, 90, "67 < 68 < 69", 23)
    label(d, 140, 375, "68 - 20 = 48", 25)
    label(d, 580, 375, "60 + 8 = 68", 25)
    return im


def render():
    assets = ROOT/"assets"
    assets.mkdir(exist_ok=True)
    images = {
        "line-56": number_line(54, 64, [56, 57, 58, 62]),
        "line-76": number_line(70, 82, [76]),
        "line-23": number_line(20, 26, [22, 23, 24]),
        "hundred": hundred(), "counter-100": counter(100),
        "blocks-66": quantity(66), "counter-64": counter(64),
        "blocks-68": quantity(68), "number-map": number_map(),
        "add-24-53": calculation(24, "+", 53, True),
        "subtract-68-20": calculation(68, "-", 20, True),
        "carry-36-24": exchange(5, 10, "36 + 24", 6, 0),
        "carry-35-27": exchange(5, 12, "35 + 27", 6, 2),
        "borrow-72-35": exchange(7, 2, "72 - 35", 6, 12),
        "borrow-result": calculation(72, "-", 35, True),
        "counter-83": counter(83),
        "q-add": calculation(54, "+", 16),
        "q-borrow": calculation(72, "-", 26),
    }
    for n in (23, 32, 46, 56, 44, 60, 63, 65, 69, 70, 74, 81, 82, 83, 43, 57, 48, 62, 72, 37, 52, 67, 47, 53, 58, 38, 68):
        images[f"value-{n}"] = quantity(n)
    for n in (71, 76, 81, 47, 70, 74, 23, 62, 63, 64, 65, 47, 52, 57, 69, 79, 89, 99, 100, 61, 66, 58, 53, 97):
        images[f"card-{n}"] = number_card(n)
    for a, sign, b in ((52,"+",30),(67,"-",4),(27,"+",16),(64,"-",7),(49,"+",21),(85,"-",37),(38,"+",20)):
        images[f"op-{a}-{b}"] = calculation(a,sign,b)
    manifest_path = ROOT/"asset-sources.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {"schemaVersion":"mira.courseware.asset-sources.v1","assets":{}}
    for key, image in images.items():
        path = assets/f"{key}.png"
        image.save(path, optimize=True)
        manifest["assets"][key] = {"file":str(path.relative_to(ROOT)),"sha256":sha256(path.read_bytes()).hexdigest(),"source":"diagrams.py","width":image.width,"height":image.height}
    manifest["diagramProgram"]={"file":"diagrams.py","sha256":sha256(Path(__file__).read_bytes()).hexdigest()}
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n")
    return images


if __name__ == "__main__":
    render()
