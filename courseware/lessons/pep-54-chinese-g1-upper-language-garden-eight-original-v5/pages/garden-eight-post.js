const config = {
  "levels": [
    {
      "pickup": [
        [
          "wish-walk",
          3
        ],
        [
          "wish-reading",
          6
        ]
      ],
      "drop": [
        [
          "grandpa",
          3
        ],
        [
          "friend",
          6
        ]
      ],
      "orders": [
        [
          "wish-walk",
          "grandpa"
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
          "wish-walk",
          2
        ],
        [
          "wish-reading",
          6
        ],
        [
          "wish-drawing",
          8
        ]
      ],
      "drop": [
        [
          "grandpa",
          1
        ],
        [
          "friend",
          5
        ],
        [
          "sister",
          7
        ]
      ],
      "orders": [
        [
          "wish-reading",
          "friend"
        ],
        [
          "wish-walk",
          "grandpa"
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
          "wish-walk",
          1
        ],
        [
          "wish-reading",
          4
        ],
        [
          "wish-drawing",
          7
        ]
      ],
      "drop": [
        [
          "grandpa",
          6
        ],
        [
          "friend",
          2
        ],
        [
          "sister",
          4
        ]
      ],
      "orders": [
        [
          "wish-drawing",
          "sister"
        ],
        [
          "wish-reading",
          "friend"
        ],
        [
          "wish-walk",
          "grandpa"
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
      "goal": "wish-walk",
      "steps": [
        "wish-walk",
        "grandpa"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-win"
    },
    {
      "goal": "wish-reading",
      "steps": [
        "wish-reading",
        "friend",
        "wish-walk",
        "grandpa"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-win"
    },
    {
      "goal": "wish-drawing",
      "steps": [
        "wish-drawing",
        "sister",
        "wish-reading",
        "friend",
        "wish-walk",
        "grandpa"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:post-car__",
      "__IMG:post-car-loaded__",
      "__IMG:road-car__"
    ],
    "icons": {
      "wish-walk": "__IMG:wish-walk__",
      "wish-reading": "__IMG:wish-reading__",
      "wish-drawing": "__IMG:wish-drawing__",
      "grandpa": "__IMG:grandpa__",
      "friend": "__IMG:friend__",
      "sister": "__IMG:sister__"
    },
    "backdrop": "__IMG:garden-eight-post-stage__",
    "sticker": "__IMG:reward-sticker__"
  }
};

K.ready({title: "把合适的祝福送到", img: config.art.backdrop});
const activity = K.gameTemplates.listenDelivery(config);

function teachingRows(world) {
  const station = (id, col, row) => ({id, x: 253 + (col + .5) * 86, y: 149 + (row + .5) * 86});
  const recipients = Array.from(world.recipients, ([id, col]) => station(id, col, 0));
  const goods = Array.from(world.goods, ([id, col]) => {
    if (id !== world.carried) return station(id, col, 4);
    return station(id, world.vx, world.vy);
  });
  return [recipients, goods];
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
