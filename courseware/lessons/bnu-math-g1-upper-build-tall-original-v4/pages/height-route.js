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
const rail = document.querySelector('#tall-height-rail');
document.body.append(rail);
const strip = rail.getContext('2d');
const foodColors = ['#a24637', '#215a85'];
game.draw = function drawTowerRail(runtime, context) {
  originalDraw(runtime, context);
  const w = runtime.data.w;
  const round = w?.model.rounds[w.round];
  rail.hidden = !round || !['play', 'between'].includes(runtime.state);
  if (rail.hidden) return;

  const frame = runtime.canvas.getBoundingClientRect();
  rail.style.left = Math.round(frame.left + (frame.width - rail.width) / 2) + 'px';
  strip.clearRect(0, 0, rail.width, rail.height);
  strip.fillStyle = '#fff1d5';
  strip.fillRect(0, 0, rail.width, rail.height);
  strip.strokeStyle = '#456256';
  strip.beginPath();
  strip.moveTo(8, 42);
  strip.lineTo(200, 42);
  strip.stroke();

  const foods = [...round.foods].sort(([a], [b]) => a % 10 - b % 10);
  const towers = [[w.ref, 40, '#243c31'], ...foods.map(([cell, value], i) => {
    const x = 234 + (cell % 10) * 80;
    context.fillStyle = foodColors[i];
    context.beginPath();
    context.arc(x, 164 + Math.floor(cell / 10) * 80, 11, 0, Math.PI * 2);
    context.fill();
    return [value, 106 + i * 60, foodColors[i]];
  })];
  towers.forEach(([units, x, color]) => {
    const height = units * 5;
    strip.fillStyle = '#39796a';
    strip.fillRect(x - 13, 42 - height, 26, height);
    strip.strokeStyle = '#203e34';
    strip.strokeRect(x - 13, 42 - height, 26, height);
    strip.fillStyle = color;
    strip.beginPath();
    strip.arc(x, 48, 4, 0, Math.PI * 2);
    strip.fill();
  });
};
K.game(game);
