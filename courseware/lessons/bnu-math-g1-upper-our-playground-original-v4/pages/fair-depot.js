const config = {
  "voiceLead": true,
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "feet-aligned",
          "group": "ready"
        },
        {
          "x": 3,
          "y": 3,
          "token": "feet-shifted",
          "group": "fix"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "feet-aligned",
          "group": "ready"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "feet-shifted",
          "group": "fix"
        }
      ],
      "hints": [
        "看看两张卡的脚下，是共用一条线，还是脚底错开？",
        "先认清脚底的位置，再把比较卡推到对应的准备区。"
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..#....#",
        "#.S.....#",
        "#.......#",
        "#########"
      ],
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "ropes-aligned",
          "group": "ready"
        },
        {
          "x": 4,
          "y": 4,
          "token": "ropes-shifted",
          "group": "fix"
        },
        {
          "x": 3,
          "y": 3,
          "token": "jump-shifted",
          "group": "fix"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "ropes-aligned",
          "group": "ready"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "jump-shifted",
          "group": "fix"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "ropes-shifted",
          "group": "fix"
        }
      ],
      "hints": [
        "遇到墙，绕到物件的另一边再推。",
        "车能推不能拉。按回转按钮可以撤回一步。"
      ]
    },
    {
      "map": [
        "##########",
        "#........#",
        "#..#.....#",
        "#.S......#",
        "#....#...#",
        "#........#",
        "##########"
      ],
      "step": 0.19,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "feet-aligned",
          "group": "ready"
        },
        {
          "x": 7,
          "y": 4,
          "token": "trail-good",
          "group": "ready"
        },
        {
          "x": 4,
          "y": 2,
          "token": "trail-gap",
          "group": "fix"
        },
        {
          "x": 4,
          "y": 5,
          "token": "dots-shifted",
          "group": "fix"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "jump-aligned",
          "group": "ready"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "trail-good",
          "group": "ready"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "trail-gap",
          "group": "fix"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "dots-shifted",
          "group": "fix"
        }
      ],
      "hints": [
        "先给别的物件留出路，再决定推哪一件。",
        "从不同方向看看还能不能推。没有可撤回的步骤时，按回转按钮重来。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-first",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-second",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-third",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    }
  ],
  "art": {
    "frames": [
      "__IMG:sort-cart__"
    ],
    "sticker": "__IMG:play-sticker__",
    "backdrop": "__IMG:depot-background__",
    "icons": {
      "dots-shifted": "__IMG:dots-shifted__",
      "feet-aligned": "__IMG:feet-aligned__",
      "feet-shifted": "__IMG:feet-shifted__",
      "jump-aligned": "__IMG:jump-aligned__",
      "jump-shifted": "__IMG:jump-shifted__",
      "ropes-aligned": "__IMG:ropes-aligned__",
      "ropes-shifted": "__IMG:ropes-shifted__",
      "trail-gap": "__IMG:trail-gap__",
      "trail-good": "__IMG:trail-good__"
    }
  }
};
K.ready({title: "推车整理比较卡"});
const depot = K.gameTemplates.sortingDepot(config);
const drawDepot = depot.draw;
const comparisonImages = Object.fromEntries(Object.entries(config.art.icons).map(([key, url]) => {
  const image = new Image();
  image.src = url;
  return [key, image];
}));

depot.draw = function drawPreparationCards(game, canvas) {
  drawDepot(game, canvas);
  const { level, w } = game.data;
  if (!level || !w?.state) return;
  const columns = level.map[0].length;
  const width = Math.min(w.ox - 23, 240);
  const height = Math.round(width * 0.67);
  const position = cell => cell < 0 ? -1 - cell : cell;
  const sortByPosition = (a, b) => a.cell - b.cell;
  const activeItems = level.items.map((item, index) => ({
    token: item.token, cell: w.state.items[index]
  })).filter(item => item.cell >= 0).sort(sortByPosition);
  const samples = level.docks.map(dock => ({
    token: dock.sample, cell: dock.y * columns + dock.x
  })).filter(dock => !w.state.items.some(cell => cell < 0 && position(cell) === dock.cell))
    .sort(sortByPosition);

  // Left: loose cards in board order. Right: empty preparation areas in
  // board order. Spacing is uniform and carries no choice/correctness signal.
  for (const [cards, left] of [[activeItems, 8], [samples, 1272 - width]]) {
    cards.forEach(({token}, index) => {
      const image = comparisonImages[token];
      if (!image?.naturalWidth) return;
      canvas.drawImage(image, left, 50 + index * (height + 9), width, height);
    });
  }
};
K.game(depot);
