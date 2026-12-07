const config = {
  "levels": [
    {
      "speed": 280,
      "prompt": null,
      "platforms": [
        [
          70,
          490,
          110,
          "start"
        ],
        [
          156,
          388,
          110,
          "large"
        ],
        [
          236,
          518,
          110,
          "medium"
        ],
        [
          349,
          452,
          110,
          "small"
        ],
        [
          325,
          382,
          110,
          "tiny"
        ]
      ],
      "route": [
        "large",
        "medium",
        "small",
        "tiny"
      ]
    },
    {
      "speed": 295,
      "prompt": null,
      "platforms": [
        [
          70,
          490,
          110,
          "start"
        ],
        [
          124,
          388,
          110,
          "tiny"
        ],
        [
          225,
          466,
          110,
          "small"
        ],
        [
          361,
          392,
          110,
          "medium"
        ],
        [
          295,
          570,
          110,
          "large"
        ]
      ],
      "route": [
        "tiny",
        "small",
        "medium",
        "large"
      ]
    },
    {
      "speed": 300,
      "prompt": null,
      "platforms": [
        [
          70,
          490,
          110,
          "start"
        ],
        [
          159,
          566,
          110,
          "biggest"
        ],
        [
          326,
          472,
          110,
          "large"
        ],
        [
          296,
          378,
          110,
          "medium"
        ],
        [
          452,
          428,
          110,
          "small"
        ],
        [
          587,
          418,
          110,
          "tiny"
        ]
      ],
      "route": [
        "biggest",
        "large",
        "medium",
        "small",
        "tiny"
      ]
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "hop-desc",
      "hint": "hop-hint",
      "hint2": "hop-help",
      "praise": "hop-win"
    },
    {
      "goal": "hop-asc",
      "hint": "hop-hint",
      "hint2": "hop-help",
      "praise": "hop-win"
    },
    {
      "goal": "hop-more",
      "hint": "hop-hint",
      "hint2": "hop-help",
      "praise": "hop-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:hop-ready__",
      "__IMG:hop-run__",
      "__IMG:hop-air__"
    ],
    "icons": {
      "biggest": "__IMG:fruit-biggest__",
      "large": "__IMG:fruit-large__",
      "medium": "__IMG:fruit-medium__",
      "small": "__IMG:fruit-small__",
      "tiny": "__IMG:fruit-tiny__"
    },
    "backdrop": "__IMG:harvest-hop-stage__",
    "sticker": "__IMG:harvest-sticker__"
  }
};

K.ready({title: "按大小跳过果园", img: config.art.backdrop});
const activity = K.gameTemplates.platformHop(config);
let rail, wires;

function railEntries(world, level) {
  return level.platforms.filter(([, , , token]) => token !== 'start')
    .map(([left, y, width, token]) => ({
      token, x: left + width / 2, y: y + 21,
      visited: level.route.slice(0, world.i).includes(token),
    })).sort((a, b) => a.x - b.x || a.y - b.y);
}

const stockSetup = activity.setup;
activity.setup = game => {
  stockSetup(game);
  rail = document.querySelector('#harvest-size-rail');
  wires = rail.querySelector('canvas');
  document.body.append(rail);
};

const stockDraw = activity.draw;
activity.draw = (game, ctx) => {
  stockDraw(game, ctx);
  const {w: world, level} = game.data;
  const face = game.canvas.getBoundingClientRect();
  const {innerWidth: width, innerHeight: height} = window;
  rail.hidden = !world || face.width < 160 || height > 360 || !['play', 'between'].includes(game.state);
  if (rail.hidden) return;
  if (wires.width !== width || wires.height !== height) {
    wires.width = width;
    wires.height = height;
  }
  const canvas = wires.getContext('2d');
  canvas.clearRect(0, 0, width, height);
  canvas.strokeStyle = '#355646';
  const entries = railEntries(world, level);
  const expected = new Set(entries.map(row => row.token));
  for (const image of rail.querySelectorAll('img')) {
    if (!expected.has(image.dataset.token)) image.remove();
  }
  const start = face.left + (face.width - entries.length * 44 + 4) / 2;
  entries.forEach((entry, index) => {
    let picture = rail.querySelector('[data-token="' + entry.token + '"]');
    if (!picture) {
      picture = document.createElement('img');
      picture.dataset.token = entry.token;
      picture.alt = '';
      picture.src = config.art.icons[entry.token];
      rail.append(picture);
    }
    picture.dataset.visited = String(entry.visited);
    const left = start + 44 * index;
    Object.assign(picture.style, {left: left + 'px', top: '2px'});
    canvas.beginPath();
    canvas.moveTo(left + 20, 44);
    canvas.lineTo(face.left + entry.x * face.width / 1280, face.top + entry.y * face.height / 720);
    canvas.stroke();
  });
};
K.game(activity);
