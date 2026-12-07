K.ready({"title": "接进两个篮，合起来是十", "sub": "接住整束，让两篮刚好装满。"});
const config = {
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:egg-garden-backdrop__",
    "sticker": "__IMG:egg-game-star__",
    "frames": [
        "__IMG:egg-catch-cart__"
    ],
    "icons": {
      "fruit": "__IMG:egg-token__"
    }
  },
  "levels": [
    {
      "capacity": [
        5,
        5
      ],
      "batches": [
        [
          4,
          1
        ],
        [
          1,
          0
        ],
        [
          3,
          2
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 4.7,
      "catchRadius": 130
    },
    {
      "capacity": [
        5,
        5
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
        ],
        [
          4,
          0
        ]
      ],
      "seconds": 4.1,
      "catchRadius": 116
    },
    {
      "capacity": [
        6,
        4
      ],
      "batches": [
        [
          3,
          0
        ],
        [
          2,
          2
        ],
        [
          3,
          1
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 3.7,
      "catchRadius": 105,
      "wind": 25
    }
  ],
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
  ],
  "doneText": "每个空位都放好了一枚蛋。"
};

const catchRails = new Map();
function renderCatchRail(id, frame, start, width, y, capacity, filled) {
  let rail = catchRails.get(id);
  if (!rail) {
    rail = document.createElement('div');
    rail.id = id;
    rail.className = 'egg-detail-rail';
    rail.setAttribute('aria-hidden', 'true');
    document.body.append(rail);
    catchRails.set(id, rail);
  }
  rail.style.left = frame.left + start + 'px';
  rail.style.top = y + 'px';
  rail.style.width = width + 'px';
  rail.style.height = '25px';
  rail.hidden = !capacity;
  const value = capacity + ':' + filled;
  if (rail.dataset.state === value) return;
  rail.dataset.state = value;
  rail.replaceChildren(...Array.from({length:capacity}, (_, index) => {
    if (index >= filled) {
      const slot = document.createElement('span');
      slot.className = 'egg-detail-slot';
      return slot;
    }
    const egg = document.createElement('img');
    egg.src = config.art.icons.fruit;
    egg.alt = '';
    return egg;
  }));
}
const catchActivity = K.gameTemplates.orchardCatch(config);
const drawCatch = catchActivity.draw;
catchActivity.draw = (game, context) => {
  drawCatch(game, context);
  const frame = game.canvas.getBoundingClientRect();
  const {w, level} = game.data;
  if (!w || !level || window.innerWidth > 640 || window.innerHeight > 360 ||
      frame.width < 208 || !['play','between'].includes(game.state)) {
    catchRails.forEach(rail => { rail.hidden = true; });
    return;
  }
  const width = 104;
  renderCatchRail('egg-left-basket', frame, 0, width, 2, level.capacity[0], w.fill[0]);
  renderCatchRail('egg-right-basket', frame, frame.width - width, width, 2, level.capacity[1], w.fill[1]);
  const quantity = level.batches[w.index]?.[0] || 0;
  renderCatchRail('egg-falling-group', frame, (frame.width - width) / 2, width,
    window.innerHeight - 27, quantity, quantity);
};
K.game(catchActivity);
