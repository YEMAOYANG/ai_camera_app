"""Draw a long flat card and a short thick block at the same scale."""

from pathlib import Path

from PIL import Image, ImageDraw


ASSETS = Path(__file__).resolve().parent / 'assets'
GROUND = 230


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


if __name__ == '__main__':
    main()
