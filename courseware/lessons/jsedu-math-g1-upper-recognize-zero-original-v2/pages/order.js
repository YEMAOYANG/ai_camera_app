K.ready({ title: "从零起跳" });
const config = {
  "voiceLead": false,
  "levels": [
    {
      "startLabel": "0",
      "speed": 275,
      "route": [
        1,
        2,
        3
      ],
      "platforms": [
        [
          85,
          475,
          132,
          "start"
        ],
        [
          245,
          475,
          123,
          1
        ],
        [
          422,
          475,
          123,
          2
        ],
        [
          599,
          475,
          123,
          3
        ]
      ],
      "hints": [
        "找紧挨右边的下一块。",
        "脚落到下一块台面。"
      ],
      "prompt": null
    },
    {
      "startLabel": "0",
      "speed": 280,
      "route": [
        1,
        2,
        3,
        4
      ],
      "platforms": [
        [
          85,
          475,
          132,
          "start"
        ],
        [
          245,
          475,
          123,
          1
        ],
        [
          422,
          475,
          123,
          2
        ],
        [
          599,
          475,
          123,
          3
        ],
        [
          776,
          475,
          123,
          4
        ]
      ],
      "hints": [
        "找紧挨右边的下一块。",
        "脚落到下一块台面。"
      ],
      "prompt": null
    },
    {
      "startLabel": "0",
      "speed": 285,
      "route": [
        1,
        2,
        3,
        4,
        5
      ],
      "platforms": [
        [
          85,
          475,
          132,
          "start"
        ],
        [
          245,
          475,
          123,
          1
        ],
        [
          422,
          475,
          123,
          2
        ],
        [
          599,
          475,
          123,
          3
        ],
        [
          776,
          475,
          123,
          4
        ],
        [
          953,
          475,
          123,
          5
        ]
      ],
      "hints": [
        "找紧挨右边的下一块。",
        "脚落到下一块台面。"
      ],
      "prompt": null
    }
  ],
  "art": {
    "backdrop": "__IMG:rabbit-bank__",
    "frames": [
      "__IMG:rabbit-ready__",
      "__IMG:rabbit-run__",
      "__IMG:rabbit-jump__"
    ],
    "sticker": "__IMG:reward-leaf__"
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
const activity = K.gameTemplates.platformHop(config);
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
    const platforms = game.data.level.platforms.map(platform => platform[3]);
    const signature = platforms.join('|');
    if (rail.dataset.signature === signature) return;
    rail.dataset.signature = signature;
    rail.replaceChildren(...platforms.map(value => {
      const marker = document.createElement('span');
      marker.style.cssText = 'width:26px;text-align:center;font:700 21px/28px sans-serif;color:#173449';
      marker.textContent = value === 'start' ? '0' : String(value);
      return marker;
    }));
};
K.game(activity);
