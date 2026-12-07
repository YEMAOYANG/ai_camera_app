K.ready({"title": "开弹珠找凑九伙伴", "sub": "看发射数，找合起来正好九的伙伴。"});
const config = {
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:recess-marble-backdrop__",
    "sticker": "__IMG:recess-marble-reward__",
    "frames": [
      "__IMG:recess-marble__"
    ]
  },
  "levels": [
    {
      "total": 9,
      "speed": 386,
      "drift": 0,
      "targetWidth": 144,
      "targetHeight": 108,
      "queue": [
        2,
        4,
        1
      ],
      "targets": [
        {
          "x": 330,
          "value": 5
        },
        {
          "x": 486,
          "value": 8
        },
        {
          "x": 640,
          "value": 7
        },
        {
          "x": 815,
          "value": 3
        }
      ]
    },
    {
      "total": 9,
      "speed": 465,
      "drift": 9,
      "targetWidth": 137,
      "targetHeight": 105,
      "queue": [
        5,
        3,
        7
      ],
      "targets": [
        {
          "x": 330,
          "value": 2
        },
        {
          "x": 485,
          "value": 4
        },
        {
          "x": 647,
          "value": 8
        },
        {
          "x": 813,
          "value": 6
        }
      ]
    },
    {
      "total": 9,
      "speed": 545,
      "drift": 16,
      "targetWidth": 130,
      "targetHeight": 100,
      "queue": [
        6,
        2,
        4,
        8
      ],
      "targets": [
        {
          "x": 318,
          "value": 3
        },
        {
          "x": 474,
          "value": 7
        },
        {
          "x": 628,
          "value": 1
        },
        {
          "x": 785,
          "value": 5
        },
        {
          "x": 940,
          "value": 4
        }
      ]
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

const marbleRails = new Map();

function marbleRail(id, frame, x, y, width, classes) {
  let rail = marbleRails.get(id);
  if (!rail) {
    rail = document.createElement('div');
    rail.id = id;
    rail.className = 'recess-marble-rail ' + classes;
    rail.setAttribute('aria-hidden', 'true');
    document.body.append(rail);
    marbleRails.set(id, rail);
  }
  rail.style.left = frame.left + x + 'px';
  rail.style.top = y + 'px';
  rail.style.width = width + 'px';
  rail.hidden = false;
  return rail;
}

function updateTargets(rail, targets) {
  const state = targets.map(target => target.value + ':' + target.used).join(',');
  if (rail.dataset.slots === state) return;
  rail.dataset.slots = state;
  rail.replaceChildren(...targets.map(target => {
    const card = document.createElement('span');
    card.className = 'recess-marble-target';
    if (target.used) {
      const reward = document.createElement('img');
      reward.src = config.art.sticker;
      reward.alt = '';
      card.append(reward);
    } else {
      card.textContent = String(target.value);
    }
    return card;
  }));
}
const marbleActivity = K.gameTemplates.magnetMarbles(config);
const stockMarbleDraw = marbleActivity.draw;
marbleActivity.draw = (game, context) => {
  stockMarbleDraw(game, context);
  const frame = game.canvas.getBoundingClientRect();
  const {w, level} = game.data;
  if (!w || !level || window.innerWidth > 640 || window.innerHeight > 360 ||
      frame.width < 208 || !['play', 'between'].includes(game.state)) {
    marbleRails.forEach(rail => { rail.hidden = true; });
    return;
  }
  const targets = marbleRail('recess-marble-targets', frame, 0, 2, frame.width, 'recess-marble-targets');
  updateTargets(targets, w.targets);
  const goal = marbleRail('recess-marble-goal', frame, 0, window.innerHeight - 34, 58, 'recess-marble-goal');
  goal.textContent = String(level.total);
  const queue = marbleRail('recess-marble-active', frame, (frame.width - 40) / 2, window.innerHeight - 34, 40, 'recess-marble-active');
  const current = level.queue[w.i];
  queue.hidden = w.delay > 0 || current === undefined;
  if (!queue.hidden) queue.textContent = String(current);
};
K.game(marbleActivity);
