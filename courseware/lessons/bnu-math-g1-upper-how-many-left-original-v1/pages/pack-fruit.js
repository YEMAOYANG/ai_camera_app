const config = {
  "levels": [
    {
      "capacity": [
        2,
        3
      ],
      "batches": [
        [
          2,
          1
        ],
        [
          3,
          0
        ]
      ],
      "seconds": 4.7,
      "catchRadius": 143,
      "wind": 0
    },
    {
      "capacity": [
        1,
        3
      ],
      "batches": [
        [
          2,
          1
        ],
        [
          1,
          2
        ],
        [
          1,
          0
        ]
      ],
      "seconds": 4.0,
      "catchRadius": 118,
      "wind": 0
    },
    {
      "capacity": [
        2,
        2
      ],
      "batches": [
        [
          1,
          0
        ],
        [
          1,
          2
        ],
        [
          1,
          1
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 3.5,
      "catchRadius": 100,
      "wind": 38
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "p04-l1-goal",
      "hint": "p04-l1-hint",
      "hint2": "p04-l1-hint2",
      "praise": "p04-l1-praise"
    },
    {
      "goal": "p04-l2-goal",
      "hint": "p04-l2-hint",
      "hint2": "p04-l2-hint2",
      "praise": "p04-l2-praise"
    },
    {
      "goal": "p04-l3-goal",
      "hint": "p04-l3-hint",
      "hint2": "p04-l3-hint2",
      "praise": "p04-l3-praise"
    }
  ],
  "art": {
    "frames": [
      "__IMG:pack-cart__"
    ],
    "icons": {
      "fruit": "__IMG:prop-fruit__"
    },
    "backdrop": "__IMG:pack-stage__",
    "sticker": "__IMG:prop-fruit__"
  }
};

K.ready({title: '接果车：装走一部分', img: config.art.backdrop});
const activity = K.gameTemplates.orchardCatch(config);
const evidence = document.querySelector('#pack-evidence');
const stockDraw = activity.draw;
let lastFill = '';
activity.draw = (game, context) => {
  stockDraw(game, context);
  const world = game.data.w;
  const face = game.canvas.getBoundingClientRect();
  evidence.hidden = !world || !['play', 'between'].includes(game.state);
  if (evidence.hidden) return;
  evidence.style.left = face.left + 6 + 'px';
  const above = face.top - 30;
  evidence.style.top = Math.max(0, above) + 'px';
  const count = world.fill.join(',');
  if (count === lastFill) return;
  lastFill = count;
  evidence.replaceChildren(...world.fill.map((quantity, side) => {
    const bin = document.createElement('span');
    bin.append(side === 0 ? '←' : '•');
    for (let i = 0; i < quantity; i++) {
      const fruit = document.createElement('img');
      fruit.src = config.art.icons.fruit;
      fruit.alt = '';
      bin.append(fruit);
    }
    return bin;
  }));
};
K.game(activity);
