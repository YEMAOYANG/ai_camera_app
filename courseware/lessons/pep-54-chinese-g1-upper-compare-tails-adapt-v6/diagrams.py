"""Render the comparison diagrams and lay out crops of the approved animal art."""

import hashlib
from pathlib import Path

from PIL import Image, ImageDraw


ASSETS = Path(__file__).resolve().parent / 'assets'
GROUND = 230
ATLAS = ASSETS.parent / 'art-source/six-tail-studies-original.png'
ATLAS_SHA256 = 'b35e5c303371492ac1be3fbbd3fbe7ba75633824c8427ec723d997efc8e73567'
DUCK_PROFILE = ASSETS.parent / 'art-source/duck-tail-side-original.png'
DUCK_PROFILE_SHA256 = '6d03c4de99fa2fc825c6eb41805e4f50eea8f9dc710ac92ec8a72a836413b091'


def paste_photo(board, atlas, box, frame):
    left, top, width, height = frame
    photo = atlas.crop(box)
    photo.thumbnail((width - 10, height - 10), Image.Resampling.LANCZOS)
    board.paste(photo, (left + (width - photo.width) // 2, top + (height - photo.height) // 2))


def tail_photo_boards(atlas, duck_profile):
    feathers = Image.new('RGB', (990, 416), '#e8c293')
    # Source atlas bottom row is rooster, duck, peacock in 512px columns.
    boxes = ((8, 538, 500, 1003), (537, 715, 833, 894), (1035, 530, 1535, 998))
    for column, box in enumerate(boxes):
        left, top, right, bottom = box
        if not (column * 512 <= left < right <= (column + 1) * 512 and 512 <= top < bottom <= 1024):
            raise ValueError('Feather crop crosses its original animal cell')
        x = 8 + 328 * column
        ImageDraw.Draw(feathers).rectangle((x, 8, x + 316, 408), fill='#f5eddb')
        if column == 1:
            paste_photo(feathers, duck_profile, (255, 280, 1070, 755), (x, 8, 316, 400))
        else:
            paste_photo(feathers, atlas, box, (x, 8, 316, 400))
    feathers.save(ASSETS / 'feathers-compare-focused.png')

    # The same animals appear in both rows. Every local crop retains the tail attachment.
    full = ((565, 36, 998, 450), (1038, 42, 1528, 460), (8, 91, 492, 446))
    detail = ((584, 327, 765, 441), (1047, 54, 1340, 398), (8, 350, 325, 447))
    photos = Image.new('RGB', (960, 424), '#fff5df')
    for row, (boxes, fill) in enumerate(((full, '#496887'), (detail, '#b56937'))):
        y = 6 + 210 * row
        for column, box in enumerate(boxes):
            x = 6 + 320 * column
            ImageDraw.Draw(photos).rectangle((x, y, x + 308, y + 201), fill=fill)
            paste_photo(photos, atlas, box, (x + 3, y + 3, 302, 195))
    photos.save(ASSETS / 'orders-photo-rows-focused.png')


def comparison_object(length, height, colors):
    image = Image.new('RGB', (520, 270), '#fff3dc')
    drawing = ImageDraw.Draw(image)
    left = (520 - length - 38) // 2
    right = left + length
    top = GROUND - height
    depth_x, depth_y = 38, 52
    drawing.polygon(
        ((left, top), (left + depth_x, top - depth_y),
         (right + depth_x, top - depth_y), (right, top)),
        fill=colors[0], outline=colors[3], width=3,
    )
    drawing.polygon(
        ((right, top), (right + depth_x, top - depth_y),
         (right + depth_x, GROUND - depth_y), (right, GROUND)),
        fill=colors[1], outline=colors[3], width=3,
    )
    drawing.rectangle((left, top, right, GROUND),
                      fill=colors[2], outline=colors[3], width=3)
    return image


def main():
    card = comparison_object(310, 16, ('#ffaa56', '#d9742c', '#ed8e36', '#854410'))
    block = comparison_object(128, 112, ('#9bd4b9', '#43a680', '#66b891', '#276145'))
    card.save(ASSETS / 'long-flat-card.png')
    block.save(ASSETS / 'short-thick-block.png')
    if hashlib.sha256(ATLAS.read_bytes()).hexdigest() != ATLAS_SHA256:
        raise ValueError('Approved animal atlas SHA-256 mismatch')
    if hashlib.sha256(DUCK_PROFILE.read_bytes()).hexdigest() != DUCK_PROFILE_SHA256:
        raise ValueError('Duck profile ImageGen master SHA-256 mismatch')
    with Image.open(ATLAS) as image, Image.open(DUCK_PROFILE) as profile:
        tail_photo_boards(image.convert('RGB'), profile.convert('RGB'))


if __name__ == '__main__':
    main()
