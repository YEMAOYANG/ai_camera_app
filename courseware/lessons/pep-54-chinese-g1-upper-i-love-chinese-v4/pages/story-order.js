const config = {
  "title": "听懂故事，再开车拼图",
  "sub": "先听这一步，再找对应的图片。",
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:story-road__",
    "sticker": "__IMG:letter-sticker__",
    "frames": [
      "__IMG:letter-rover__",
      "__IMG:letter-rover-move__"
    ],
    "icons": {
      "A": "__IMG:story-first__",
      "B": "__IMG:story-middle__",
      "C": "__IMG:story-last__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#S.A.B.E#",
        "#......##",
        "#.....C.#",
        "#########"
      ],
      "step": 0.34,
      "route": [
        "A",
        "B",
        "C"
      ],
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S...C.E#",
        "#....#..#",
        "#A...B..#",
        "#.......#",
        "#########"
      ],
      "step": 0.29,
      "patrols": [
        {
          "y": 4,
          "from": 2,
          "to": 6,
          "speed": 0.85
        }
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "listenOnly": true
    },
    {
      "map": [
        "###########",
        "#S..A.+..E#",
        "#.##.####.#",
        "#C.......B#",
        "#.........#",
        "###########"
      ],
      "step": 0.25,
      "patrols": [
        {
          "y": 4,
          "from": 2,
          "to": 7,
          "speed": 1.1
        }
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "steps": [
        "first",
        "middle",
        "last",
        "flag"
      ],
      "goal": "first",
      "hint": "route-hint",
      "hint2": "route-help",
      "praise": "route-praise"
    },
    {
      "steps": [
        "first",
        "middle",
        "last",
        "flag"
      ],
      "goal": "first",
      "hint": "route-hint",
      "hint2": "route-help",
      "praise": "route-praise"
    },
    {
      "steps": [
        "first",
        "middle",
        "last",
        "flag"
      ],
      "goal": "first",
      "hint": "route-hint",
      "hint2": "route-help",
      "praise": "route-praise"
    }
  ]
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.bubbleMaze(config);
const originalSetup = activity.setup;
activity.setup = game => {
  originalSetup(game);
  game.follow('#literacy-listen-cue', () => ({x: 605, y: 18, w: 70, h: 58}));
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
  const cards = level.route.map((key, index) => {
    const row = level.map.findIndex(line => line.includes(key));
    const column = level.map[row].indexOf(key);
    return {id: key.toLowerCase(), src: config.art.icons[key],
      x: w.ox + (column + .5) * 67, y: w.oy + (row + .5) * 67, earned: index < w.i};
  });
  compactPictureRail(game, [cards]);
};
K.game(activity);
