K.ready({"title": "接一串，看看哪边还放得下", "img": "__IMG:button-shop__"});
const config = {
  "art": {
    "backdrop": "__IMG:orchard-background__",
    "icons": {
      "fruit": "__IMG:single-fruit__"
    },
    "frames": [
      "__IMG:fruit-cart__"
    ]
  },
  "levels": [
    {
      "capacity": [
        2,
        4
      ],
      "batches": [
        [
          2,
          1
        ],
        [
          4,
          2
        ]
      ],
      "seconds": 6.3,
      "catchRadius": 137,
      "hints": [
        "先看篮里还有几格。",
        "这一串要完整放进同一个篮。"
      ]
    },
    {
      "capacity": [
        3,
        3
      ],
      "batches": [
        [
          1,
          0
        ],
        [
          2,
          1
        ],
        [
          3,
          2
        ]
      ],
      "seconds": 5.4,
      "catchRadius": 128,
      "hints": [
        "先看篮里还有几格。",
        "这一串要完整放进同一个篮。"
      ]
    },
    {
      "capacity": [
        1,
        5
      ],
      "batches": [
        [
          1,
          1
        ],
        [
          3,
          0
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 4.65,
      "catchRadius": 109,
      "hints": [
        "先看篮里还有几格。",
        "这一串要完整放进同一个篮。"
      ]
    }
  ]
};

const activity = K.gameTemplates.orchardCatch(config);
const setupBoard = activity.setup;
activity.setup = game => {
  setupBoard(game);
  document.querySelector('button.arc-key[data-arc-input="action"]').id = 'guessing-switch-basket-control';
};
const drawBoard = activity.draw;

function fruitPicture() {
  const fruit = document.createElement('img');
  fruit.alt = '';
  fruit.src = config.art.icons.fruit;
  return fruit;
}

function fruitGroup(id, count, capacity, x, y) {
  const group = document.createElement('div');
  group.id = id;
  group.className = 'guessing-game-fruit';
  Object.assign(group.style, {left: x + 'px', top: y + 'px'});
  for (let index = 0; index < capacity; index++) {
    const cell = document.createElement('span');
    if (index < count) cell.append(fruitPicture());
    group.append(cell);
  }
  return group;
}

let renderedFruit = '';
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const rail = document.getElementById('guessing-orchard-rail');
  // Keep CSS pixels outside the scaled 1280 × 720 play surface.
  if (rail.parentElement !== document.body) document.body.append(rail);
  const frame = game.canvas.getBoundingClientRect();
  const show = window.innerWidth <= 640 && window.innerHeight <= 360 && frame.width >= 160 &&
    (game.state === 'play' || game.state === 'between');
  rail.hidden = !show;
  if (!show) return;
  const {w, level} = game.data;
  const count = level.batches[w.index]?.[0];
  const key = JSON.stringify([count, w.fill, level.capacity, frame.left, frame.top, frame.width, frame.height]);
  if (key === renderedFruit) return;
  renderedFruit = key;
  rail.replaceChildren();
  if (count !== undefined) {
    rail.append(fruitGroup('guessing-falling-fruit', count, count,
      Math.max(63, frame.left - 53), Math.round(frame.top + 14)));
  }
  const top = Math.round(Math.min(window.innerHeight - 51, frame.bottom - 11));
  rail.append(fruitGroup('guessing-left-basket', w.fill[0], level.capacity[0], Math.round(frame.left + 21), top),
    fruitGroup('guessing-right-basket', w.fill[1], level.capacity[1], Math.round(frame.right - 69), top));
};
K.game(activity);
