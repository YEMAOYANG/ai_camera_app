K.ready({"title": "听清站序再送货"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "pickup": [
        [
          "goods-1",
          1
        ],
        [
          "goods-2",
          4
        ],
        [
          "goods-3",
          7
        ]
      ],
      "drop": [
        [
          "station-1",
          1
        ],
        [
          "station-2",
          4
        ],
        [
          "station-3",
          7
        ]
      ],
      "orders": [
        [
          "goods-2",
          "station-1"
        ]
      ],
      "starts": [
        "left",
        "right"
      ],
      "rank": [
        2,
        3
      ],
      "step": 0.34,
      "lanes": [
        {
          "row": 2,
          "speed": 0.72,
          "spacing": 5.4,
          "phase": 1.2
        }
      ]
    },
    {
      "pickup": [
        [
          "goods-1",
          0
        ],
        [
          "goods-2",
          2
        ],
        [
          "goods-3",
          5
        ],
        [
          "goods-4",
          8
        ]
      ],
      "drop": [
        [
          "station-1",
          0
        ],
        [
          "station-2",
          2
        ],
        [
          "station-3",
          5
        ],
        [
          "station-4",
          8
        ]
      ],
      "orders": [
        [
          "goods-2",
          "station-2"
        ]
      ],
      "starts": [
        "right",
        "left"
      ],
      "rank": [
        3,
        2
      ],
      "step": 0.34,
      "lanes": [
        {
          "row": 2,
          "speed": 0.9099999999999999,
          "spacing": 5.4,
          "phase": 1.2
        }
      ]
    },
    {
      "pickup": [
        [
          "goods-1",
          0
        ],
        [
          "goods-2",
          3
        ],
        [
          "goods-3",
          5
        ],
        [
          "goods-4",
          8
        ]
      ],
      "drop": [
        [
          "station-1",
          0
        ],
        [
          "station-2",
          2
        ],
        [
          "station-3",
          5
        ],
        [
          "station-4",
          8
        ]
      ],
      "orders": [
        [
          "goods-4",
          "station-3"
        ]
      ],
      "starts": [
        "left",
        "right"
      ],
      "rank": [
        4,
        2
      ],
      "step": 0.34,
      "lanes": [
        {
          "row": 2,
          "speed": 1.1,
          "spacing": 5.4,
          "phase": 1.2
        }
      ]
    }
  ],
  "art": {
    "icons": {
      "goods-1": "__IMG:dots-1__",
      "goods-2": "__IMG:dots-1__",
      "goods-3": "__IMG:dots-1__",
      "goods-4": "__IMG:dots-1__",
      "station-1": "__IMG:dock-1__",
      "station-2": "__IMG:dock-1__",
      "station-3": "__IMG:dock-1__",
      "station-4": "__IMG:dock-1__"
    },
    "frames": [
      "__IMG:delivery-truck__",
      "__IMG:delivery-truck__",
      "__IMG:traffic-car__"
    ],
    "backdrop": "__IMG:depots-background__"
  },
  "cues": [
    {
      "goal": "take1",
      "steps": [
        "take1",
        "drop1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take2",
      "steps": [
        "take2",
        "drop2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take3",
      "steps": [
        "take3",
        "drop3"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ]
};
const game = K.gameTemplates.listenDelivery(config);
const drawDelivery = game.draw;
let lastProjection = '';

// Both rows show their fixed start flag. Target choice remains in the stock rule.
game.draw = function drawStartFlags(engine, canvas) {
  drawDelivery(engine, canvas);
  const level = config.levels[engine.level];
  if (!level) return;
  canvas.save();
  canvas.lineWidth = 6;
  canvas.strokeStyle = '#27493c';
  canvas.fillStyle = '#bc3927';
  for (const [index, edge] of level.starts.entries()) {
    const x = edge === 'left' ? 218 : 1063;
    const y = index === 0 ? 532 : 180;
    const direction = edge === 'left' ? 1 : -1;
    canvas.beginPath();
    canvas.moveTo(x, y - 26);
    canvas.lineTo(x, y + 25);
    canvas.stroke();
    canvas.beginPath();
    canvas.moveTo(x, y - 24);
    canvas.lineTo(x + 26 * direction, y - 14);
    canvas.lineTo(x, y - 4);
    canvas.closePath();
    canvas.fill();
  }
  canvas.restore();

  const layer = document.getElementById('counting-visual');
  if (layer.parentElement !== document.body) document.body.append(layer);
  const frame = engine.canvas.getBoundingClientRect();
  const {w} = engine.data;
  layer.hidden = !w || !['play', 'between'].includes(engine.state) ||
    window.innerWidth > 640 || window.innerHeight > 360 || frame.left < 115 ||
    frame.width < 180 || frame.top < 29 || frame.bottom + 27 > window.innerHeight;
  if (layer.hidden) return;

  const projection = JSON.stringify([engine.level, [...w.goods], [...w.recipients],
    frame.left, frame.top, frame.width, frame.height]);
  if (projection === lastProjection) return;
  lastProjection = projection;
  layer.replaceChildren();
  const stationX = col => frame.left + (253 + (col + .5) * 86) * frame.width / 1280;
  for (const [index, entries] of [[0, w.goods], [1, w.recipients]]) {
    const top = index === 0 ? frame.bottom + 1 : frame.top - 25;
    const edge = level.starts[index];
    const flag = document.createElement('span');
    flag.className = 'delivery-ordinal-flag ' + edge;
    flag.id = 'cardinal-delivery-flag-' + index;
    flag.style.top = (top + 2) + 'px';
    flag.style.left = (edge === 'left' ? frame.left + 9 : frame.right - 13) + 'px';
    layer.append(flag);
    for (const [token, col] of entries) {
      const picture = document.createElement('img');
      picture.className = 'delivery-ordinal-station';
      picture.id = 'cardinal-delivery-' + token;
      picture.alt = '';
      picture.src = config.art.icons[token];
      picture.style.top = top + 'px';
      picture.style.left = (stationX(col) - 13) + 'px';
      layer.append(picture);
    }
  }
};
K.game(game);
