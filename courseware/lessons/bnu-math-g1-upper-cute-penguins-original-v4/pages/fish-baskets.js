K.ready({"title": "送进两个鱼篮"});
const config = {
  "voiceLead": true,
  "levels": [
    {
      "capacity": [
        2,
        3
      ],
      "batches": [
        [
          2,
          0
        ],
        [
          3,
          1
        ]
      ],
      "seconds": 6.3,
      "catchRadius": 132
    },
    {
      "capacity": [
        4,
        2
      ],
      "batches": [
        [
          2,
          2
        ],
        [
          2,
          0
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 5.9,
      "catchRadius": 127
    },
    {
      "capacity": [
        3,
        4
      ],
      "batches": [
        [
          2,
          0
        ],
        [
          3,
          2
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 5.4,
      "catchRadius": 122
    },
    {
      "capacity": [
        4,
        6
      ],
      "batches": [
        [
          3,
          0
        ],
        [
          2,
          1
        ],
        [
          1,
          2
        ],
        [
          2,
          1
        ],
        [
          2,
          0
        ]
      ],
      "seconds": 5.0,
      "catchRadius": 117
    }
  ],
  "cues": [
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:snow__",
    "sticker": "__IMG:penguin__",
    "frames": [
      "__IMG:cart__"
    ],
    "icons": {
      "fruit": "__IMG:fish__"
    }
  },
  "doneText": "全都安顿好啦。"
};
const fishIcon = new Image();
fishIcon.src = config.art.icons.fruit;
const game = K.gameTemplates.orchardCatch(config);
const drawFishing = game.draw;
const laneCenters = [350, 640, 930];
const basketCenters = [199, 1081];
function drawFish(canvas, center, top, count, size, gap) {
  for (let index = 0; index < count; index++) {
    const left = center + (index - (count - 1) / 2) * gap - size / 2;
    canvas.drawImage(fishIcon, left, top, size, size);
  }
}
game.draw = function drawVisibleCatch(engine, canvas) {
  drawFishing(engine, canvas);
  const {level, w: state} = engine.data;
  if (!level || !state || !fishIcon.naturalWidth) return;
  for (const [basket, center] of basketCenters.entries()) {
    const count = level.capacity[basket];
    const columns = Math.min(count, 4);
    const rows = Math.ceil(count / columns);
    canvas.fillStyle = '#fff2d7';
    canvas.fillRect(center - 139, 111, 278, 102);
    const cellHeight = rows === 1 ? 64 : 48;
    const firstRow = rows === 1 ? 130 : 113;
    for (let index = 0; index < count; index++) {
      const left = center - columns * 59 / 2 + (index % columns) * 59;
      const top = firstRow + Math.floor(index / columns) * cellHeight;
      canvas.strokeStyle = '#6c5437';
      canvas.lineWidth = 3;
      canvas.strokeRect(left + 3, top + 3, 54, cellHeight - 7);
      if (index < state.fill[basket]) {
        const size = rows === 1 ? 60 : 53;
        canvas.drawImage(fishIcon, left + (59 - size) / 2, top + (cellHeight - size) / 2, size, size);
      }
    }
  }
  const batch = level.batches[state.index];
  if (!batch) return;
  const [count, lane] = batch;
  const x = laneCenters[lane] + Math.sin(Math.PI * state.fall) * (level.wind || 0);
  const y = 259 + 232 * state.fall - 39;
  canvas.fillStyle = '#fff2d7';
  const width = Math.max(116, count * 64 + 10);
  canvas.fillRect(x - width / 2, y, width, 78);
  drawFish(canvas, x, y + 5, count, 68, 64);
};
K.game(game);
