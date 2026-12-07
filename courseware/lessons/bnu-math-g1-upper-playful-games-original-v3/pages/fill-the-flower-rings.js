K.ready({"title": "接花填满两个花圈", "sub": "接住整束花，让每边的空位刚好填满。"});
const config = {
  "voiceLead": true,
  "art": {
    "icons": {
      "fruit": "__IMG:flower__"
    },
    "sticker": "__IMG:two-games-reward__",
    "backdrop": "__IMG:flower-garden-backdrop__",
    "frames": [
      "__IMG:flower-cart__"
    ]
  },
  "levels": [
    {
      "capacity": [
        4,
        4
      ],
      "batches": [
        [
          3,
          1
        ],
        [
          4,
          2
        ],
        [
          1,
          0
        ]
      ],
      "seconds": 4.6,
      "catchRadius": 125
    },
    {
      "capacity": [
        3,
        3
      ],
      "batches": [
        [
          2,
          2
        ],
        [
          3,
          0
        ],
        [
          1,
          1
        ]
      ],
      "seconds": 4,
      "catchRadius": 110
    },
    {
      "capacity": [
        5,
        5
      ],
      "batches": [
        [
          3,
          0
        ],
        [
          4,
          2
        ],
        [
          2,
          1
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 3.55,
      "catchRadius": 100,
      "wind": 36
    }
  ],
  "cues": [
    {
      "goal": "count-four",
      "hint": "count-hint",
      "hint2": "count-help",
      "praise": "count-done"
    },
    {
      "goal": "count-three",
      "hint": "count-hint",
      "hint2": "count-help",
      "praise": "count-done"
    },
    {
      "goal": "count-five",
      "hint": "count-hint",
      "hint2": "count-help",
      "praise": "count-done"
    }
  ],
  "doneText": "两个花圈都刚好。"
};

const railFruit = '__IMG:flower-rail__';
let rail;
const rows = {};
const positions = [
  ['flower-left-ring', 2],
  ['flower-right-ring', 2],
  ['flower-current-bunch', -2],
];

function flowerRailState(world, level) {
  return [
    [level.capacity[0], world.fill[0]],
    [level.capacity[1], world.fill[1]],
    [level.batches[world.index]?.[0] ?? 0, level.batches[world.index]?.[0] ?? 0],
  ];
}

function updateFlowerRail(game, world, level) {
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width >= 198
    && (game.state === 'play' || game.state === 'between');
  if (!show) {
    if (rail) rail.hidden = true;
    return;
  }
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'flower-evidence-rail';
    rail.setAttribute('aria-hidden', 'true');
    for (const [id] of positions) {
      const row = document.createElement('div');
      row.id = id;
      row.className = 'flower-evidence-group';
      rows[id] = row;
      rail.append(row);
    }
    document.body.append(rail);
  }
  rail.hidden = false;
  const inPlay = flowerRailState(world, level);
  positions.forEach(([id, edge], side) => {
    const row = rows[id];
    const [capacity, filled] = inPlay[side];
    row.hidden = capacity === 0;
    const left = [frame.left, frame.right - 98, frame.left + (frame.width - 98) / 2][side];
    row.style.left = left + 'px';
    row.style.top = (edge > 0 ? edge : height - 26 + edge) + 'px';
    const state = capacity + ':' + filled;
    if (row.dataset.state === state) return;
    row.dataset.state = state;
    row.replaceChildren(...Array.from({length: capacity}, (_, index) => {
      const tile = document.createElement(index < filled ? 'img' : 'span');
      if (index < filled) {
        tile.src = railFruit;
        tile.alt = '';
      }
      return tile;
    }));
  });
}

const activity = K.gameTemplates.orchardCatch(config);
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (w && level) updateFlowerRail(game, w, level);
};
K.game(activity);
