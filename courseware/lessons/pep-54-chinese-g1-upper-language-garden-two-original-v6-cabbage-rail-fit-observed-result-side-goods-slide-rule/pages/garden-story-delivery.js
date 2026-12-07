const config = {
  "art": {
    "backdrop": "__IMG:delivery-backdrop__",
    "sticker": "__IMG:garden-sticker__",
    "frames": [
      "__IMG:delivery-car__",
      "__IMG:delivery-car-loaded__",
      "__IMG:delivery-traffic__"
    ],
    "icons": {
      "cabbage": "__IMG:cabbage__",
      "grown-cabbage": "__IMG:grown-cabbage__",
      "seeds": "__IMG:seeds__",
      "white-rabbit": "__IMG:white-rabbit__",
      "gray-rabbit": "__IMG:gray-rabbit__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "cabbage",
          3
        ],
        [
          "seeds",
          6
        ]
      ],
      "drop": [
        [
          "gray-rabbit",
          3
        ],
        [
          "white-rabbit",
          6
        ]
      ],
      "orders": [
        [
          "cabbage",
          "gray-rabbit"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.9,
          "spacing": 5.7,
          "phase": 0
        }
      ],
      "step": 0.33
    },
    {
      "pickup": [
        [
          "seeds",
          2
        ],
        [
          "cabbage",
          7
        ]
      ],
      "drop": [
        [
          "gray-rabbit",
          1
        ],
        [
          "white-rabbit",
          7
        ]
      ],
      "orders": [
        [
          "seeds",
          "white-rabbit"
        ],
        [
          "cabbage",
          "gray-rabbit"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.25,
          "spacing": 4.6,
          "phase": 2
        },
        {
          "row": 3,
          "speed": 1.36,
          "spacing": 4.6,
          "phase": 1
        }
      ],
      "step": 0.26
    },
    {
      "pickup": [
        [
          "seeds",
          1
        ],
        [
          "cabbage",
          4
        ],
        [
          "grown-cabbage",
          7
        ]
      ],
      "drop": [
        [
          "white-rabbit",
          2
        ],
        [
          "gray-rabbit",
          6
        ]
      ],
      "orders": [
        [
          "seeds",
          "white-rabbit"
        ],
        [
          "grown-cabbage",
          "gray-rabbit"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.8,
          "spacing": 3.9,
          "phase": 0.7
        },
        {
          "row": 2,
          "speed": 1.65,
          "spacing": 4,
          "phase": 2.2
        },
        {
          "row": 3,
          "speed": -1.6,
          "spacing": 3.9,
          "phase": 1.4
        }
      ],
      "step": 0.2
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "cues": [
    {
      "goal": "cabbage-get",
      "hint": "hint",
      "hint2": "help",
      "praise": "win",
      "steps": [
        "cabbage-get",
        "gray-give"
      ]
    },
    {
      "goal": "seeds-get",
      "hint": "hint",
      "hint2": "help",
      "praise": "win",
      "steps": [
        "seeds-get",
        "white-give",
        "cabbage-get",
        "gray-give"
      ]
    },
    {
      "goal": "seeds-get",
      "hint": "hint",
      "hint2": "help",
      "praise": "win",
      "steps": [
        "seeds-get",
        "white-give",
        "grown-get",
        "gray-give"
      ]
    }
  ]
};

K.ready({title: "替兔子开一趟邮车", img: config.art.backdrop});

const activity = K.gameTemplates.listenDelivery(config);
const rail = document.querySelector('#garden-delivery-rail');
document.body.append(rail);
const wire = rail.querySelector('canvas');
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const frame = game.canvas.getBoundingClientRect();
  const {w} = game.data;
  const {innerWidth: width, innerHeight: height} = window;
  rail.hidden = width > 640 || height > 360 || frame.width <= 160 || !w ||
    !['play','between'].includes(game.state);
  if (rail.hidden) return;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width; wire.height = height;
  }
  const brush = wire.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const active = new Set();
  [w.recipients, w.goods].forEach((stations, which) => {
    const row = [...stations].sort((left, right) => left[1] - right[1]);
    const sideGoods = which === 1 && row.length === 2 && frame.left >= 110 && height >= 144;
    const sideTop = Math.max(0, Math.min(height - 128, Math.round(frame.top + (frame.height - 128) / 2)));
    const top = which === 0 ? 2 : height - 38;
    const left = Math.round(frame.left + (frame.width - (row.length * 44 + (row.length - 1) * 6)) / 2);
    row.forEach(([key, column], index) => {
      const id = `garden-delivery-${which === 0 ? 'recipient' : 'goods'}-${index}`;
      active.add(id);
      let image = document.getElementById(id);
      if (!image) {
        image = document.createElement('img');
        image.id = id;
        image.alt = '';
        rail.append(image);
      }
      image.classList.toggle('side-goods-reference', sideGoods);
      const src = config.art.icons[key];
      if (image.getAttribute('src') !== src) image.src = src;
      const x = sideGoods ? Math.round(frame.left) - 62 : left + index * 50;
      const y = sideGoods ? sideTop + index * 66 : top;
      Object.assign(image.style, {left: x + 'px', top: y + 'px'});
      brush.beginPath();
      if (sideGoods) brush.moveTo(x + 60, y + 31);
      else brush.moveTo(x + 22, which === 0 ? y + 36 : y);
      brush.lineTo(frame.left + (253 + (column + .5) * 86) * frame.width / 1280,
        frame.top + (149 + (which === 0 ? .5 : 4.5) * 86) * frame.height / 720);
      brush.strokeStyle = '#546d60';
      brush.stroke();
    });
  });
  for (const node of rail.querySelectorAll('img')) if (!active.has(node.id)) node.remove();
};
K.game(activity);
