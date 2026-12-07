K.ready({title:"三串果子分次接"});
const config = {
  "title": "三串果子分次接",
  "sub": "看每串的数量，接住再记总数。",
  "doneText": "三串接齐",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "capacity": [
        6,
        2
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
        ]
      ],
      "seconds": 3.75,
      "catchRadius": 138,
      "wind": 0
    },
    {
      "capacity": [
        7,
        2
      ],
      "batches": [
        [
          4,
          0
        ],
        [
          3,
          1
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 3.35,
      "catchRadius": 130,
      "wind": 0
    },
    {
      "capacity": [
        7,
        1
      ],
      "batches": [
        [
          3,
          2
        ],
        [
          4,
          0
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 3.05,
      "catchRadius": 122,
      "wind": 0
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "fruit": "__IMG:orchard-fruit__"
    }
  },
  "cues": [
    {
      "goal": "goal0",
      "steps": [
        "goal0",
        "step0",
        "last0"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal1",
      "steps": [
        "goal1",
        "step1",
        "last1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal2",
      "steps": [
        "goal2",
        "step2",
        "last2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ]
};
const game = K.gameTemplates.orchardCatch(config);
const draw = game.draw;
const basketCenters = [199, 1081];
const landingCenters = [350, 640, 930];

function pill(canvas, x, y, width, height) {
  K.draw.rr(canvas, x, y, width, height, 17);
  canvas.fillStyle = '#fff7e4';
  canvas.fill();
  canvas.strokeStyle = '#173f3a';
  canvas.lineWidth = 7;
  canvas.stroke();
}

function countDot(canvas, x, y, filled, radius) {
  K.draw.circle(canvas, x, y, radius);
  canvas.fillStyle = filled ? '#a13e28' : '#fffdfa';
  canvas.fill();
  if (!filled) {
    canvas.strokeStyle = '#775d45';
    canvas.lineWidth = 6;
    canvas.stroke();
  }
}

game.draw = (context, canvas) => {
  draw(context, canvas);
  const data = context.data;
  const state = data?.w;
  if (!state) return;
  const {level} = data;
  for (const [side, centerX] of basketCenters.entries()) {
    const capacity = level.capacity[side];
    pill(canvas, centerX - 140, 105, 280, 115);
    const columns = Math.min(capacity, 4);
    const rowSpacing = 51;
    const slotSpacing = 65;
    for (let slot = 0; slot < capacity; slot++) {
      const x = centerX + ((slot % columns) - (columns - 1) / 2) * slotSpacing;
      const y = capacity > 4 ? 136 + Math.floor(slot / columns) * rowSpacing : 162;
      countDot(canvas, x, y, slot < state.fill[side], 23);
    }
  }
  const acceptedTotal = state.fill[0] + state.fill[1];
  pill(canvas, 456, 5, 368, 100);
  K.draw.text(canvas, '两篮合计', 550, 54, 41, '#173f3a');
  K.draw.text(canvas, String(acceptedTotal), 737, 54, 136, '#173f3a');

  const current = level.batches[state.index];
  if (!current) return;
  const [quantity, lane] = current;
  const fall = Math.min(1, Math.max(0, state.fall));
  const cx = landingCenters[lane] + Math.sin(Math.PI * fall) * (level.wind || 0);
  const cy = 259 + (491 - 259) * fall;
  const rows = Math.ceil(quantity / 2);
  const width = quantity === 1 ? 108 : 155;
  const height = rows === 1 ? 77 : 122;
  pill(canvas, cx - width / 2, cy - height / 2, width, height);
  for (let i = 0; i < quantity; i++) {
    const row = Math.floor(i / 2);
    const columns = Math.min(2, quantity - row * 2);
    countDot(canvas, cx + (i % 2 - (columns - 1) / 2) * 57, cy + (row - (rows - 1) / 2) * 51, true, 23);
  }
};
K.game(game);
