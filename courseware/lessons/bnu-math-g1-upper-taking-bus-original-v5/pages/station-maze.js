const config = {
  "levels": [
    {
      "map": [
        "#########",
        "#S...A..#",
        "#.#...#.#",
        "#...B.E.#",
        "#########"
      ],
      "route": [
        "A",
        "B"
      ],
      "step": 0.42,
      "listenOnly": true,
      "timeline": [
        2,
        2,
        3
      ],
      "outcomes": [
        4,
        7
      ]
    },
    {
      "map": [
        "#########",
        "#.B..#E.#",
        "#...+...#",
        "#S..A...#",
        "#########"
      ],
      "route": [
        "A",
        "B"
      ],
      "step": 0.35,
      "listenOnly": true,
      "timeline": [
        10,
        -3,
        -2
      ],
      "outcomes": [
        7,
        5
      ]
    },
    {
      "map": [
        "#########",
        "#..B..E.#",
        "#.#..#..#",
        "#S..+A..#",
        "#########"
      ],
      "route": [
        "A",
        "B"
      ],
      "step": 0.29,
      "listenOnly": true,
      "timeline": [
        5,
        -2,
        4
      ],
      "outcomes": [
        3,
        7
      ]
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "p04-l1-goal",
      "hint": "p04-l1-hint",
      "hint2": "p04-l1-hint2",
      "praise": "p04-l1-praise"
    },
    {
      "goal": "p04-l2-goal",
      "hint": "p04-l2-hint",
      "hint2": "p04-l2-hint2",
      "praise": "p04-l2-praise"
    },
    {
      "goal": "p04-l3-goal",
      "hint": "p04-l3-hint",
      "hint2": "p04-l3-hint2",
      "praise": "p04-l3-praise"
    }
  ],
  "art": {
    "frames": [
      "__IMG:prop-shuttle__"
    ],
    "backdrop": "__IMG:maze-stage__",
    "sticker": "__IMG:prop-shuttle__",
    "icons": {
      "1": "__IMG:dots-1__",
      "2": "__IMG:dots-2__",
      "3": "__IMG:dots-3__",
      "4": "__IMG:dots-4__",
      "5": "__IMG:dots-5__",
      "6": "__IMG:dots-6__",
      "7": "__IMG:dots-7__",
      "8": "__IMG:dots-8__",
      "9": "__IMG:dots-9__",
      "10": "__IMG:dots-10__"
    }
  }
};

K.ready({title: '站牌迷宫：先到第一站', img: config.art.backdrop});
const activity = K.gameTemplates.bubbleMaze(config);
const rail = document.querySelector('#station-rail');
const strip = document.querySelector('#station-sequence');
const markers = document.querySelector('#station-markers');
const canvas = rail.querySelector('canvas');
const stockSetup = activity.setup;
const stockDraw = activity.draw;
let shownLevel;
activity.setup = game => {
  stockSetup(game);
  document.body.append(rail);
};
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w: world, level} = game.data;
  const face = game.canvas.getBoundingClientRect();
  rail.hidden = !world || !['play','between'].includes(game.state) || face.width < 160;
  if (rail.hidden) return;
  const boardOrder = level.route.map((letter,index) => {
    const row = level.map.findIndex(line => line.includes(letter));
    return {letter,index,row,col:level.map[row].indexOf(letter)};
  }).sort((a,b)=>a.col-b.col || a.row-b.row);
  if (shownLevel !== level) {
    strip.replaceChildren(...level.timeline.map((number, index) => {
      const chip = document.createElement('span');
      chip.textContent = index && number > 0 ? '+' + number : String(number).replace('-', '−');
      return chip;
    }));
    markers.replaceChildren(...boardOrder.map(({index}) => {
      const count = level.outcomes[index];
      const chip = document.createElement('span');
      const picture = document.createElement('img');
      picture.src = config.art.icons[count];
      picture.alt = '';
      chip.append(picture);
      return chip;
    }));
    shownLevel = level;
  }
  const top = Math.max(2, face.top - 35);
  strip.style.left = Math.max(4, face.left - 57) + 'px';
  strip.style.top = (face.bottom + 3) + 'px';
  markers.style.top = top + 'px';
  const left = face.left + (face.width - 104) / 2;
  markers.style.left = left + 'px';
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  const lines = canvas.getContext('2d');
  lines.clearRect(0,0,canvas.width,canvas.height);
  lines.strokeStyle = '#254b3d';
  boardOrder.forEach(({index,row,col},position) => {
    const badge = markers.children[position];
    badge.dataset.visited = String(world.i > index);
    lines.beginPath();
    lines.moveTo(left + 25 + position*55, top + 34);
    lines.lineTo(face.left + (world.ox + (col+.5)*67)*face.width/1280,
      face.top + (world.oy + (row+.5)*67)*face.height/720);
    lines.stroke();
  });
};
K.game(activity);
