K.ready({"title": "把八个分进两篮", "sub": "两只篮子都要装得刚刚好。"});
const config = {
  "voiceLead": true,
  "art": {
    "icons": {
      "fruit": "__IMG:recess-count-token__"
    },
    "backdrop": "__IMG:recess-court-backdrop__",
    "sticker": "__IMG:recess-court-reward__",
    "frames": [
      "__IMG:recess-court-cart__"
    ]
  },
  "levels": [
    {
      "capacity": [
        3,
        5
      ],
      "batches": [
        [
          3,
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
      "seconds": 5.0,
      "catchRadius": 130
    },
    {
      "capacity": [
        2,
        6
      ],
      "batches": [
        [
          4,
          1
        ],
        [
          2,
          0
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 4.5,
      "catchRadius": 122
    },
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
          1,
          0
        ],
        [
          2,
          2
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 4.0,
      "catchRadius": 113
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
  ]
};

const counterRails = new Map();

function basketRail(id, frame, x, y, count, filled) {
  let rail = counterRails.get(id);
  if (!rail) {
    rail = document.createElement('div');
    rail.id = id;
    rail.className = 'recess-counter-rail';
    rail.setAttribute('aria-hidden', 'true');
    document.body.append(rail);
    counterRails.set(id, rail);
  }
  rail.style.left = frame.left + x + 'px';
  rail.style.top = y + 'px';
  rail.hidden = count === 0;
  const state = count + ':' + filled;
  if (rail.dataset.state === state) return;
  rail.dataset.state = state;
  rail.replaceChildren(...Array.from({length:count}, (_, index) => {
    if (index >= filled) {
      const empty = document.createElement('span');
      empty.className = 'recess-open-space';
      return empty;
    }
    const counter = document.createElement('img');
    counter.className = 'recess-counted-piece';
    counter.src = config.art.icons.fruit;
    counter.alt = '';
    return counter;
  }));
}
const catchActivity = K.gameTemplates.orchardCatch(config);
const stockCatchDraw = catchActivity.draw;
catchActivity.draw = (game, context) => {
  stockCatchDraw(game, context);
  const frame = game.canvas.getBoundingClientRect();
  const {w, level} = game.data;
  if (!w || !level || window.innerWidth > 640 || window.innerHeight > 360 ||
      frame.width < 208 || !['play', 'between'].includes(game.state)) {
    counterRails.forEach(rail => { rail.hidden = true; });
    return;
  }
  basketRail('recess-left-basket', frame, 0, 2, level.capacity[0], w.fill[0]);
  basketRail('recess-right-basket', frame, frame.width - 104, 2, level.capacity[1], w.fill[1]);
  const dropping = level.batches[w.index]?.[0] ?? 0;
  basketRail('recess-falling-group', frame, (frame.width - 104) / 2, window.innerHeight - 27, dropping, dropping);
};
K.game(catchActivity);
