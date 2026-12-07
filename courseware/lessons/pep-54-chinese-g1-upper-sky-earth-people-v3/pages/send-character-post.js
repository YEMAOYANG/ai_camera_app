K.ready({"title": "听清说法，邮车送字", "sub": "听线索，选字卡，过车道送到图上。", "img": "__IMG:park-hero__"});

const activityConfig = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:yard-backdrop__",
    "frames": [
      "__IMG:post-car__",
      "__IMG:post-car-move__",
      "__IMG:road-van__"
    ],
    "sticker": "__IMG:star-sticker__",
    "icons": {
      "sky": "__IMG:sky__",
      "ground": "__IMG:ground__",
      "people": "__IMG:people__",
      "sky-dock": "__IMG:sky-dock__",
      "ground-dock": "__IMG:ground-dock__",
      "people-dock": "__IMG:people-dock__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "sky",
          4
        ],
        [
          "ground",
          6
        ]
      ],
      "drop": [
        [
          "sky-dock",
          4
        ],
        [
          "ground-dock",
          6
        ]
      ],
      "orders": [
        [
          "sky",
          "sky-dock"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.72,
          "spacing": 5.8,
          "phase": 1
        }
      ],
      "step": 0.34,
      "hints": [
        "想想在说什么，再找那一张字卡。",
        "点喇叭可以重听。先拿，再过路。"
      ]
    },
    {
      "pickup": [
        [
          "sky",
          2
        ],
        [
          "ground",
          4
        ],
        [
          "people",
          8
        ]
      ],
      "drop": [
        [
          "sky-dock",
          2
        ],
        [
          "ground-dock",
          4
        ],
        [
          "people-dock",
          8
        ]
      ],
      "orders": [
        [
          "ground",
          "ground-dock"
        ],
        [
          "people",
          "people-dock"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -0.95,
          "spacing": 5,
          "phase": 1.1
        },
        {
          "row": 3,
          "speed": 1.18,
          "spacing": 5.2,
          "phase": 1.7
        }
      ],
      "step": 0.29,
      "hints": [
        "想想在说什么，再找那一张字卡。",
        "点喇叭可以重听。先拿，再过路。"
      ]
    },
    {
      "pickup": [
        [
          "sky",
          1
        ],
        [
          "ground",
          4
        ],
        [
          "people",
          7
        ]
      ],
      "drop": [
        [
          "sky-dock",
          7
        ],
        [
          "ground-dock",
          1
        ],
        [
          "people-dock",
          4
        ]
      ],
      "orders": [
        [
          "people",
          "people-dock"
        ],
        [
          "sky",
          "sky-dock"
        ],
        [
          "ground",
          "ground-dock"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.5,
          "spacing": 4.6,
          "phase": 1.7
        },
        {
          "row": 2,
          "speed": 1.63,
          "spacing": 4.8,
          "phase": 1.9
        },
        {
          "row": 3,
          "speed": -1.3,
          "spacing": 4.5,
          "phase": 0.6
        }
      ],
      "step": 0.24,
      "hints": [
        "想想在说什么，再找那一张字卡。",
        "点喇叭可以重听。先拿，再过路。"
      ]
    }
  ],
  "doneText": "认出的字回到对应的生活画面。",
  "cues": [
    {
      "goal": "take-sky",
      "steps": [
        "take-sky",
        "bring-sky"
      ],
      "hint": "delivery-hint",
      "hint2": "delivery-help",
      "praise": "delivery-praise"
    },
    {
      "goal": "take-ground",
      "steps": [
        "take-ground",
        "bring-ground",
        "take-people",
        "bring-people"
      ],
      "hint": "delivery-hint",
      "hint2": "delivery-help",
      "praise": "delivery-praise"
    },
    {
      "goal": "take-people",
      "steps": [
        "take-people",
        "bring-people",
        "take-sky",
        "bring-sky",
        "take-ground",
        "bring-ground"
      ],
      "hint": "delivery-hint",
      "hint2": "delivery-help",
      "praise": "delivery-praise"
    }
  ]
};
const activity = K.gameTemplates.listenDelivery(activityConfig);
const ACTIVITY_KIND = "delivery";
const imagesByUrl = new Map(Object.entries(activityConfig.art.icons)
  .map(([id, url]) => [new URL(url, document.baseURI).href, id]));
const pictureTitles = {
  sky: '天字卡', ground: '地字卡', people: '人字卡',
  'sky-dock': '高处的白云图', 'ground-dock': '脚下的草坪图',
  'people-dock': '长椅旁的人物图'
};
const writtenTargetGlyphs = { sky: '天', ground: '地', people: '人' };
const pictureCards = new Map();
const pointLines = [];
const drawActivity = activity.draw;

function hidePictureRail() {
  for (const item of pictureCards.values()) item.hidden = true;
  for (const line of pointLines) line.hidden = true;
}

function getPictureCard(id) {
  if (!pictureCards.has(id)) {
    const glyph = writtenTargetGlyphs[id];
    const image = document.createElement(glyph ? 'span' : 'img');
    image.id = 'sky-earth-view-' + id;
    if (glyph) {
      image.textContent = glyph;
      image.setAttribute('aria-label', pictureTitles[id]);
    } else {
      image.src = activityConfig.art.icons[id];
      image.alt = pictureTitles[id];
    }
    image.dataset.authoredVisual = 'sky-earth-physical-teaching-picture';
    image.style.cssText = 'position:fixed;z-index:6;pointer-events:none;object-fit:contain;background:#fff8ea;border:1px solid #476553;border-radius:4px;box-sizing:border-box;';
    if (glyph) {
      image.style.color = '#173a33';
      image.style.font = '700 26px / 30px sans-serif';
      image.style.textAlign = 'center';
    }
    document.body.append(image);
    pictureCards.set(id, image);
  }
  return pictureCards.get(id);
}

function placeRailLine(index, x, y, destination) {
  if (!pointLines[index]) {
    const node = document.createElement('span');
    node.setAttribute('aria-hidden', 'true');
    node.style.cssText = 'position:fixed;height:1px;z-index:5;pointer-events:none;transform-origin:left center;background:#284e42;';
    document.body.append(node);
    pointLines[index] = node;
  }
  const line = pointLines[index];
  const dx = destination.x - x, dy = destination.y - y;
  Object.assign(line.style, {
    left: x + 'px', top: y + 'px', width: Math.hypot(dx, dy) + 'px',
    transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)'
  });
  line.hidden = false;
}

function placePictureRow(row, board, top, index) {
  const height = 32, width = 49;
  const y = top ? board.top - height - 3 : board.bottom + 3;
  if (y < 1 || y + height > innerHeight - 1) return index;
  row.sort((a, b) => a.x - b.x);
  row.forEach(({ id, x, y: destinationY }, position) => {
    const cardX = board.left + (position + 0.5) * board.width / row.length - width / 2;
    const image = getPictureCard(id);
    Object.assign(image.style, {
      left: cardX + 'px', top: y + 'px', width: width + 'px', height: height + 'px'
    });
    image.hidden = false;
    placeRailLine(index++, cardX + width / 2, top ? y + height : y, { x, y: destinationY });
  });
  return index;
}

// Mirror the exact items as presented by the approved factory. Their
// mechanics, position, ownership, scoring and hit tests are never changed.
activity.draw = function drawSchoolbagWithPictureRails(game, context) {
  const board = game.canvas.getBoundingClientRect();
  hidePictureRail();
  if (board.width >= 340 || board.width <= 0 || !['play', 'between'].includes(game.state)) {
    return drawActivity(game, context);
  }
  const frame = new Map();
  const display = new Proxy(context, {
    get(target, key) {
      if (key === 'drawImage') return (picture, ...args) => {
        const id = imagesByUrl.get(picture.src);
        if (id && args.length === 4 && Math.max(args[2], args[3]) >= 60 && !frame.has(id)) {
          const [x, y, width, height] = args;
          const at = target.getTransform().transformPoint(new DOMPoint(x + width / 2, y + height / 2));
          frame.set(id, {
            id, x: board.left + at.x * board.width / game.canvas.width,
            y: board.top + at.y * board.height / game.canvas.height
          });
        }
        return target.drawImage(picture, ...args);
      };
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  drawActivity(game, display);
  // The only rail shown above the bubble game contains every real option,
  // never the answer key. Trucks show destination pictures above the map
  // and pickup pictures below it. Lines associate pictures with the board.
  const top = [], bottom = [];
  for (const item of frame.values()) {
    if (ACTIVITY_KIND === 'bubble') {
      if (item.y < board.top + board.height * .47) top.push(item);
    } else {
      if (item.y < board.top + board.height * .44) top.push(item);
      if (item.y > board.top + board.height * .62) bottom.push(item);
    }
  }
  const next = placePictureRow(top, board, true, 0);
  placePictureRow(bottom, board, false, next);
};

K.game(activity);
