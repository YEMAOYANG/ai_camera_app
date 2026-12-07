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
game.draw = (context, canvas) => {
  draw(context, canvas);
  const state = context.data?.w;
  if (!state) return;
  const acceptedTotal = state.fill[0] + state.fill[1];
  K.draw.rr(canvas, 473, 102, 334, 108, 19);
  canvas.fillStyle = '#fff7e4'; canvas.fill();
  canvas.strokeStyle = '#173c37'; canvas.lineWidth = 7; canvas.stroke();
  K.draw.text(canvas, '两篮合计', 569, 155, 32, '#173c37');
  K.draw.text(canvas, String(acceptedTotal), 715, 155, 82, '#173c37');
};
K.game(game);
