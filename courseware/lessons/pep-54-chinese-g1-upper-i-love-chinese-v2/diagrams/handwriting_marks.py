"""Draw a readable completed 人 beside actual pencil tips in authored images."""

from pathlib import Path

from PIL import Image, ImageDraw


# The generated crops deliberately had no lettering. These are exact
# two-stroke instructional marks added only within their blank paper.
PLACEMENT = {
    'write-picture': ((130, 341, 33), (174, 342, 31)),
    'quiz-writing': ((113, 276, 24), (144, 276, 26)),
    'school-write-library': ((130, 333, 28), (165, 334, 29)),
}


def prepare(original, output):
    for key, positions in PLACEMENT.items():
        with Image.open(original / f'{key}.png') as source:
            canvas = source.convert('RGB')
        ink = ImageDraw.Draw(canvas)
        for x, y, size in positions:
            middle = x + size * .48
            bottom = y + size * .80
            pressure = max(3, round(size * .105))
            ink.line(((middle + size * .1, y), (middle, y + size * .38), (x, bottom)),
                     fill='#514739', width=pressure, joint='curve')
            ink.line(((middle, y + size * .31), (middle + size * .11, y + size * .52),
                      (x + size, bottom)), fill='#514739', width=pressure, joint='curve')
        canvas.save(output / f'{key}.png', optimize=True)


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--original', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    options = parser.parse_args()
    if options.original.resolve() == options.output.resolve():
        raise ValueError('Use a distinct output directory for the new revision')
    prepare(options.original, options.output)
