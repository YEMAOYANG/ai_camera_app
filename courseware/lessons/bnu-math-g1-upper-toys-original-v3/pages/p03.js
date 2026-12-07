K.ready({"title": "圆点碰数字", "sub": "听老师示范，再玩。", "img": "__IMG:toy-room__"});
const config = {
  "art": {
    "icons": {
      "D1": "__IMG:dots-1__",
      "D2": "__IMG:dots-2__",
      "D3": "__IMG:dots-3__",
      "D4": "__IMG:dots-4__",
      "D5": "__IMG:dots-5__"
    }
  },
  "levels": [
    {
      "targets": [
        {
          "x": 375,
          "value": 2
        },
        {
          "x": 640,
          "value": 3
        },
        {
          "x": 905,
          "value": 4
        }
      ],
      "queue": [
        "D3"
      ],
      "pairs": [
        [
          "D1",
          1
        ],
        [
          "D2",
          2
        ],
        [
          "D3",
          3
        ],
        [
          "D4",
          4
        ],
        [
          "D5",
          5
        ]
      ],
      "speed": 485,
      "drift": 0,
      "targetWidth": 150,
      "targetHeight": 116
    },
    {
      "targets": [
        {
          "x": 375,
          "value": 1
        },
        {
          "x": 640,
          "value": 4
        },
        {
          "x": 905,
          "value": 5
        }
      ],
      "queue": [
        "D1",
        "D5"
      ],
      "pairs": [
        [
          "D1",
          1
        ],
        [
          "D2",
          2
        ],
        [
          "D3",
          3
        ],
        [
          "D4",
          4
        ],
        [
          "D5",
          5
        ]
      ],
      "speed": 485,
      "drift": 0,
      "targetWidth": 150,
      "targetHeight": 116
    },
    {
      "targets": [
        {
          "x": 375,
          "value": 5
        },
        {
          "x": 640,
          "value": 2
        },
        {
          "x": 905,
          "value": 4
        }
      ],
      "queue": [
        "D4",
        "D2"
      ],
      "pairs": [
        [
          "D1",
          1
        ],
        [
          "D2",
          2
        ],
        [
          "D3",
          3
        ],
        [
          "D4",
          4
        ],
        [
          "D5",
          5
        ]
      ],
      "speed": 485,
      "drift": 0,
      "targetWidth": 150,
      "targetHeight": 116
    }
  ]
};
const activity = K.gameTemplates.magnetMarbles(config);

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
let rail;

function drawCurrentDots(game) {
  const board = game.canvas.getBoundingClientRect();
  const world = game.data?.w;
  const token = game.data?.level?.queue[world?.i];
  const asset = config.art.icons[token];
  const top = board.bottom + 2;
  const show = game.state === 'play' && board.width > 0 && board.width < 340
    && top + 32 <= innerHeight && asset && world.delay <= 0;
  if (!show) {
    if (rail) rail.hidden = true;
    return;
  }
  if (!rail) {
    rail = document.createElement('img');
    rail.id = 'toy-current-dot-card';
    rail.alt = '发射口的圆点卡';
    rail.style.cssText = 'position:fixed;width:102px;height:32px;object-fit:cover;pointer-events:none;z-index:6;background:#fff5df;border:1px solid #537465;border-radius:4px;box-sizing:border-box;';
    document.body.append(rail);
  }
  if (rail.dataset.token !== token) {
    rail.dataset.token = token;
    rail.src = asset;
  }
  rail.style.left = board.left + (board.width - 102) / 2 + 'px';
  rail.style.top = top + 'px';
  rail.hidden = false;
}

activity.draw = function drawWithCurrentDots(game, context) {
  stockDraw(game, context);
  drawCurrentDots(game);
};

K.game(activity);
