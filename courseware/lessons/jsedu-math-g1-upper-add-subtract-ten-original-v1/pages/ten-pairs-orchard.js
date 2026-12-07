K.ready({"title": "ten-pairs-orchard"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "capacity": [
        2,
        8
      ],
      "batches": [
        [
          2,
          1
        ],
        [
          4,
          1
        ],
        [
          4,
          1
        ]
      ],
      "seconds": 2.91,
      "catchRadius": 135,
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
          4,
          1
        ]
      ],
      "seconds": 3.01,
      "catchRadius": 130,
      "wind": 0
    },
    {
      "capacity": [
        4,
        6
      ],
      "batches": [
        [
          4,
          2
        ],
        [
          2,
          1
        ],
        [
          4,
          0
        ]
      ],
      "seconds": 2.85,
      "catchRadius": 125,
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
          2,
          0
        ],
        [
          2,
          2
        ],
        [
          3,
          1
        ]
      ],
      "seconds": 2.75,
      "catchRadius": 120,
      "wind": 0
    }
  ],
  "cues": [
    {
      "goal": "group-0",
      "steps": [
        "group-0",
        "next",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "group-1",
      "steps": [
        "group-1",
        "next",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "group-2",
      "steps": [
        "group-2",
        "next",
        "next"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "group-3",
      "steps": [
        "group-3",
        "next",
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
const board=K.gameTemplates.orchardCatch(config);
const draw = board.draw;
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
    const columns = capacity > 4 ? 4 : capacity;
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
};


K.game(board);
