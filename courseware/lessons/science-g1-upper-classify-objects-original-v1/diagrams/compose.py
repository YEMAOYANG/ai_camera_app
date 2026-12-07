from PIL import Image, ImageDraw, ImageOps

from classification import ASSETS, board, frame, inventory, transfer_symbol


def put(image, name, box):
    x, y, width, height = box
    with Image.open(ASSETS / f"{name}.png") as asset:
        prop = ImageOps.contain(asset.convert("RGBA"), (width, height))
    image.paste(prop, (x + (width-prop.width)//2, y + (height-prop.height)//2), prop)


def matrix(groups, horizontal=False):
    image, draw = board()
    left, top = 54, 65
    width = (1092 - 36*(len(groups)-1))//len(groups) if horizontal else 1092
    height = 510 if horizontal else (510 - 32*(len(groups)-1))//len(groups)
    for row, group in enumerate(groups):
        x = left + (width+36)*row if horizontal else left
        y = top if horizontal else top + (height+32)*row
        frame(draw, (x, y, x + width, y + height))
        if horizontal:
            cell = (height-40)//len(group)
            for i, name in enumerate(group):
                put(image, name, (x+18, y+20+i*cell, width-36, cell))
        else:
            cell = (width-40)//len(group)
            for i, name in enumerate(group):
                put(image, name, (x+20+i*cell, y+18, cell, height-36))
    return image


def matrix_two_standards():
    image, draw = board()
    standards = [
        [['blue-pencil', 'blue-case'], ['orange-pencil', 'orange-case']],
        [['blue-pencil', 'orange-pencil'], ['blue-case', 'orange-case']],
    ]
    marked_objects = ['blue-pencil', 'blue-case', 'orange-pencil', 'orange-case']
    from classification import symbol
    for col, grouping in enumerate(standards):
        x = 35 + col * 590
        for row, group in enumerate(grouping):
            y = 60 + row * 266
            frame(draw, (x, y, x + 540, y + 240))
            for i, name in enumerate(group):
                cell = x + i * 263
                index = marked_objects.index(name)
                symbol(draw, index, cell + 48, y + 47)
                put(image, name, (cell + 43, y + 62, 205, 150))
    return image


def choices(prefix, values):
    a, b, c, d = values
    layouts = (([a,b],[c,d]), ([a,c],[b,d]), ([a,d],[b,c]))
    for key, groups in zip("abc", layouts):
        matrix(groups).save(ASSETS / f"quiz-{prefix}-{key}.png")


if __name__ == '__main__':
    matrix([['blue-pencil','orange-pencil','blue-case']]).save(ASSETS / 'observe-board.png')
    matrix_two_standards().save(ASSETS / 'change-board.png')
    matrix([['ochre-short','blue-short'], ['ochre-long','blue-long']], horizontal=True).save(ASSETS / 'family-board.png')
    matrix([['orange-pencil','blue-case'], ['blue-pencil','orange-case']]).save(ASSETS / 'sort-cover.png')
    matrix([['orange-pencil'], ['blue-pencil','orange-case']]).save(ASSETS / 'pair-cover.png')
    choices('rule-colour', ('blue-disc','blue-square','ochre-disc','ochre-square'))
    choices('new-rule', ('green-pennant','green-badge','ochre-pennant','ochre-badge'))
    choices('home', ('blue-tote','ochre-carrier','blue-bin','ochre-bin'))
    rows = [(0,1,2,2),(0,1,1,3),(0,1,2,3)]
    for key, row in zip("abc", rows):
        image, draw = board()
        inventory(draw, [(0,1,2,3), row], transfer_symbol)
        image.save(ASSETS / f"quiz-missing-{key}.png")
