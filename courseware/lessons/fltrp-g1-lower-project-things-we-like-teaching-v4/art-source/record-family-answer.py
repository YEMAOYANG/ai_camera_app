"""Draw the exact mark beside the kite on an example survey sheet."""

from pathlib import Path
import runpy

from PIL import Image, ImageDraw


def survey_sheet():
    symbols = runpy.run_path(str(Path(__file__).with_name('visual-symbols.py')))
    page = Image.new('RGB', (520, 260), symbols['CREAM'])
    draw = ImageDraw.Draw(page)
    draw.rounded_rectangle((18, 15, 501, 244), radius=22, outline=symbols['INK'], width=5)

    kite = ((150, 48), (225, 112), (150, 171), (75, 112))
    draw.polygon(kite, fill='#d65542', outline='#963831', width=5)
    draw.line(((150, 48), (150, 171)), fill='#fff3de', width=4)
    draw.line(((75, 112), (225, 112)), fill='#fff3de', width=4)
    draw.line(((150, 171), (135, 188), (152, 206), (137, 225)), fill='#963831', width=5)

    same_classroom_no_mark = symbols['vote_mark'](False).crop((33, 70, 205, 224))
    page.paste(same_classroom_no_mark, (283, 57))
    return page
