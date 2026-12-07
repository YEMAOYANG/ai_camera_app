K.ready({ title: "数量与零" });
const config = {
  "voiceLead": false,
  "levels": [
    {
      "queue": [
        "N0",
        "N1"
      ],
      "targets": [
        {
          "x": 417,
          "value": "Q0"
        },
        {
          "x": 640,
          "value": "Q2"
        },
        {
          "x": 863,
          "value": "Q1"
        }
      ],
      "pairs": [
        [
          "N0",
          "Q0"
        ],
        [
          "N1",
          "Q1"
        ],
        [
          "N2",
          "Q2"
        ],
        [
          "N3",
          "Q3"
        ]
      ],
      "speed": 386,
      "drift": 0,
      "targetWidth": 172,
      "targetHeight": 118,
      "symbol": "↔",
      "hints": [
        "单独数盘里的圆片。",
        "零要找空盘。"
      ]
    },
    {
      "queue": [
        "N1",
        "N2"
      ],
      "targets": [
        {
          "x": 417,
          "value": "Q2"
        },
        {
          "x": 640,
          "value": "Q1"
        },
        {
          "x": 863,
          "value": "Q0"
        }
      ],
      "pairs": [
        [
          "N0",
          "Q0"
        ],
        [
          "N1",
          "Q1"
        ],
        [
          "N2",
          "Q2"
        ],
        [
          "N3",
          "Q3"
        ]
      ],
      "speed": 386,
      "drift": 0,
      "targetWidth": 172,
      "targetHeight": 118,
      "symbol": "↔",
      "hints": [
        "单独数盘里的圆片。",
        "零要找空盘。"
      ]
    },
    {
      "queue": [
        "N0",
        "N3"
      ],
      "targets": [
        {
          "x": 417,
          "value": "Q3"
        },
        {
          "x": 640,
          "value": "Q0"
        },
        {
          "x": 863,
          "value": "Q2"
        }
      ],
      "pairs": [
        [
          "N0",
          "Q0"
        ],
        [
          "N1",
          "Q1"
        ],
        [
          "N2",
          "Q2"
        ],
        [
          "N3",
          "Q3"
        ]
      ],
      "speed": 386,
      "drift": 0,
      "targetWidth": 172,
      "targetHeight": 118,
      "symbol": "↔",
      "hints": [
        "单独数盘里的圆片。",
        "零要找空盘。"
      ]
    }
  ],
  "art": {
    "backdrop": "__IMG:marble-workshop__",
    "frames": [
      "__IMG:marble-frame__"
    ],
    "sticker": "__IMG:reward-leaf__",
    "icons": {
      "N0": "__IMG:digit-0__",
      "N1": "__IMG:digit-1__",
      "N2": "__IMG:digit-2__",
      "N3": "__IMG:digit-3__",
      "Q0": "__IMG:sample-0__",
      "Q1": "__IMG:sample-1__",
      "Q2": "__IMG:sample-2__",
      "Q3": "__IMG:sample-3__"
    }
  },
  "cues": [
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ]
};
const activity = K.gameTemplates.magnetMarbles(config);
const drawGame = activity.draw;
let rail;

// The extra row mirrors current game objects at narrow sizes. It neither
// changes the rules nor indicates which option the player should choose.
activity.draw = function drawWithReadableGuide(game, context) {
  drawGame(game, context);
  const board = game.canvas.getBoundingClientRect();
  if (!rail) {
    rail = document.createElement('div');
    rail.setAttribute('aria-hidden', 'true');
    rail.dataset.authoredVisual = 'zero-narrow-game-guide';
    rail.style.cssText = 'position:fixed;z-index:6;pointer-events:none;gap:3px;' +
      'background:#fff8de;border:1px solid #183449;border-radius:5px;align-items:center;justify-content:center';
    document.body.append(rail);
  }
  const world = game.data.w;
  const visible = Boolean(world && board.width > 0 && board.width < 390 &&
    (game.state === 'play' || game.state === 'between'));
  rail.style.display = visible ? 'flex' : 'none';
  if (!visible) return;
  rail.style.left = board.left + 'px';
  rail.style.top = Math.max(0, board.top - 33) + 'px';
  rail.style.width = board.width + 'px';
    const active = world.targets.filter(target => !target.used).map(target => target.value);
    const shot = game.data.level.queue[world.i];
    const signature = [shot, ...active].join('|');
    if (rail.dataset.signature === signature) return;
    rail.dataset.signature = signature;
    const items = active.map(value => config.art.icons[value]);
    if (shot) items.unshift(config.art.icons[shot]);
    rail.replaceChildren(...items.map((src, index) => {
      const image = new Image(41, 29);
      image.src = src;
      image.alt = '';
      if (shot && index === 0) image.style.marginRight = '11px';
      return image;
    }));
};
K.game(activity);
