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
const rail = document.querySelector('#pack-evidence');
const connectors = rail.querySelector('canvas');
const baskets = [...rail.querySelectorAll('.basket-projection')];
const stockSetup = activity.setup;
activity.setup = game => {
  stockSetup(game);
  document.body.append(rail);
};
const stockDraw = activity.draw;
let displayedFill = '';
activity.draw = (game, context) => {
  stockDraw(game, context);
  const world = game.data.w;
  const face = game.canvas.getBoundingClientRect();
  const {innerWidth: width, innerHeight: height} = window;
  rail.hidden = !world || !['play', 'between'].includes(game.state) || face.width < 160;
  if (rail.hidden) return;
  if (connectors.width !== width || connectors.height !== height) {
    connectors.width = width;
    connectors.height = height;
  }
  const wires = connectors.getContext('2d');
  wires.clearRect(0, 0, width, height);
  wires.strokeStyle = '#355646';
  const top = Math.max(2, face.top - 38);
  const fill = world.fill.join(',');
  for (const [side, basket] of baskets.entries()) {
    const actualX = face.left + [199,1081][side] * face.width / 1280;
    const projectedX = side === 0 ? Math.max(face.left + 56, actualX) : Math.min(face.right - 56, actualX);
    basket.dataset.active = String(world.side === side);
    basket.style.left = projectedX + 'px';
    basket.style.top = top + 'px';
    if (fill !== displayedFill) {
      basket.replaceChildren(...Array.from({length: world.fill[side]}, () => {
        const fruit = document.createElement('img');
        fruit.src = config.art.icons.fruit;
        fruit.alt = '';
        return fruit;
      }));
    }
    wires.beginPath();
    wires.moveTo(projectedX, top + 34);
    wires.lineTo(actualX, face.top + 164 * face.height / 720);
    wires.stroke();
  }
  displayedFill = fill;
};
K.game(activity);
