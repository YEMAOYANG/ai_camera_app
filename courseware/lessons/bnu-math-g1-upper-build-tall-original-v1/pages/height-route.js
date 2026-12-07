const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "start": 3,
      "display": "cards",
      "seconds": 0.88,
      "walls": [],
      "rounds": [
        {
          "relation": "gt",
          "foods": [
            [
              5,
              4,
              5
            ],
            [
              3,
              4,
              2
            ]
          ]
        },
        {
          "relation": "gt",
          "foods": [
            [
              6,
              3,
              7
            ],
            [
              3,
              3,
              4
            ]
          ]
        }
      ]
    },
    {
      "start": 4,
      "display": "cards",
      "seconds": 0.78,
      "walls": [
        [
          5,
          3
        ]
      ],
      "rounds": [
        {
          "relation": "gt",
          "foods": [
            [
              5,
              4,
              6
            ],
            [
              7,
              4,
              3
            ]
          ]
        },
        {
          "relation": "gt",
          "foods": [
            [
              4,
              2,
              7
            ],
            [
              6,
              2,
              5
            ]
          ]
        }
      ]
    },
    {
      "start": 2,
      "display": "cards",
      "seconds": 0.68,
      "walls": [
        [
          6,
          3
        ],
        [
          5,
          2
        ]
      ],
      "rounds": [
        {
          "relation": "gt",
          "foods": [
            [
              5,
              4,
              4
            ],
            [
              2,
              4,
              2
            ]
          ]
        },
        {
          "relation": "gt",
          "foods": [
            [
              7,
              4,
              5
            ],
            [
              3,
              4,
              3
            ]
          ]
        },
        {
          "relation": "gt",
          "foods": [
            [
              7,
              2,
              7
            ],
            [
              2,
              2,
              4
            ]
          ]
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "height-cue",
      "steps": [
        "height-cue",
        "height-cue"
      ],
      "hint": "height-hint",
      "hint2": "height-help",
      "praise": "height-praise"
    },
    {
      "goal": "height-cue",
      "steps": [
        "height-cue",
        "height-cue"
      ],
      "hint": "height-hint",
      "hint2": "height-help",
      "praise": "height-praise"
    },
    {
      "goal": "height-cue",
      "steps": [
        "height-cue",
        "height-cue",
        "height-cue"
      ],
      "hint": "height-hint",
      "hint2": "height-help",
      "praise": "height-praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:snake-workshop__",
    "frames": ["__IMG:snake-head__"],
    "icons": {
      "2": "__IMG:tower-2__",
      "3": "__IMG:tower-3__",
      "4": "__IMG:tower-4__",
      "5": "__IMG:tower-5__",
      "6": "__IMG:tower-6__",
      "7": "__IMG:tower-7__"
    }
  }
};

K.ready({title: '带小蛇找更高的塔'});
const game = K.gameTemplates.compareSnake(config);
const originalDraw = game.draw;
const pictures = Object.fromEntries(Object.entries(config.art.icons).map(([key, url]) => {
  const image = new Image();
  image.src = url;
  return [key, image];
}));
game.draw = function drawTowerRail(runtime, context) {
  originalDraw(runtime, context);
  const world = runtime.data.w;
  const round = runtime.data.level?.rounds[world?.round];
  if (!round) return;
  // Show every tower at the same scale on one baseline. Dot colors bind
  // the comparison strip to board columns without marking the answer.
  const colors = ['#a24637', '#215a85', '#605083', '#905f27', '#39653f'];
  const foods = [...round.foods].sort((a, b) => a[0] % 10 - b[0] % 10);
  const rows = [[world.ref, 1127, '#243c31'], ...foods.map(([cell, value], i) => {
    const x = 234 + (cell % 10) * 80;
    context.fillStyle = colors[i];
    context.beginPath();
    context.arc(x, 116 + Math.floor(cell / 10) * 80, 8, 0, Math.PI * 2);
    context.fill();
    return [value, 480 + i * 202, colors[i]];
  })];
  rows.forEach(([key, x, color]) => {
    const picture = pictures[key];
    if (!picture?.naturalWidth) return;
    context.drawImage(picture, x - 36, 0, 72, 72);
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, 68, 6, 0, Math.PI * 2);
    context.fill();
  });
};
K.game(game);
