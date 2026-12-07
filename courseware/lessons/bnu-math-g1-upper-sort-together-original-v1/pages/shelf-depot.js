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
          "token": "red-book",
          "group": "language"
        },
        {
          "x": 3,
          "y": 3,
          "token": "green-pad",
          "group": "math"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "red-pad",
          "group": "language"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "green-book",
          "group": "math"
        }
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
          "token": "red-pad",
          "group": "practice"
        },
        {
          "x": 4,
          "y": 4,
          "token": "green-book",
          "group": "text"
        },
        {
          "x": 3,
          "y": 3,
          "token": "red-book",
          "group": "text"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "green-pad",
          "group": "practice"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "red-book",
          "group": "text"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "green-book",
          "group": "text"
        }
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
          "token": "blue-eraser",
          "group": "cap"
        },
        {
          "x": 7,
          "y": 4,
          "token": "red-plain",
          "group": "plain"
        },
        {
          "x": 4,
          "y": 2,
          "token": "red-eraser",
          "group": "cap"
        },
        {
          "x": 4,
          "y": 5,
          "token": "blue-plain",
          "group": "plain"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "red-eraser",
          "group": "cap"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "blue-plain",
          "group": "plain"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "blue-eraser",
          "group": "cap"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "red-plain",
          "group": "plain"
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "depot-subject",
      "hint": "depot-hint",
      "hint2": "depot-help",
      "praise": "depot-done"
    },
    {
      "goal": "depot-use",
      "hint": "depot-hint",
      "hint2": "depot-help",
      "praise": "depot-done"
    },
    {
      "goal": "depot-eraser",
      "hint": "depot-hint",
      "hint2": "depot-help",
      "praise": "depot-done"
    }
  ],
  "art": {
    "frames": [
      "__IMG:sorting-cart__"
    ],
    "sticker": "__IMG:sort-badge__",
    "backdrop": "__IMG:sorting-room__",
    "icons": {
      "blue-eraser": "__IMG:blue-eraser__",
      "blue-plain": "__IMG:blue-plain__",
      "green-book": "__IMG:green-book__",
      "green-pad": "__IMG:green-pad__",
      "red-book": "__IMG:red-book__",
      "red-eraser": "__IMG:red-eraser__",
      "red-pad": "__IMG:red-pad__",
      "red-plain": "__IMG:red-plain__"
    }
  }
};
K.ready({title: "推车整理分组货架"});
const game = K.gameTemplates.sortingDepot(config);
const drawDepot = game.draw;
const comparisonImages = Object.fromEntries(Object.entries(config.art.icons).map(([key, url]) => {
  const image = new Image();
  image.src = url;
  return [key, image];
}));

game.draw = function drawPreparationCards(game, canvas) {
  drawDepot(game, canvas);
  const { level, w } = game.data;
  if (!level || !w?.state) return;
  const columns = level.map[0].length;
  const width = Math.min(w.ox - 23, 220);
  const height = Math.min(144, width - 12);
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
      canvas.fillStyle = "#fff5dc";
      canvas.fillRect(left, 35 + index * (height + 10), width, height);
      canvas.drawImage(image, left + (width - height) / 2, 35 + index * (height + 10), height, height);
    });
  }
};

K.game(game);
