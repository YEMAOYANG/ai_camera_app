const config = {
  "levels": [
    {
      "start": 2,
      "seconds": 0.76,
      "display": "evidence",
      "walls": [],
      "rounds": [
        {
          "relation": "gt",
          "foods": [
            [
              5,
              3,
              4
            ],
            [
              7,
              4,
              1
            ]
          ]
        },
        {
          "relation": "gt",
          "foods": [
            [
              7,
              2,
              6
            ],
            [
              3,
              3,
              2
            ]
          ]
        }
      ]
    },
    {
      "start": 8,
      "seconds": 0.64,
      "display": "evidence",
      "walls": [
        [
          4,
          2
        ],
        [
          6,
          3
        ]
      ],
      "rounds": [
        {
          "relation": "lt",
          "foods": [
            [
              5,
              3,
              6
            ],
            [
              7,
              4,
              9
            ]
          ]
        },
        {
          "relation": "lt",
          "foods": [
            [
              3,
              2,
              4
            ],
            [
              7,
              2,
              7
            ]
          ]
        },
        {
          "relation": "lt",
          "foods": [
            [
              7,
              1,
              2
            ],
            [
              2,
              4,
              6
            ]
          ]
        }
      ]
    },
    {
      "start": 5,
      "seconds": 0.52,
      "display": "evidence",
      "walls": [
        [
          4,
          2
        ],
        [
          6,
          3
        ],
        [
          6,
          1
        ]
      ],
      "rounds": [
        {
          "relation": "eq",
          "foods": [
            [
              5,
              3,
              5
            ],
            [
              7,
              4,
              6
            ]
          ]
        },
        {
          "relation": "eq",
          "foods": [
            [
              3,
              2,
              5
            ],
            [
              7,
              2,
              4
            ]
          ]
        },
        {
          "relation": "eq",
          "foods": [
            [
              7,
              1,
              5
            ],
            [
              2,
              4,
              7
            ]
          ]
        }
      ]
    },
    {
      "start": 4,
      "seconds": 0.43,
      "display": "evidence",
      "walls": [
        [
          4,
          2
        ],
        [
          6,
          3
        ],
        [
          6,
          1
        ],
        [
          1,
          1
        ],
        [
          7,
          3
        ]
      ],
      "rounds": [
        {
          "relation": "gt",
          "foods": [
            [
              5,
              3,
              6
            ],
            [
              3,
              4,
              2
            ],
            [
              7,
              4,
              3
            ]
          ]
        },
        {
          "relation": "lt",
          "foods": [
            [
              3,
              2,
              3
            ],
            [
              7,
              2,
              8
            ],
            [
              5,
              1,
              7
            ]
          ]
        },
        {
          "relation": "eq",
          "foods": [
            [
              7,
              1,
              3
            ],
            [
              2,
              4,
              5
            ],
            [
              6,
              2,
              2
            ]
          ]
        },
        {
          "relation": "gt",
          "foods": [
            [
              4,
              1,
              7
            ],
            [
              2,
              2,
              2
            ],
            [
              8,
              3,
              1
            ]
          ]
        }
      ]
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "cues": [
    {
      "goal": "heavier",
      "steps": [
        "heavier",
        "heavier"
      ],
      "hint": "mass-hint",
      "hint2": "mass-help",
      "praise": "mass-win"
    },
    {
      "goal": "lighter",
      "steps": [
        "lighter",
        "lighter",
        "lighter"
      ],
      "hint": "mass-hint",
      "hint2": "mass-help",
      "praise": "mass-win"
    },
    {
      "goal": "equal",
      "steps": [
        "equal",
        "equal",
        "equal"
      ],
      "hint": "mass-hint",
      "hint2": "mass-help",
      "praise": "mass-win"
    },
    {
      "goal": "heavier",
      "steps": [
        "heavier",
        "lighter",
        "equal",
        "heavier"
      ],
      "hint": "mass-hint",
      "hint2": "mass-help",
      "praise": "mass-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:garden-snake__"
    ],
    "icons": {
      "1": "__IMG:weigh-sample-1__",
      "2": "__IMG:weigh-sample-2__",
      "3": "__IMG:weigh-sample-3__",
      "4": "__IMG:weigh-sample-4__",
      "5": "__IMG:weigh-sample-5__",
      "6": "__IMG:weigh-sample-6__",
      "7": "__IMG:weigh-sample-7__",
      "8": "__IMG:weigh-sample-8__",
      "9": "__IMG:weigh-sample-9__"
    },
    "backdrop": "__IMG:harvest-samples-stage__",
    "sticker": "__IMG:harvest-sticker__"
  }
};

K.ready({title: "按天平证据走菜园", img: config.art.backdrop});
const activity = K.gameTemplates.compareSnake(config);
const evidence = document.querySelector('#harvest-balance-evidence');
document.body.append(evidence);
const photos = Object.fromEntries(Object.entries(config.art.icons).map(([id, url]) => {
  const image = new Image();
  image.src = url;
  return [id, image];
}));

function evidenceRows(world) {
  const current = world.model.rounds[world.round];
  if (!current) return [];
  return Array.from(current.foods, ([position, candidate]) => ({
    position, candidate, reference: world.ref,
    tilt: Math.sign(candidate - world.ref)
  })).sort((left, right) => (left.position % 10) - (right.position % 10) || left.position - right.position);
}

function paintSample(ctx, sample, x, y) {
  const image = photos[sample];
  if (!image?.complete || !image.naturalWidth) return;
  const size = Math.min(22 / image.naturalWidth, 18 / image.naturalHeight);
  const w = image.naturalWidth * size, h = image.naturalHeight * size;
  ctx.drawImage(image, x - w / 2, y - h, w, h);
}

function paintBalance(ctx, row, x, y) {
  ctx.fillStyle = '#fff8e8';
  ctx.strokeStyle = '#325447';
  ctx.lineWidth = 1.5;
  ctx.fillRect(x, y, 57, 47);
  ctx.strokeRect(x, y, 57, 47);
  const left = x + 13, right = x + 44, center = x + 28.5;
  const leftHeight = y + 24 - row.tilt * 5, rightHeight = y + 24 + row.tilt * 5;
  paintSample(ctx, row.reference, left, leftHeight + 9);
  paintSample(ctx, row.candidate, right, rightHeight + 9);
  ctx.beginPath();
  ctx.moveTo(left, leftHeight);
  ctx.lineTo(right, rightHeight);
  ctx.moveTo(center, y + 24);
  ctx.lineTo(center, y + 44);
  ctx.moveTo(left - 10, leftHeight + 9);
  ctx.lineTo(left + 10, leftHeight + 9);
  ctx.moveTo(right - 10, rightHeight + 9);
  ctx.lineTo(right + 10, rightHeight + 9);
  ctx.stroke();
}

let completed = null;
const stockReset = activity.reset;
activity.reset = (game, level) => {
  completed = null;
  stockReset(game, level);
};
const stockUpdate = activity.update;
activity.update = (game, dt) => {
  const old = game.data.w;
  const oldRound = old.round;
  const oldChoices = evidenceRows(old);
  stockUpdate(game, dt);
  const after = game.data.w;
  if (after.round === oldRound + 1) {
    completed = oldChoices.find(({position, candidate}) => position === after.body[0] && candidate === after.ref) || null;
  }
};

const stockDraw = activity.draw;
activity.draw = (game, ctx) => {
  stockDraw(game, ctx);
  const world = game.data.w;
  evidence.hidden = !world || !['play', 'between'].includes(game.state);
  if (evidence.hidden) return;
  const width = window.innerWidth, height = window.innerHeight;
  if (evidence.width !== width || evidence.height !== height) {
    evidence.width = width;
    evidence.height = height;
  }
  const canvas = evidence.getContext('2d');
  canvas.clearRect(0, 0, width, height);
  const frame = game.canvas.getBoundingClientRect();
  const holdResult = game.state === 'between' || (game.autoLoop && game.paused && completed !== null);
  const rows = holdResult && completed ? [completed] : evidenceRows(world);
  const start = frame.left + (frame.width - rows.length * 62 + 5) / 2;
  rows.forEach((row, index) => {
    const x = start + index * 62;
    paintBalance(canvas, row, x, 2);
    if (holdResult) return;
    canvas.beginPath();
    canvas.moveTo(x + 28.5, 49);
    canvas.lineTo(frame.left + (194 + (row.position % 10 + .5) * 80) * frame.width / 1280,
      frame.top + (96 + (Math.floor(row.position / 10) + .5) * 80) * frame.height / 720);
    canvas.stroke();
  });
};
K.game(activity);
