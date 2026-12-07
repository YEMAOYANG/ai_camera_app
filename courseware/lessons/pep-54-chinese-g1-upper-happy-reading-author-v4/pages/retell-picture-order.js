K.ready({"title": "把三张故事图送回顺序", "sub": "按箭头开车，照故事先后找图。矮挡板可以吹泡泡打开。"});

const config = {
  "levels": [
    {
      "map": [
        "#########",
        "#SA....E#",
        "#..#.#..#",
        "#..B....#",
        "#########"
      ],
      "route": [
        "A",
        "B"
      ],
      "step": 0.34,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S.C...E#",
        "#...#+..#",
        "#B....A.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.29,
      "listenOnly": true,
      "patrols": [
        {
          "y": 4,
          "from": 2,
          "to": 6,
          "speed": 1
        }
      ]
    },
    {
      "map": [
        "###########",
        "#S.B..+..E#",
        "#.#.###.#.#",
        "#.C.......#",
        "#...A.....#",
        "###########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.25,
      "listenOnly": true,
      "patrols": [
        {
          "y": 3,
          "from": 3,
          "to": 7,
          "speed": 1.25
        }
      ]
    }
  ],
  "art": {
    "backdrop": "__IMG:reading-desk__",
    "frames": [
      "__IMG:book-rover__",
      "__IMG:book-rover-active__"
    ],
    "icons": {
      "A": "__IMG:paper-before__",
      "B": "__IMG:paper-fold__",
      "C": "__IMG:paper-cross__"
    }
  },
  "cues": [
    {
      "goal": "first-event",
      "steps": [
        "first-event",
        "next-event",
        "drive-exit"
      ],
      "hint": "order-hint",
      "hint2": "order-hint-more",
      "praise": "order-done"
    },
    {
      "goal": "first-event",
      "steps": [
        "first-event",
        "next-event",
        "last-event",
        "drive-exit"
      ],
      "hint": "order-hint",
      "hint2": "order-hint-more",
      "praise": "order-done"
    },
    {
      "goal": "first-event",
      "steps": [
        "first-event",
        "next-event",
        "last-event",
        "drive-exit"
      ],
      "hint": "order-hint",
      "hint2": "order-hint-more",
      "praise": "order-done"
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "故事图已经按先后接好。"
};
// Mirror the original board tiles at a readable size on the compact player.
let rail;
let connectors;

function drawCompactTiles(game, rows) {
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width >= 194
    && (game.state === 'play' || game.state === 'between');
  if (!show) {
    if (rail) rail.hidden = true;
    return;
  }
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'reading-picture-rail';
    rail.setAttribute('aria-hidden', 'true');
    connectors = document.createElement('canvas');
    rail.append(connectors);
    document.body.append(rail);
  }
  rail.hidden = false;
  if (connectors.width !== width || connectors.height !== height) {
    connectors.width = width;
    connectors.height = height;
  }
  const ink = connectors.getContext('2d');
  ink.clearRect(0, 0, width, height);
  const active = new Set();
  const size = 56, gap = 7;
  rows.forEach((cards, row) => {
    const span = cards.length * size + (cards.length - 1) * gap;
    const start = Math.round(frame.left + (frame.width - span) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'reading-rail-' + card.id;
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
  for (const image of rail.querySelectorAll('img')) if (!active.has(image.id)) image.remove();
}

function readingBoardTiles(w, _level) {
  // Follow the live board in spatial order; the required story order is
  // deliberately excluded, including when the original template offers help.
  return w.map.flatMap((row, y) => row.flatMap((token, x) =>
    Object.hasOwn(config.art.icons, token) ? [{id: token.toLowerCase(), token,
      x: w.ox + (x + .5) * 67, y: w.oy + (y + .5) * 67 + 2}] : []));
}

const activity = K.gameTemplates.bubbleMaze(config);

const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  drawCompactTiles(game, [readingBoardTiles(w, level)]);
};
K.game(activity);
