K.ready({"title": "听令运送圆圆的物品", "sub": "比较外边，取物品，听清旗子再送过去。"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "icons": {
      "ball": "__IMG:ball__",
      "orange": "__IMG:orange__",
      "box": "__IMG:box__",
      "book": "__IMG:book__",
      "flag-blue": "__IMG:flag-blue__",
      "flag-yellow": "__IMG:flag-yellow__",
      "flag-green": "__IMG:flag-green__"
    },
    "backdrop": "__IMG:round-cargo-backdrop__",
    "frames": [
      "__IMG:round-cargo-cart__",
      "__IMG:round-cargo-cart-loaded__"
    ],
    "sticker": "__IMG:two-games-reward__"
  },
  "levels": [
    {
      "pickup": [
        [
          "ball",
          4
        ],
        [
          "box",
          7
        ]
      ],
      "drop": [
        [
          "flag-blue",
          4
        ],
        [
          "flag-yellow",
          7
        ]
      ],
      "orders": [
        [
          "ball",
          "flag-blue"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.9,
          "spacing": 5.7,
          "phase": 0
        }
      ],
      "step": 0.36
    },
    {
      "pickup": [
        [
          "book",
          2
        ],
        [
          "orange",
          4
        ],
        [
          "ball",
          7
        ]
      ],
      "drop": [
        [
          "flag-green",
          1
        ],
        [
          "flag-yellow",
          4
        ],
        [
          "flag-blue",
          7
        ]
      ],
      "orders": [
        [
          "orange",
          "flag-yellow"
        ],
        [
          "ball",
          "flag-green"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.1,
          "spacing": 5,
          "phase": 2
        },
        {
          "row": 3,
          "speed": 1.22,
          "spacing": 5,
          "phase": 1
        }
      ],
      "step": 0.29
    },
    {
      "pickup": [
        [
          "orange",
          1
        ],
        [
          "box",
          3
        ],
        [
          "ball",
          6
        ],
        [
          "book",
          8
        ]
      ],
      "drop": [
        [
          "flag-blue",
          2
        ],
        [
          "flag-green",
          5
        ],
        [
          "flag-yellow",
          7
        ]
      ],
      "orders": [
        [
          "ball",
          "flag-yellow"
        ],
        [
          "orange",
          "flag-blue"
        ],
        [
          "ball",
          "flag-green"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.45,
          "spacing": 4.6,
          "phase": 0.8
        },
        {
          "row": 2,
          "speed": 1.45,
          "spacing": 4.5,
          "phase": 2.2
        },
        {
          "row": 3,
          "speed": -1.4,
          "spacing": 4.4,
          "phase": 1.3
        }
      ],
      "step": 0.24
    }
  ],
  "cues": [
    {
      "goal": "get-ball",
      "steps": [
        "get-ball",
        "send-blue"
      ],
      "hint": "truck-hint",
      "hint2": "truck-help",
      "praise": "truck-done"
    },
    {
      "goal": "get-orange",
      "steps": [
        "get-orange",
        "send-yellow",
        "get-ball",
        "send-green"
      ],
      "hint": "truck-hint",
      "hint2": "truck-help",
      "praise": "truck-done"
    },
    {
      "goal": "get-ball",
      "steps": [
        "get-ball",
        "send-yellow",
        "get-orange",
        "send-blue",
        "get-ball",
        "send-green"
      ],
      "hint": "truck-hint",
      "hint2": "truck-help",
      "praise": "truck-done"
    }
  ],
  "doneText": "圆圆的物品送到指定地点了。"
};

let rail;
let connector;

function cargoRailState(world, level) {
  const orderedStations = (stations, row) => stations
    .map(([token, column]) => ({token, column, row}))
    .sort((a, b) => a.column - b.column);
  return {
    flags: orderedStations(level.drop, 0),
    goods: orderedStations(level.pickup, 4),
    carried: world.carried,
  };
}

function updateCargoRail(game, world, level) {
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width >= 192
    && (game.state === 'play' || game.state === 'between');
  if (!show) {
    if (rail) rail.hidden = true;
    return;
  }
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'cargo-evidence-rail';
    rail.setAttribute('aria-hidden', 'true');
    connector = document.createElement('canvas');
    rail.append(connector);
    document.body.append(rail);
  }
  rail.hidden = false;
  if (connector.width !== width || connector.height !== height) {
    connector.width = width;
    connector.height = height;
  }
  const ink = connector.getContext('2d');
  ink.clearRect(0, 0, width, height);
  const {flags, goods, carried} = cargoRailState(world, level);
  const active = new Set();
  const size = 44, gap = 5;

  function put(id, token, left, top) {
    active.add(id);
    let img = document.getElementById(id);
    if (!img) {
      img = document.createElement('img');
      img.id = id;
      img.alt = '';
      rail.append(img);
    }
    if (img.getAttribute('src') !== config.art.icons[token]) img.src = config.art.icons[token];
    img.style.left = left + 'px';
    img.style.top = top + 'px';
  }

  function link(fromX, fromY, toX, toY) {
    ink.strokeStyle = '#466250';
    ink.lineWidth = 1;
    ink.beginPath();
    ink.moveTo(fromX, fromY);
    ink.lineTo(frame.left + (toX / 1280) * frame.width, frame.top + (toY / 720) * frame.height);
    ink.stroke();
  }

  [flags, goods].forEach((cards, row) => {
    const left = Math.round(frame.left + (frame.width - cards.length * size - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach(({token, column, row: boardRow}, i) => {
      const x = left + i * (size + gap);
      put('cargo-rail-' + token, token, x, top);
      link(x + size / 2, row === 0 ? top + size : top,
        253 + (column + .5) * 86, 149 + (boardRow + .5) * 86);
    });
  });

  if (carried !== null) {
    const cargoX = frame.right - size;
    const cargoY = frame.top + 45;
    put('cargo-rail-carried', carried, cargoX, cargoY);
    link(cargoX + size / 2, cargoY + size / 2, 1140, 277);
  }
  for (const node of rail.querySelectorAll('img')) if (!active.has(node.id)) node.remove();
}

const activity = K.gameTemplates.listenDelivery(config);
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (w && level) updateCargoRail(game, w, level);
};
K.game(activity);
