K.ready({"title": "听起点，找车位", "sub": "听老师示范，再玩。", "img": "__IMG:toy-room__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "icons": {
      "1": "__IMG:wagon-1__",
      "2": "__IMG:wagon-2__",
      "3": "__IMG:wagon-3__",
      "4": "__IMG:wagon-4__",
      "5": "__IMG:wagon-5__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#S......#",
        "#.12345.#",
        "#......E#",
        "#########"
      ],
      "route": [
        "2",
        "4",
        "1",
        "3",
        "5"
      ],
      "step": 0.24,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S......#",
        "#.54321.#",
        "#......E#",
        "#########"
      ],
      "route": [
        "2",
        "5",
        "3",
        "1",
        "4"
      ],
      "step": 0.24,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S......#",
        "#.12345.#",
        "#......E#",
        "#########"
      ],
      "route": [
        "4",
        "3",
        "5",
        "2",
        "1"
      ],
      "step": 0.24,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "steps": [
        "left-position-2",
        "left-position-4",
        "left-position-1",
        "left-position-3",
        "left-position-5"
      ]
    },
    {
      "steps": [
        "right-position-2",
        "right-position-5",
        "right-position-3",
        "right-position-1",
        "right-position-4"
      ]
    },
    {
      "steps": [
        "left-position-4",
        "left-position-3",
        "left-position-5",
        "left-position-2",
        "left-position-1"
      ]
    }
  ]
};
const activity = K.gameTemplates.bubbleMaze(config);

// Ordinary teacher Demo runs in the stock auto-loop mode. The first teacher
// action uses the already validated second setup, with the same approved rules.
// A child's reset and the stock non-looping autopilot always use regular levels.
const resetStock = activity.reset;
if (resetStock) {
  activity.reset = function resetWithTeacherExample(game, levelIndex) {
    if (!game.auto || !game.autoLoop || levelIndex !== 0) return resetStock(game, levelIndex);
    const first = config.levels[0];
    try {
      config.levels[0] = config.levels[1];
      return resetStock(game, levelIndex);
    } finally {
      config.levels[0] = first;
    }
  };
}

const stockDraw = activity.draw;
let reference;

function renderReferences(game) {
  if (!reference) {
    reference = document.createElement('div');
    reference.id = 'toy-ordinal-reference';
    reference.setAttribute('aria-label', '整排车位');
    reference.style.cssText = 'position:fixed;z-index:6;pointer-events:none;display:flex;gap:3px;';
    document.body.append(reference);
  }
  const board = game.canvas.getBoundingClientRect();
  const level = game.data?.level;
  const setupIndex = config.levels.indexOf(level);
  const top = board.top - 32;
  reference.hidden = !level || !['play','between'].includes(game.state) || board.width <= 0 || top < 0;
  reference.style.display = reference.hidden ? 'none' : 'flex';
  if (reference.hidden) return;
  const row = level.map.find(line => /[1-5]{5}/.test(line)).match(/[1-5]{5}/)[0];
  const width = Math.min(224, board.width);
  const start = config.cues[setupIndex].steps[0].startsWith('left') ? 'left' : 'right';
  Object.assign(reference.style, {top: top + 'px', left: board.left + (board.width-width)/2 + 'px',
    width: width + 'px', height: '30px'});
  if (reference.dataset.row === row && reference.dataset.start === start) return;
  reference.dataset.row = row;
  reference.dataset.start = start;
  const marker = document.createElement('span');
  marker.textContent = '◆';
  marker.style.cssText = 'width:12px;align-self:center;text-align:center;color:#255a42;';
  const wagons = Array.from(row, (id, index) => {
    const image = document.createElement('img');
    image.id = 'toy-reference-wagon-' + (index + 1);
    image.src = config.art.icons[id];
    image.alt = '车位';
    image.style.cssText = 'flex:1;min-width:0;object-fit:contain;background:#fff3d6;border:1px solid #577762;border-radius:3px;';
    return image;
  });
  reference.replaceChildren(...(start === 'left' ? [marker, ...wagons] : [...wagons, marker]));
}

activity.draw = function drawWithOrdinalReferences(game, context) {
  stockDraw(game, context);
  renderReferences(game);
};

K.game(activity);
