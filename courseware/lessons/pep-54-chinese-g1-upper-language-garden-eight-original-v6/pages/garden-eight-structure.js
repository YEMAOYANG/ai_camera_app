const config = {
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
          "token": "word-yuan",
          "group": "stacked"
        },
        {
          "x": 3,
          "y": 3,
          "token": "word-leaf",
          "group": "side-by-side"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "word-flower",
          "group": "stacked"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "word-work",
          "group": "side-by-side"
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
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "word-niu",
          "group": "single"
        },
        {
          "x": 4,
          "y": 4,
          "token": "word-yin",
          "group": "stacked"
        },
        {
          "x": 3,
          "y": 3,
          "token": "word-pin",
          "group": "side-by-side"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "word-mouth",
          "group": "single"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "word-flower",
          "group": "stacked"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "word-work",
          "group": "side-by-side"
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
      "step": 0.19,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "word-yang",
          "group": "single"
        },
        {
          "x": 7,
          "y": 4,
          "token": "word-yuan",
          "group": "stacked"
        },
        {
          "x": 4,
          "y": 2,
          "token": "word-pin",
          "group": "side-by-side"
        },
        {
          "x": 4,
          "y": 5,
          "token": "word-leaf",
          "group": "side-by-side"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "word-mouth",
          "group": "single"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "word-flower",
          "group": "stacked"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "word-work",
          "group": "side-by-side"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "word-work",
          "group": "side-by-side"
        }
      ]
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "sort-intro",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-mix",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-last",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    }
  ],
  "labels": {
    "word-yuan": "元",
    "word-flower": "花",
    "word-leaf": "叶",
    "word-work": "作",
    "word-niu": "牛",
    "word-mouth": "口",
    "word-yin": "音",
    "word-pin": "拼",
    "word-yang": "羊"
  },
  "art": {
    "frames": [
      "__IMG:word-cart__"
    ],
    "icons": {
      "word-yuan": "__IMG:word-yuan__",
      "word-flower": "__IMG:word-flower__",
      "word-leaf": "__IMG:word-leaf__",
      "word-work": "__IMG:word-work__",
      "word-niu": "__IMG:word-niu__",
      "word-mouth": "__IMG:word-mouth__",
      "word-yin": "__IMG:word-yin__",
      "word-pin": "__IMG:word-pin__",
      "word-yang": "__IMG:word-yang__"
    },
    "backdrop": "__IMG:garden-eight-structure-stage__",
    "sticker": "__IMG:reward-sticker__"
  }
};

K.ready({title: "字片送回结构篮", img: config.art.backdrop});
const activity = K.gameTemplates.sortingDepot(config);

function teachingRows(world, level) {
  const cols = level.map[0].length;
  const station = (id, col, row) => ({
    id, x: world.ox + (col + .5) * world.s, y: world.oy + (row + .5) * world.s
  });
  const docks = level.docks.map(row => station(row.sample, row.x, row.y));
  const items = world.state.items.map((position, index) => {
    const cell = position < 0 ? -1 - position : position;
    return station(level.items[index].token, cell % cols, Math.floor(cell / cols));
  });
  return [docks, items];
}

const rail = document.querySelector('#compact-rail');
document.body.append(rail);
const guides = rail.querySelector('canvas');
const originalDraw = activity.draw;
activity.draw = (game, context) => {
  originalDraw(game, context);
  const {innerWidth: width, innerHeight: height} = window;
  const frame = game.canvas.getBoundingClientRect();
  const {w: world, level} = game.data;
  rail.hidden = width > 640 || height > 360 || !world || frame.width < 160 ||
    !['play', 'between'].includes(game.state);
  if (rail.hidden) return;
  if (guides.width !== width || guides.height !== height) {
    guides.width = width;
    guides.height = height;
  }
  const brush = guides.getContext('2d');
  brush.clearRect(0, 0, width, height);
  brush.strokeStyle = '#546d60';
  const rows = teachingRows(world, level);
  const active = new Set();
  rows.forEach((markers, row) => {
    const y = row === 0 ? 2 : height - 38;
    const sorted = markers.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const start = frame.left + (frame.width - sorted.length * 44 + 6) / 2;
    sorted.forEach((marker, index) => {
      const key = String(row * 10 + index);
      active.add(key);
      let image = rail.querySelector('[data-slot="' + key + '"]');
      if (!image) {
        image = document.createElement('img');
        image.dataset.slot = key;
        image.alt = '';
        rail.append(image);
      }
      const src = config.art.icons[marker.id];
      if (image.getAttribute('src') !== src) image.src = src;
      const x = start + index * 44;
      Object.assign(image.style, {left: x + 'px', top: y + 'px'});
      brush.beginPath();
      brush.moveTo(x + 19, row === 0 ? y + 36 : y);
      brush.lineTo(frame.left + marker.x * frame.width / 1280,
        frame.top + marker.y * frame.height / 720);
      brush.stroke();
    });
  });
  for (const picture of rail.querySelectorAll('img')) {
    if (!active.has(picture.dataset.slot)) picture.remove();
  }
};
K.game(activity);
