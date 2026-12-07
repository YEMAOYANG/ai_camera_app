const config = {
  "title": "读书写字图，推到合适的位置",
  "sub": "看书页或纸笔上的动作，再从图牌身后推。",
  "art": {
    "backdrop": "__IMG:school-desk-background__",
    "sticker": "__IMG:letter-sticker__",
    "frames": [
      "__IMG:letter-rover__",
      "__IMG:letter-rover-move__"
    ],
    "icons": {
      "reading": "__IMG:read-picture__",
      "writing": "__IMG:write-picture__",
      "bench": "__IMG:school-reading-bench__",
      "window": "__IMG:school-read-window__",
      "window-writing": "__IMG:school-write-library__",
      "open-book": "__IMG:dock-reading__",
      "paper-and-pen": "__IMG:dock-writing__"
    }
  },
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.34,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "reading",
          "group": "read"
        },
        {
          "x": 3,
          "y": 3,
          "token": "writing",
          "group": "write"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "group": "read",
          "sample": "open-book"
        },
        {
          "x": 5,
          "y": 3,
          "group": "write",
          "sample": "paper-and-pen"
        }
      ]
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
      "step": 0.28,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "reading",
          "group": "read"
        },
        {
          "x": 4,
          "y": 4,
          "token": "window-writing",
          "group": "write"
        },
        {
          "x": 3,
          "y": 3,
          "token": "bench",
          "group": "read"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "group": "read",
          "sample": "open-book"
        },
        {
          "x": 7,
          "y": 4,
          "group": "write",
          "sample": "paper-and-pen"
        },
        {
          "x": 6,
          "y": 3,
          "group": "read",
          "sample": "open-book"
        }
      ]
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
      "step": 0.24,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "window",
          "group": "read"
        },
        {
          "x": 7,
          "y": 4,
          "token": "bench",
          "group": "read"
        },
        {
          "x": 4,
          "y": 2,
          "token": "writing",
          "group": "write"
        },
        {
          "x": 4,
          "y": 5,
          "token": "window-writing",
          "group": "write"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "group": "read",
          "sample": "open-book"
        },
        {
          "x": 8,
          "y": 4,
          "group": "read",
          "sample": "open-book"
        },
        {
          "x": 8,
          "y": 2,
          "group": "write",
          "sample": "paper-and-pen"
        },
        {
          "x": 7,
          "y": 5,
          "group": "write",
          "sample": "paper-and-pen"
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-goal",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-goal",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-goal",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    }
  ]
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.sortingDepot(config);
const originalSetup = activity.setup;
activity.setup = game => {
  originalSetup(game);
  game.follow('#literacy-reading-dock', () => {
    const {w, level} = game.data;
    const firstLearningDock = level?.docks.find(item => item.group === 'read');
    if (!w || !firstLearningDock) return null;
    return {x: w.ox + firstLearningDock.x * w.s, y: w.oy + firstLearningDock.y * w.s, w: w.s, h: w.s};
  });
};
// The same card and the same board location are projected from the active
// classical game state. This visual layer has no input or scoring handlers.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#literacy-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'literacy-compact-pictures';
    view.setAttribute('aria-hidden', 'true');
    view.innerHTML = '<canvas></canvas>';
    document.body.append(view);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width > 160 &&
    (game.state === 'play' || game.state === 'between');
  view.hidden = !show;
  if (!show) return;
  const size = 48, gap = 7;
  const wire = view.firstElementChild;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width;
    wire.height = height;
  }
  const brush = wire.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const active = new Set();
  rows.forEach((cards, row) => {
    const left = Math.round(frame.left + (frame.width - cards.length * size - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'literacy-rail-' + card.id;
      active.add(id);
      let node = document.getElementById(id);
      if (!node) {
        node = document.createElement('img');
        node.id = id;
        node.alt = '';
        view.append(node);
      }
      if (node.getAttribute('src') !== card.src) node.src = card.src;
      node.classList.toggle('earned', !!card.earned);
      const x = left + index * (size + gap);
      Object.assign(node.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      brush.strokeStyle = card.earned ? '#115746' : '#586d5a';
      brush.lineWidth = 1;
      brush.beginPath();
      brush.moveTo(x + size / 2, row === 0 ? top + size : top);
      brush.lineTo(boardX, boardY);
      brush.stroke();
    });
  });
  for (const node of view.querySelectorAll('img')) if (!active.has(node.id)) node.remove();
}
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w, level} = game.data;
  if (!w || !level) return;
  const columns = level.map[0].length;
  function cell(id, icon, position, earned) {
    const p = position >= 0 ? position : -1 - position;
    return {id, src: config.art.icons[icon], x: w.ox + (p % columns + .5) * w.s,
      y: w.oy + (Math.floor(p / columns) + .5) * w.s, earned};
  }
  const items = level.items.map((item, index) =>
    cell('item-' + index, item.token, w.state.items[index], w.state.items[index] < 0));
  const docks = level.docks.map((dock, index) => {
    const position = dock.y * columns + dock.x;
    return cell('dock-' + index, dock.sample, position, w.state.items.includes(-1 - position));
  });
  compactPictureRail(game, [items, docks]);
};
K.game(activity);
