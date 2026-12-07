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
const basketCenters = [235, 1045];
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
    const width = columns * 59 + 16;
    canvas.fillStyle = '#fff2d7';
    canvas.fillRect(center - width / 2, 85, width, rows * 56 + 8);
    for (let index = 0; index < count; index++) {
      const left = center - columns * 59 / 2 + (index % columns) * 59;
      const top = 91 + Math.floor(index / columns) * 56;
      canvas.strokeStyle = '#6c5437';
      canvas.lineWidth = 3;
      canvas.strokeRect(left + 3, top + 3, 54, 50);
      if (index < state.fill[basket]) {
        canvas.drawImage(fishIcon, left, top - 3, 60, 60);
      }
    }
  }
  const batch = level.batches[state.index];
  if (!batch) return;
  const [count, lane] = batch;
  const x = laneCenters[lane] + Math.sin(Math.PI * state.fall) * (level.wind || 0);
  const y = 259 + 232 * state.fall - 33;
  canvas.fillStyle = '#fff2d7';
  canvas.fillRect(x - count * 32 - 5, y, count * 64 + 10, 63);
  drawFish(canvas, x, y, count, 68, 64);
};
K.game(game);
