K.ready({"title": "点点卡进货位"});
const config = {
  "voiceLead": true,
  "levels": [
    {
      "map": [
        "#########",
        "#.......#",
        "#..S....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "dots-2",
          "group": "2"
        },
        {
          "x": 4,
          "y": 4,
          "token": "dots-3",
          "group": "3"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-3",
          "group": "3"
        },
        {
          "x": 7,
          "y": 3,
          "sample": "dock-2",
          "group": "2"
        }
      ],
      "step": 0.33
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..S....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "dots-3",
          "group": "3"
        },
        {
          "x": 4,
          "y": 4,
          "token": "dots-5",
          "group": "5"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-5",
          "group": "5"
        },
        {
          "x": 7,
          "y": 3,
          "sample": "dock-3",
          "group": "3"
        }
      ],
      "step": 0.305
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..S....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "dots-4",
          "group": "4"
        },
        {
          "x": 4,
          "y": 4,
          "token": "dots-2",
          "group": "2"
        },
        {
          "x": 5,
          "y": 5,
          "token": "dots-5",
          "group": "5"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-2",
          "group": "2"
        },
        {
          "x": 7,
          "y": 3,
          "sample": "dock-4",
          "group": "4"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "dock-5",
          "group": "5"
        }
      ],
      "step": 0.28
    }
  ],
  "art": {
    "icons": {
      "dots-1": "__IMG:dots-1__",
      "dots-2": "__IMG:dots-2__",
      "dots-3": "__IMG:dots-3__",
      "dots-4": "__IMG:dots-4__",
      "dots-5": "__IMG:dots-5__",
      "dock-1": "__IMG:dock-1__",
      "dock-2": "__IMG:dock-2__",
      "dock-3": "__IMG:dock-3__",
      "dock-4": "__IMG:dock-4__",
      "dock-5": "__IMG:dock-5__"
    },
    "frames": [
      "__IMG:depot-cart__",
      "__IMG:depot-cart__"
    ],
    "backdrop": "__IMG:depots-background__"
  },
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
const game = K.gameTemplates.sortingDepot(config);
const drawBoard = game.draw;
let lastProjection = '';

game.draw = function drawCountProjection(engine, canvas) {
  drawBoard(engine, canvas);
  const layer = document.getElementById('counting-visual');
  if (layer.parentElement !== document.body) document.body.append(layer);
  const frame = engine.canvas.getBoundingClientRect();
  const { w, level } = engine.data;
  layer.hidden = !w || !['play', 'between'].includes(engine.state) ||
    window.innerWidth > 640 || window.innerHeight > 360 || frame.left < 115 ||
    frame.width < 180 || frame.top < 29 || frame.bottom + 30 > window.innerHeight;
  if (layer.hidden) return;

  const columns = level.map[0].length;
  const points = w.state.items.map((slot, index) => ({
    pos: slot < 0 ? -1 - slot : slot,
    token: level.items[index].token, index, kind: 'item',
  })).sort((a, b) => a.pos - b.pos);
  const docks = level.docks.map(({x, y, sample}, index) => ({
    pos: y * columns + x, token: sample, index, kind: 'dock',
  })).sort((a, b) => a.pos % columns - b.pos % columns || a.pos - b.pos);
  const projection = JSON.stringify([points, docks, frame.left, frame.top, frame.width, frame.height]);
  if (projection === lastProjection) return;
  lastProjection = projection;
  layer.replaceChildren();

  const guide = document.createElement('canvas');
  guide.width = window.innerWidth;
  guide.height = window.innerHeight;
  layer.append(guide);
  const pen = guide.getContext('2d');
  pen.strokeStyle = '#395b4c';
  pen.lineWidth = 1;
  for (const section of [points, docks]) {
    for (const [slot, { pos, token, index, kind }] of section.entries()) {
      const image = document.createElement('img');
      const dock = kind === 'dock';
      const left = dock
        ? frame.left + (frame.width / (section.length + 1)) * (slot + 1) - 19
        : frame.left - 59;
      const top = dock ? frame.bottom : frame.top - 12 + slot * 44;
      image.id = 'cardinal-count-' + kind + '-' + index;
      image.className = 'counting-token ' + kind;
      image.alt = '';
      image.src = config.art.icons[token];
      image.style.left = left + 'px';
      image.style.top = top + 'px';
      layer.append(image);
      const actualX = (w.ox + (pos % columns + .5) * w.s) * frame.width / 1280;
      const actualY = (w.oy + (Math.floor(pos / columns) + .5) * w.s) * frame.height / 720;
      pen.beginPath();
      pen.moveTo(left + (dock ? 19 : 52), top + (dock ? 0 : 19));
      pen.lineTo(frame.left + actualX, frame.top + actualY);
      pen.stroke();
    }
  }
};
K.game(game);
