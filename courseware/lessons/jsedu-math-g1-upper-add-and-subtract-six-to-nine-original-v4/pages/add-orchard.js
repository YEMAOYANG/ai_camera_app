K.ready({"title": "两篮合起来"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "capacity": [
        2,
        4
      ],
      "batches": [
        [
          2,
          1
        ],
        [
          3,
          1
        ],
        [
          1,
          1
        ]
      ],
      "seconds": 2.9,
      "catchRadius": 132,
      "wind": 0
    },
    {
      "capacity": [
        3,
        4
      ],
      "batches": [
        [
          3,
          1
        ],
        [
          4,
          1
        ]
      ],
      "seconds": 3.05,
      "catchRadius": 127,
      "wind": 0
    },
    {
      "capacity": [
        3,
        5
      ],
      "batches": [
        [
          2,
          2
        ],
        [
          3,
          1
        ],
        [
          3,
          0
        ]
      ],
      "seconds": 2.82,
      "catchRadius": 122,
      "wind": 0
    },
    {
      "capacity": [
        4,
        5
      ],
      "batches": [
        [
          4,
          1
        ],
        [
          3,
          0
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 2.7,
      "catchRadius": 117,
      "wind": 0
    }
  ],
  "cues": [
    {
      "goal": "combine-0",
      "steps": [
        "combine-0",
        "next",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "combine-1",
      "steps": [
        "combine-1",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "combine-2",
      "steps": [
        "combine-2",
        "next",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "combine-3",
      "steps": [
        "combine-3",
        "next",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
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
const draw = board.draw;
const fruitArt = new Image();
fruitArt.src = config.art.icons.fruit;
const activeTarget = document.getElementById('game-target');

function bunchPictureSlots(quantity) {
  const height = quantity > 2 ? 124 : 86;
  const size = quantity > 2 ? 52 : 64;
  const slots = Array.from({length: quantity}, (_, index) => {
    const row = Math.floor(index / 2);
    const countInRow = Math.min(quantity - row * 2, 2);
    return {
      x: (index % 2 - (countInRow - 1) / 2) * (size + 12),
      y: (row - (quantity > 2 ? 0.5 : 0)) * (size + 7),
      size
    };
  });
  return {height, slots};
}

function drawActiveBunch(canvas, level, state) {
  const batch = level.batches[state.index];
  const left = Number.parseFloat(activeTarget.style.left);
  const top = Number.parseFloat(activeTarget.style.top);
  const width = Number.parseFloat(activeTarget.style.width);
  const height = Number.parseFloat(activeTarget.style.height);
  if (!batch || !fruitArt.complete || !fruitArt.naturalWidth
      || ![left, top, width, height].every(Number.isFinite)) return;
  const x = left + width / 2;
  const picture = bunchPictureSlots(batch[0]);
  // Keep the enlarged bunch below the fixed basket row at the start of a drop.
  const y = Math.max(top + height / 2, 229 + picture.height / 2);
  canvas.fillStyle = '#fff5de';
  K.draw.rr(canvas, x - 92, y - picture.height / 2, 184, picture.height, 24);
  canvas.fill();
  for (const apple of picture.slots) {
    canvas.drawImage(fruitArt, x + apple.x - apple.size / 2, y + apple.y - apple.size / 2,
      apple.size, apple.size);
  }
}

board.draw = function drawReadableBaskets(engine, canvas) {
  draw(engine, canvas);
  const level = engine.data.level;
  const state = engine.data.w;
  if (!level || !state) return;
  // Replace the tiny slot marks in the original basket interior, using its actual capacity and fill.
  for (const [side, x] of [199, 1081].entries()) {
    canvas.fillStyle = '#fff2d7';
    canvas.fillRect(x - 128, 112, 256, 100);
    const capacity = level.capacity[side];
    const columns = capacity > 4 ? 3 : capacity;
    for (let i = 0; i < capacity; i++) {
      const px = x + (i % columns - (columns - 1) / 2) * 58;
      const py = capacity > 4 ? 135 + Math.floor(i / columns) * 48 : 162;
      canvas.beginPath();
      canvas.arc(px, py, 22, 0, Math.PI * 2);
      canvas.fillStyle = i < state.fill[side] ? '#ad484b' : '#e2d3b7';
      canvas.fill();
      canvas.strokeStyle = '#315c50';
      canvas.lineWidth = 4;
      canvas.stroke();
      if (i < state.fill[side]) {
        canvas.beginPath();
        canvas.arc(px - 7, py - 7, 6, 0, Math.PI * 2);
        canvas.fillStyle = '#edb761';
        canvas.fill();
      }
    }
  }
  if (engine.state === 'play' || engine.state === 'between') {
    drawActiveBunch(canvas, level, state);
  }
};

K.game(board);
