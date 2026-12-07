K.ready({"title": "字卡搬到哪个托盘", "sub": "找相同的部件，再把字卡推过去。"});

const config = {
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:depot-backdrop__",
    "frames": [
      "__IMG:depot-cart__",
      "__IMG:depot-cart-push__"
    ],
    "icons": {
      "song": "__IMG:radical-song__",
      "miao": "__IMG:radical-miao__",
      "zhi": "__IMG:radical-zhi__",
      "fen": "__IMG:radical-fen__",
      "jing": "__IMG:radical-jing__",
      "bai": "__IMG:radical-bai__",
      "feng": "__IMG:radical-feng__",
      "yin": "__IMG:radical-yin__",
      "mo": "__IMG:radical-mo__",
      "dock-mu": "__IMG:dock-mu__",
      "dock-cao": "__IMG:dock-cao__"
    },
    "sticker": "__IMG:garden-reward__"
  },
  "doneText": "每张字卡都回到了同组托盘！",
  "cues": [
    {
      "goal": "two-cards",
      "hint": "radical-hint",
      "hint2": "radical-help",
      "praise": "radical-praise"
    },
    {
      "goal": "three-cards",
      "hint": "radical-hint",
      "hint2": "radical-help",
      "praise": "radical-praise"
    },
    {
      "goal": "four-cards",
      "hint": "radical-hint",
      "hint2": "radical-help",
      "praise": "radical-praise"
    }
  ],
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "song",
          "group": "mu"
        },
        {
          "x": 3,
          "y": 3,
          "token": "miao",
          "group": "cao"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-mu",
          "group": "mu"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "dock-cao",
          "group": "cao"
        }
      ],
      "hints": [
        "看看字的左边和上边，找相同的部件。",
        "车只能推。绕到卡片另一侧，或按回转键。"
      ],
      "labels": {
        "song": "松",
        "miao": "苗",
        "dock-mu": "木",
        "dock-cao": "艹"
      }
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..#....#",
        "#.S.....#",
        "#.......#",
        "#########"
      ],
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "zhi",
          "group": "mu"
        },
        {
          "x": 4,
          "y": 4,
          "token": "fen",
          "group": "cao"
        },
        {
          "x": 3,
          "y": 3,
          "token": "jing",
          "group": "cao"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "dock-mu",
          "group": "mu"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "dock-cao",
          "group": "cao"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "dock-cao",
          "group": "cao"
        }
      ],
      "hints": [
        "看看字的左边和上边，找相同的部件。",
        "车只能推。绕到卡片另一侧，或按回转键。"
      ],
      "labels": {
        "zhi": "枝",
        "fen": "芬",
        "jing": "茎",
        "dock-mu": "木",
        "dock-cao": "艹"
      }
    },
    {
      "map": [
        "##########",
        "#........#",
        "#..#.....#",
        "#.S......#",
        "#....#...#",
        "#........#",
        "##########"
      ],
      "step": 0.19,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "bai",
          "group": "mu"
        },
        {
          "x": 7,
          "y": 4,
          "token": "feng",
          "group": "mu"
        },
        {
          "x": 4,
          "y": 2,
          "token": "yin",
          "group": "cao"
        },
        {
          "x": 4,
          "y": 5,
          "token": "mo",
          "group": "cao"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "dock-mu",
          "group": "mu"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "dock-mu",
          "group": "mu"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "dock-cao",
          "group": "cao"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "dock-cao",
          "group": "cao"
        }
      ],
      "hints": [
        "看看字的左边和上边，找相同的部件。",
        "车只能推。绕到卡片另一侧，或按回转键。"
      ],
      "labels": {
        "bai": "柏",
        "feng": "枫",
        "yin": "荫",
        "mo": "茉",
        "dock-mu": "木",
        "dock-cao": "艹"
      }
    }
  ]
};

// Mirror the original board tiles at a readable size on the compact player.
const rail = document.createElement('div');
rail.className = 'garden-letter-rail';
rail.setAttribute('aria-hidden', 'true');
const connectors = document.createElement('canvas');
rail.append(connectors);
document.body.append(rail);

function drawCompactTiles(game, rows, delivered = []) {
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width >= 194
    && (game.state === 'play' || game.state === 'between');
  rail.hidden = !show;
  if (!show) return;
  if (connectors.width !== width || connectors.height !== height) {
    connectors.width = width;
    connectors.height = height;
  }
  const ink = connectors.getContext('2d');
  ink.clearRect(0, 0, width, height);
  const active = new Set();
  const size = 44, gap = 5;
  rows.forEach((cards, row) => {
    const span = cards.length * size + (cards.length - 1) * gap;
    const start = Math.round(frame.left + (frame.width - span) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'garden-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        picture.src = config.art.icons[card.token];
        rail.append(picture);
      }
      const left = start + index * (size + gap);
      picture.style.left = left + 'px';
      picture.style.top = top + 'px';
      ink.strokeStyle = '#314d43';
      ink.lineWidth = 1;
      ink.beginPath();
      ink.moveTo(left + size / 2, row === 0 ? top + size : top);
      ink.lineTo(frame.left + card.x * frame.width / 1280, frame.top + card.y * frame.height / 720);
      ink.stroke();
    });
  });
  const resultSize = 40;
  const resultGap = 4;
  const resultLeft = frame.right + 6;
  if (delivered.length && resultLeft + delivered.length * (resultSize + resultGap) <= width) {
    const anchor = delivered[0];
    const targetX = frame.left + anchor.x * frame.width / 1280;
    const targetY = frame.top + anchor.y * frame.height / 720;
    const top = Math.max(frame.top, Math.min(targetY - resultSize / 2, frame.bottom - resultSize));
    for (const [index, card] of delivered.entries()) {
      const id = 'garden-demo-result-' + card.role;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      picture.src = config.art.icons[card.token];
      picture.style.left = resultLeft + index * (resultSize + resultGap) + 'px';
      picture.style.top = top + 'px';
      picture.style.width = resultSize + 'px';
      picture.style.height = resultSize + 'px';
    }
    ink.strokeStyle = '#314d43';
    ink.lineWidth = 1;
    ink.beginPath();
    ink.moveTo(resultLeft, top + resultSize / 2);
    ink.lineTo(targetX, targetY);
    ink.stroke();
  }
  for (const image of rail.querySelectorAll('img')) if (!active.has(image.id)) image.remove();
}

const activity = K.gameTemplates.sortingDepot(config);
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;

  const columns = level.map[0].length;
  const docks = level.docks.map((dock, index) => ({
    id: dock.sample + '-' + index, token: dock.sample,
    x: w.ox + (dock.x + .5) * w.s, y: w.oy + (dock.y + .5) * w.s,
  }));
  const cards = level.items.flatMap((item, index) => {
    const position = w.state.items[index];
    if (position < 0) return [];
    return [{id: item.token, token: item.token,
      x: w.ox + (position % columns + .5) * w.s,
      y: w.oy + (Math.floor(position / columns) + .5) * w.s}];
  });
  cards.sort((a, b) => a.x - b.x || a.y - b.y);
  docks.sort((a, b) => b.x - a.x || b.y - a.y);
  const parkedIndex = game.auto ? w.state.items.findIndex(position => position < 0) : -1;
  const parked = parkedIndex >= 0 ? level.items[parkedIndex] : null;
  const destination = parked ? -1 - w.state.items[parkedIndex] : -1;
  const dock = parked ? level.docks.find(entry => entry.y * columns + entry.x === destination) : null;
  const result = dock && dock.group === parked.group ? [
    {role: 'letter', token: parked.token, x: w.ox + (dock.x + .5) * w.s, y: w.oy + (dock.y + .5) * w.s},
    {role: 'dock', token: dock.sample},
  ] : [];
  drawCompactTiles(game, [cards, docks], result);
};
K.game(activity);
