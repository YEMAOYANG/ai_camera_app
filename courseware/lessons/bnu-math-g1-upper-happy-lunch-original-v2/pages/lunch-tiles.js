const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "bottom": [
        null,
        "seat-2",
        null,
        "seat-3",
        null,
        "seat-4"
      ],
      "pieces": [
        "dish-2",
        "dish-3",
        "dish-4"
      ],
      "pairs": [
        [
          "dish-2",
          "seat-2"
        ],
        [
          "dish-3",
          "seat-3"
        ],
        [
          "dish-4",
          "seat-4"
        ]
      ],
      "interval": 1.75
    },
    {
      "bottom": [
        null,
        "seat-3",
        null,
        "seat-5",
        null,
        "seat-4"
      ],
      "pieces": [
        "dish-3",
        "dish-5",
        "dish-4"
      ],
      "pairs": [
        [
          "dish-3",
          "seat-3"
        ],
        [
          "dish-5",
          "seat-5"
        ],
        [
          "dish-4",
          "seat-4"
        ]
      ],
      "interval": 1.45
    },
    {
      "bottom": [
        null,
        "seat-6",
        null,
        "seat-4",
        null,
        "seat-5"
      ],
      "pieces": [
        "dish-6",
        "dish-4",
        "dish-5"
      ],
      "pairs": [
        [
          "dish-6",
          "seat-6"
        ],
        [
          "dish-4",
          "seat-4"
        ],
        [
          "dish-5",
          "seat-5"
        ]
      ],
      "interval": 1.27
    }
  ],
  "cues": [
    {
      "goal": "tile-start",
      "steps": [
        "tile-start",
        "tile-step",
        "tile-step"
      ],
      "hint": "tile-hint",
      "hint2": "tile-help",
      "praise": "tile-win"
    },
    {
      "goal": "tile-start",
      "steps": [
        "tile-start",
        "tile-step",
        "tile-step"
      ],
      "hint": "tile-hint",
      "hint2": "tile-help",
      "praise": "tile-win"
    },
    {
      "goal": "tile-start",
      "steps": [
        "tile-start",
        "tile-step",
        "tile-step"
      ],
      "hint": "tile-hint",
      "hint2": "tile-help",
      "praise": "tile-win"
    }
  ],
  "art": {
    "backdrop": "__IMG:pantry-background__",
    "sticker": "__IMG:lunch-sticker__",
    "frames": [],
    "icons": {
      "seat-2": "__IMG:seat-2__",
      "seat-3": "__IMG:seat-3__",
      "seat-4": "__IMG:seat-4__",
      "seat-5": "__IMG:seat-5__",
      "seat-6": "__IMG:seat-6__",
      "dish-2": "__IMG:dish-2__",
      "dish-3": "__IMG:dish-3__",
      "dish-4": "__IMG:dish-4__",
      "dish-5": "__IMG:dish-5__",
      "dish-6": "__IMG:dish-6__"
    }
  }
};
K.ready({title: "给客人恰好配够盘子"});
const game = K.gameTemplates.fallingTiles(config);

const drawTiles = game.draw;
const cards = Object.fromEntries(Object.entries(config.art.icons).map(([key, src]) => {
  const image = new Image();
  image.src = src;
  return [key, image];
}));

game.draw = function drawLunchTiles(engine, canvas) {
  drawTiles(engine, canvas);
  const {level, w} = engine.data;
  if (!level || !w) return;
  // Enlarge the current falling card and the actual bottom cards in their
  // left-to-right order. A match removes its corresponding preview.
  const active = cards[level.pieces[w.i]];
  if (active?.naturalWidth) canvas.drawImage(active, 50, 130, 342, 80);
  w.board.at(-1).filter(key => key?.startsWith('seat-')).forEach((key, index) => {
    const image = cards[key];
    if (image?.naturalWidth) canvas.drawImage(image, 901, 325 + index * 87, 342, 80);
  });
};
K.game(game);
