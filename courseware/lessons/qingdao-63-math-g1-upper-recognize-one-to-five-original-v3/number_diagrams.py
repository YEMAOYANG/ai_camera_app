"""Render original teaching diagrams for quantities, beads and digit strokes."""

from math import hypot
from pathlib import Path
from xml.sax.saxutils import escape

import fitz
from PIL import Image, ImageDraw, ImageOps

ASSETS = Path(__file__).parent / "assets"
INK = "#20484d"
MUTED = "#45666a"
RED = "#bd3929"
BEAD = "#276b6d"
PAPER = "#fff6db"

# Trajectories trace the directions visible in the textbook, on a newly drawn grid.
STROKES = {
    1: ("M 196 34 L 105 332",),
    2: ("M 83 95 C 107 14 212 16 224 89 C 233 151 146 245 80 328 L 226 328",),
    3: ("M 75 81 C 115 18 217 24 219 99 C 219 146 186 173 143 177 C 199 174 234 208 230 263 C 224 331 120 370 69 305",),
    4: ("M 181 39 L 69 246 L 245 246", "M 221 93 L 143 333"),
    5: ("M 109 38 L 71 175 C 156 119 234 171 231 247 C 229 329 130 366 69 315", "M 111 43 L 227 43"),
}

STARTS = {1: ((196, 34),), 2: ((83, 95),), 3: ((75, 81),),
          4: ((181, 39), (221, 93)), 5: ((109, 38), (111, 43))}


# Cubic end tangents point away from the last control point, as lines do.
ENDS = {
    1: (((196, 34), (105, 332)),),
    2: (((80, 328), (226, 328)),),
    3: (((120, 370), (69, 305)),),
    4: (((69, 246), (245, 246)), ((221, 93), (143, 333))),
    5: (((130, 366), (69, 315)), ((111, 43), (227, 43))),
}


def arrow_tip(previous, tip, marker_length=31, half_width=13):
    x, y = tip
    dx, dy = x - previous[0], y - previous[1]
    length = hypot(dx, dy)
    ux, uy = dx / length, dy / length
    base_x, base_y = x - marker_length * ux, y - marker_length * uy
    sides = [(base_x - half_width * uy, base_y + half_width * ux),
             (base_x + half_width * uy, base_y - half_width * ux)]
    points = " ".join(f"{px:.2f},{py:.2f}" for px, py in ((x, y), *sides))
    return f'<polygon points="{points}" fill="{RED}"/>'


def svg(label, body, width=960, height=512):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="{escape(label)}">'
        f'<rect width="{width}" height="{height}" rx="24" fill="{PAPER}"/>{body}</svg>\n'
    )


def bead_row(count, new=False):
    assert 1 <= count <= 5
    frame = f'<path d="M102 363 V157 H866" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/>'
    rod = f'<path d="M105 245 H854" stroke="{MUTED}" stroke-width="10" stroke-linecap="round"/>'
    beads = []
    for step in range(count):
        fill = RED if new and step == count - 1 else BEAD
        beads.append(f'<ellipse cx="{180 + step * 112}" cy="245" rx="45" ry="57" fill="{fill}" stroke="{INK}" stroke-width="5"/>')
    return svg(f"同一排的{count}颗数珠", frame + rod + "".join(beads))


def track_digit(number, current):
    size = 390
    compact = number in (4, 5)
    grid_start = ('<g transform="translate(30 29) scale(1.16)">' if compact
                  else '<g transform="translate(276 60)">')
    grid = (f'<rect width="{size}" height="{size}" fill="#fffdf1" stroke="{INK}" stroke-width="5"/>'
            f'<path d="M 0 195 H 390 M 195 0 V 390" stroke="{MUTED}" stroke-width="4" stroke-dasharray="12 11"/>')
    # This grid is taller than the 360-unit manuscript path. Its left half fits
    # the original left-half trajectories via horizontal-only scaling.
    parts = [grid_start, grid, '<g transform="translate(12 15) scale(.71 .98)">']
    for index, track in enumerate(STROKES[number]):
        if index > current:
            break
        emphasis = index == current
        color = RED if emphasis else INK
        parts.append(f'<path d="{track}" fill="none" stroke="{color}" stroke-width="{18 if compact else 12}" stroke-linecap="round" stroke-linejoin="round"/>')
        if emphasis:
            parts.append(arrow_tip(*ENDS[number][index], marker_length=39 if compact else 31, half_width=17 if compact else 13))
            start_x, start_y = STARTS[number][index]
            parts.append(f'<circle cx="{start_x}" cy="{start_y}" r="13" fill="{RED}" stroke="#fffdf1" stroke-width="4"/>')
    return svg(f"数字{number}的第{current + 1}笔", "".join(parts) + '</g></g>',
               width=512 if compact else 960, height=512)


def write_diagram(name, markup):
    with fitz.open("svg", markup.encode()) as diagram:
        diagram[0].get_pixmap(alpha=True).save(str(ASSETS / f"{name}.png"))


def materials(name, placements, marks=()):
    # The discrete cutouts are retained from the approved generation, while
    # item counts and locations are authored separately for this lesson.
    items = {}
    for kind in {"board", "grass", "disc"}:
        with Image.open(ASSETS / f"one-{kind}-cut.png") as original:
            items[kind] = ImageOps.contain(original.convert("RGBA"), (136, 138))
    page = Image.new("RGBA", (960, 512), PAPER)
    draw = ImageDraw.Draw(page)
    for kind, x, y in placements:
        icon = items[kind]
        page.alpha_composite(icon, (x - icon.width // 2, y - icon.height // 2))
    for x in marks:
        draw.ellipse((x - 27, 328, x + 27, 382), fill=BEAD)
    page.save(ASSETS / f"{name}.png")


def quantities():
    boards = [("board", x, 250) for x in (183, 485, 774)]
    mixed = boards + [("grass", 350, 108), ("grass", 686, 422),
                      ("disc", 315, 430), ("disc", 835, 124)]
    marks = [183, 485, 774]
    materials("mixed-materials", mixed)
    materials("marked-flags", mixed, marks)
    materials("three-flags", boards, marks)
    materials("three-pencils", [("grass", x, 250) for x in marks], marks)
    materials("one-object", [("disc", 480, 249)])
    materials("five-boards", [("board", x, 249) for x in (129, 302, 480, 658, 831)])
    materials("home-count", [("board", x, 155) for x in (170, 365, 580, 779)]
              + [("grass", x, 368) for x in (280, 652)])


def count_card(count, shape="dot"):
    points = [(265, 140), (480, 140), (695, 140), (380, 350), (585, 350)]
    if count <= 3:
        points = [(x, 240) for x in (282, 480, 678)][:count]
    if shape == "dot":
        marks = [f'<circle cx="{x}" cy="{y}" r="76" fill="{INK}"/>' for x, y in points[:count]]
    else:
        marks = [f'<rect x="{x - 72}" y="{y - 72}" width="144" height="144" rx="11" fill="{INK}"/>' for x, y in points[:count]]
    return svg(f"{count}个记号", "".join(marks))


def quiz_diagrams():
    for n in range(1, 6):
        write_diagram(f"dots-{n}", count_card(n))
        write_diagram(f"squares-{n}", count_card(n, "square"))
        write_diagram(f"digit-{n}", svg(str(n), f'<text x="480" y="400" font-family="Arial" font-size="390" font-weight="700" fill="{INK}" text-anchor="middle">{n}</text>'))
    mixed = (
        f'<circle cx="172" cy="142" r="70" fill="{INK}"/><circle cx="803" cy="361" r="70" fill="{INK}"/>'
        + "".join(f'<path d="M {x} {y - 73} l 75 140 h -150 Z" fill="{INK}"/>' for x, y in ((419, 142), (704, 139), (204, 350), (490, 356)))
    )
    write_diagram("quiz-mixed", svg("一些三角片和圆片", mixed))
    write_diagram("quiz-new-row", svg("另一排两枚并排的数片", f'<rect x="108" y="168" width="740" height="150" rx="70" fill="#e0dec2"/><circle cx="280" cy="244" r="57" fill="{INK}"/><circle cx="456" cy="244" r="57" fill="{INK}"/>'))
    write_diagram("quiz-two-narrow", svg("两根竖条", f'<path d="M330 138 V370 M625 138 V370" stroke="{INK}" stroke-width="87" stroke-linecap="round"/>'))
    # A new task asks the child to repair the end of a handwritten 2.
    # Every card uses one identical manuscript and one equal-length tail.
    grid = (f'<rect x="170" y="30" width="620" height="450" fill="#fffdf1" stroke="{INK}" stroke-width="6"/>'
            f'<path d="M 170 255 H 790 M 480 30 V 480" stroke="{MUTED}" stroke-width="4" stroke-dasharray="12 11"/>')
    manuscript = f'<path d="M 276 127 C 310 61 414 72 419 152 C 429 237 350 309 327 381" stroke="{INK}" stroke-width="17" fill="none" stroke-linecap="round"/>'
    join = (327, 381)
    for name, target in (("mistake", (390, 295)), ("down", (390, 467)),
                         ("left", (220, 381)), ("right", (434, 381))):
        x, y = target
        correction = f'<path d="M {join[0]} {join[1]} L {x} {y}" stroke="{RED}" stroke-width="17" fill="none"/>'
        write_diagram(f"quiz-repair-two-{name}", svg("写数末尾方向", grid + manuscript + correction + arrow_tip(join, target)))


def main():
    ASSETS.mkdir(exist_ok=True)
    quantities()
    quiz_diagrams()
    for count in range(1, 6):
        write_diagram(f"beads-{count}", bead_row(count, new=count > 1))
        if count < 5:
            write_diagram(f"beads-before-{count}", bead_row(count))
        for stroke_index in range(len(STROKES[count])):
            write_diagram(f"write-{count}-step-{stroke_index + 1}", track_digit(count, stroke_index))


if __name__ == "__main__":
    main()
