K.ready({title: "接果串，装满两篮"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "capacity": [
        4,
        6
      ],
      "batches": [
        [
          4,
          1
        ],
        [
          2,
          1
        ],
        [
          2,
          1
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 3.5,
      "catchRadius": 135,
      "wind": 0
    },
    {
      "capacity": [
        5,
        5
      ],
      "batches": [
        [
          3,
          1
        ],
        [
          3,
          1
        ],
        [
          2,
          1
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 3.4,
      "catchRadius": 127,
      "wind": 0
    },
    {
      "capacity": [
        3,
        7
      ],
      "batches": [
        [
          3,
          1
        ],
        [
          3,
          1
        ],
        [
          1,
          1
        ],
        [
          1,
          1
        ],
        [
          1,
          1
        ],
        [
          1,
          1
        ]
      ],
      "seconds": 3.2,
      "catchRadius": 118,
      "wind": 0
    }
  ],
  "cues": [
    {
      "goal": "basket-0",
      "steps": [
        "basket-0",
        "basket-next",
        "basket-next",
        "basket-next"
      ],
      "hint": "basket-hint",
      "hint2": "basket-help",
      "praise": "basket-praise"
    },
    {
      "goal": "basket-1",
      "steps": [
        "basket-1",
        "basket-next",
        "basket-next",
        "basket-next"
      ],
      "hint": "basket-hint",
      "hint2": "basket-help",
      "praise": "basket-praise"
    },
    {
      "goal": "basket-2",
      "steps": [
        "basket-2",
        "basket-next",
        "basket-next",
        "basket-next",
        "basket-next",
        "basket-next"
      ],
      "hint": "basket-hint",
      "hint2": "basket-help",
      "praise": "basket-praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "fruit": "__IMG:orchard-fruit__"
    }
  }
};
const board = K.gameTemplates.orchardCatch(config);
const drawBoard = board.draw;
const activeTarget = document.getElementById('game-target');
const fruit = new Image();
fruit.src = config.art.icons.fruit;

function drawBaskets(canvas, level, world) {
  for (const [side, x] of [199, 1081].entries()) {
    canvas.fillStyle = '#fff2d7';
    canvas.fillRect(x - 128, 112, 256, 100);
    const capacity = level.capacity[side];
    const columns = Math.min(4, capacity > 4 ? Math.ceil(capacity / 2) : capacity);
    const twoRows = capacity > columns;
    for (let index = 0; index < capacity; index++) {
      const px = x + (index % columns - (columns - 1) / 2) * 57;
      const py = twoRows ? 137 + Math.floor(index / columns) * 50 : 162;
      const filled = index < world.fill[side];
      canvas.beginPath();
      canvas.arc(px, py, filled ? 25 : 21, 0, Math.PI * 2);
      canvas.fillStyle = filled ? '#ad484b' : '#e2d3b7';
      canvas.fill();
      canvas.strokeStyle = '#315c50';
      canvas.lineWidth = 4;
      canvas.stroke();
      if (filled) {
        canvas.beginPath();
        canvas.arc(px - 7, py - 7, 6, 0, Math.PI * 2);
        canvas.fillStyle = '#edb761';
        canvas.fill();
      }
    }
  }
}

function drawBunch(canvas, level, world) {
  const batch = level.batches[world.index];
  if (!batch || !fruit.complete || !fruit.naturalWidth) return;
  const {left, top, width, height} = activeTarget.style;
  const [x0, y0, w, h] = [left, top, width, height].map(Number.parseFloat);
  if (![x0, y0, w, h].every(Number.isFinite)) return;
  const count = batch[0];
  const tall = count > 2;
  const cardHeight = tall ? 124 : 86;
  const size = tall ? 52 : 64;
  const x = x0 + w / 2;
  const y = Math.max(y0 + h / 2, 229 + cardHeight / 2);
  canvas.fillStyle = '#fff5de';
  K.draw.rr(canvas, x - 92, y - cardHeight / 2, 184, cardHeight, 24);
  canvas.fill();
  for (let index = 0; index < count; index++) {
    const row = Math.floor(index / 2);
    const columns = Math.min(count - row * 2, 2);
    const px = x + (index % 2 - (columns - 1) / 2) * (size + 12);
    const py = y + (row - (tall ? 0.5 : 0)) * (size + 7);
    canvas.drawImage(fruit, px - size / 2, py - size / 2, size, size);
  }
}

board.draw = function drawMathBaskets(engine, canvas) {
  drawBoard(engine, canvas);
  const {level, w: world} = engine.data;
  if (!level || !world) return;
  drawBaskets(canvas, level, world);
  if (engine.state === 'play' || engine.state === 'between') drawBunch(canvas, level, world);
};

K.game(board);
