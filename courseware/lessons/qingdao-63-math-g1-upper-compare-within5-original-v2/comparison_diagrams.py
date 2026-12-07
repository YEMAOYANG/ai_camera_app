"""Draw the exact counts, pairings and signs used in this lesson."""

from pathlib import Path

import fitz


ASSETS = Path(__file__).parent / "assets"
INK = "#21494f"
BLUE = "#277c8a"
RUST = "#bd492c"
PAPER = "#fff6df"


def circle(x, y, radius, color):
    return f'<circle cx="{x}" cy="{y}" r="{radius}" fill="{color}"/>'


def rect(x, y, width, height, color, radius=12, rim=None):
    stroke = f' stroke="{rim}" stroke-width="10"' if rim else ""
    return f'<rect x="{x}" y="{y}" width="{width}" height="{height}" rx="{radius}" fill="{color}"{stroke}/>'


def path(points, color=INK, width=19):
    data = "M" + " L".join(f"{x} {y}" for x, y in points)
    return f'<path d="{data}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


def sign(kind, x, y, radius=50, color=INK, width=20):
    if kind == "=":
        return path([(x-radius, y-radius/2), (x+radius, y-radius/2)], color, width) + path(
            [(x-radius, y+radius/2), (x+radius, y+radius/2)], color, width
        )
    flip = 1 if kind == ">" else -1
    return path([(x-radius*flip, y-radius), (x+radius*flip, y), (x-radius*flip, y+radius)], color, width)


def number(value, x, y, size=100):
    return (
        f'<text x="{x}" y="{y}" dominant-baseline="middle" text-anchor="middle" '
        f'font-family="sans-serif" font-size="{size}" font-weight="bold" fill="{INK}">{value}</text>'
    )


def token(shape, x, y, radius, color):
    if shape == "dot":
        return circle(x, y, radius, color)
    if shape == "square":
        return rect(x-radius, y-radius, radius*2, radius*2, color)
    if shape == "diamond":
        return f'<polygon points="{x},{y-radius} {x+radius},{y} {x},{y+radius} {x-radius},{y}" fill="{color}"/>'
    if shape == "ring":
        return circle(x, y, radius, color) + circle(x, y, radius*.47, PAPER)
    if shape == "slot":
        return rect(x-radius, y-radius, radius*2, radius*2, "#fffaf0", 16, INK)
    points = [(x, y-radius), (x+radius, y+radius*.7), (x-radius, y+radius*.7)]
    return '<polygon points="' + " ".join(f"{a},{b}" for a, b in points) + f'" fill="{color}"/>'


def save(name, drawing, width=640, height=400, *, clear=False):
    ground = "" if clear else rect(0, 0, width, height, PAPER, 24)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}">{ground}{drawing}</svg>'
    with fitz.open("svg", svg.encode()) as source:
        svg_pdf = source.convert_to_pdf()
    with fitz.open("pdf", svg_pdf) as rendered:
        rendered[0].get_pixmap(alpha=clear).save(ASSETS / f"{name}.png")


def paired(top, bottom, *, shapes=("square", "dot"), colors=(BLUE, RUST), loose=False, relation=None, lower_radius=32):
    upper = [106 + i*106 for i in range(top)]
    lower = [106 + i*106 for i in range(bottom)]
    if loose:
        lower = [130, 511] if bottom == 2 else [87+i*112 for i in range(bottom)]
    result = ""
    if not loose:
        for x in upper[:min(top, bottom)]:
            result += path([(x, 139), (x, 202)], "#748f90", 11)
    for y, row, shape, color in [(105, upper, shapes[0], colors[0]), (232, lower, shapes[1], colors[1])]:
        for x in row:
            result += token(shape, x, y, lower_radius if y == 232 else 32, color)
    if relation:
        result += number(top, 196, 340, 88) + sign(relation, 320, 329, 35) + number(bottom, 444, 340, 88)
    return result


def board(count, shape, color=BLUE):
    return "".join(token(shape, 106+i*105, 187, 39, color) for i in range(count))


def sign_grid(kind):
    grid = rect(153, 26, 334, 334, "#fffefa", 4, INK)
    grid += path([(320, 26),(320, 360)], "#b3a98c", 5)
    grid += path([(153, 193),(487, 193)], "#b3a98c", 5)
    return grid + sign(kind, 237, 195, 63, RUST, 24)


def shoot_card(left, right):
    marks = ""
    for quantity, origin, color in [(left, 45, BLUE), (right, 179, RUST)]:
        for i in range(quantity):
            x, y = origin+(i%3)*24, 45+(i//3)*28
            marks += circle(x, y, 10, color)
    return marks


def main():
    save("line-up", paired(4, 2))
    save("spread-same-counts", paired(4, 2, loose=True))
    save("large-spread-circles", paired(4, 2, loose=True, lower_radius=57))
    save("four-greater-two", paired(4, 2, relation=">"))
    save("two-less-four", paired(2, 4, shapes=("dot", "square"), colors=(RUST, BLUE), relation="<"))
    save("pairs-all-filled", paired(4, 4, relation="="))
    for name, kind in [("greater", ">"), ("less", "<"), ("equal", "=")]:
        save("write-"+name, sign_grid(kind))
        save("sign-"+name, sign(kind, 110, 90, 53, INK, 27), 220, 180)
    save("one-and-two-less-than-three", paired(1, 3, relation="<"))
    save("two-less-than-three", paired(2, 3, relation="<"))
    save("three-against-three", paired(3, 3, shapes=("triangle", "ring"), relation="="))
    save("five-against-three", paired(5, 3, shapes=("triangle", "ring"), relation=">"))
    save("slots-alone", paired(4, 3, shapes=("diamond", "slot"), loose=True))
    save("slot-results", paired(4, 3, shapes=("diamond", "slot")))
    save("home-compare", paired(3, 2, shapes=("diamond", "ring")))
    for name, a, b in [("equal-22",2,2),("equal-24",2,4),("equal-52",5,2),("stamp",3,5)]:
        save("quiz-"+name, paired(a, b, shapes=("ring", "triangle"), loose=True))
    save("quiz-reverse", number(5, 190, 210, 142) + number(1, 455, 210, 142))
    for name, a, b in [("slot-25",2,5),("slot-33",3,3),("slot-53",5,3)]:
        save("quiz-"+name, paired(a, b, shapes=("square", "slot"), loose=True))
    save("quiz-pair-task", token("ring", 235, 200, 60, BLUE) + path([(304,200),(335,200)]) + token("triangle", 405, 200, 60, RUST))
    save("quiz-capacity-task", token("square", 210, 200, 53, BLUE) + token("slot", 405, 200, 70, INK))
    save("quiz-limit", board(4, "diamond"))
    for name, a, b in [("limit-15",1,5),("limit-12",1,2),("limit-34",3,4)]:
        save("quiz-"+name, paired(a, b, shapes=("square", "triangle"), loose=True))
    for a, b in [(1, 3), (3, 1), (2, 2), (2, 5), (5, 3), (4, 4), (2, 1)]:
        save(f"shot-{a}{b}", shoot_card(a, b), 280, 110)


if __name__ == "__main__":
    main()
