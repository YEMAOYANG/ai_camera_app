K.ready({"title": "听口令给活动寄卡", "sub": "听照片去哪里，开车先拿卡，再穿过车道送。", "img": "__IMG:studio-group__"});

const activityConfig = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:postal-park__",
    "frames": [
      "__IMG:post-car__",
      "__IMG:post-car-move__",
      "__IMG:road-cart__"
    ],
    "sticker": "__IMG:album-sticker__",
    "icons": {
      "family-card": "__IMG:family-card__",
      "beijing-card": "__IMG:beijing-card__",
      "studio-card": "__IMG:studio-card__",
      "family-dock": "__IMG:family-dock__",
      "beijing-dock": "__IMG:beijing-dock__",
      "studio-dock": "__IMG:studio-dock__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "family-card",
          4
        ],
        [
          "beijing-card",
          7
        ]
      ],
      "drop": [
        [
          "family-dock",
          3
        ],
        [
          "beijing-dock",
          7
        ]
      ],
      "orders": [
        [
          "family-card",
          "family-dock"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.7,
          "spacing": 5.7,
          "phase": 1
        }
      ],
      "step": 0.35,
      "hints": [
        "先听要寄的是家里、北京还是同学的照片。",
        "可以重听，等车道空开再继续。"
      ]
    },
    {
      "pickup": [
        [
          "beijing-card",
          4
        ],
        [
          "studio-card",
          7
        ]
      ],
      "drop": [
        [
          "beijing-dock",
          6
        ],
        [
          "studio-dock",
          2
        ]
      ],
      "orders": [
        [
          "beijing-card",
          "beijing-dock"
        ],
        [
          "studio-card",
          "studio-dock"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -0.95,
          "spacing": 5,
          "phase": 1.3
        },
        {
          "row": 3,
          "speed": 1.13,
          "spacing": 5.2,
          "phase": 1.8
        }
      ],
      "step": 0.29,
      "hints": [
        "先听要寄的是家里、北京还是同学的照片。",
        "可以重听，等车道空开再继续。"
      ]
    },
    {
      "pickup": [
        [
          "family-card",
          2
        ],
        [
          "beijing-card",
          5
        ],
        [
          "studio-card",
          8
        ]
      ],
      "drop": [
        [
          "family-dock",
          8
        ],
        [
          "beijing-dock",
          2
        ],
        [
          "studio-dock",
          5
        ]
      ],
      "orders": [
        [
          "studio-card",
          "studio-dock"
        ],
        [
          "family-card",
          "family-dock"
        ],
        [
          "beijing-card",
          "beijing-dock"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.4,
          "spacing": 4.6,
          "phase": 1.7
        },
        {
          "row": 2,
          "speed": 1.5,
          "spacing": 4.8,
          "phase": 1.9
        },
        {
          "row": 3,
          "speed": -1.25,
          "spacing": 4.5,
          "phase": 0.6
        }
      ],
      "step": 0.25,
      "hints": [
        "先听要寄的是家里、北京还是同学的照片。",
        "可以重听，等车道空开再继续。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "take-family-card",
      "steps": [
        "take-family-card",
        "give-family-dock"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-praise"
    },
    {
      "goal": "take-beijing-card",
      "steps": [
        "take-beijing-card",
        "give-beijing-dock",
        "take-studio-card",
        "give-studio-dock"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-praise"
    },
    {
      "goal": "take-studio-card",
      "steps": [
        "take-studio-card",
        "give-studio-dock",
        "take-family-card",
        "give-family-dock",
        "take-beijing-card",
        "give-beijing-dock"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-praise"
    }
  ],
  "doneText": "按画册要写的三种信息，把照片送到对应地方。"
};
const activity = K.gameTemplates.listenDelivery(activityConfig);
const pictureTitles = {'family-card':'家里围桌的照片','beijing-card':'北京天安门照片','studio-card':'同学做画册照片','family-dock':'有家用碗的投递站','beijing-dock':'有北京城楼的投递站','studio-dock':'有画册和画笔的投递站'};

const picturesByUrl = new Map(Object.entries(activityConfig.art.icons)
  .map(([id, url]) => [new URL(url, document.baseURI).href, id]));
const pictureCards = [];
const drawActivity = activity.draw;

function cardAt(index) {
  if (!pictureCards[index]) {
    const image = document.createElement('img');
    const line = document.createElement('span');
    image.dataset.authoredVisual = 'album-physical-teaching-picture';
    image.style.cssText = 'position:fixed;z-index:6;pointer-events:none;object-fit:contain;background:#fff8ea;border:1px solid #476553;border-radius:4px;box-sizing:border-box;';
    line.setAttribute('aria-hidden', 'true');
    line.style.cssText = 'position:fixed;height:1px;z-index:5;pointer-events:none;transform-origin:left center;background:#284e42;';
    document.body.append(line, image);
    pictureCards[index] = {image, line};
  }
  return pictureCards[index];
}

function placeRow(items, board, above, startIndex) {
  if (!items.length) return startIndex;
  const spacing = board.width / items.length;
  const width = Math.min(65, Math.floor(spacing - 4));
  const height = 54;
  // Use the compact board's top and bottom decorative margin. Keep the
  // readable tiles in the same columns and outside the side controls.
  const y = above ? Math.max(2, board.top - height - 2)
    : Math.min(innerHeight - height - 2, board.bottom + 2);
  if (width < 32 || y < 1 || y + height > innerHeight - 1) return startIndex;
  items.sort((a, b) => a.x - b.x);
  items.forEach((item, index) => {
    const x = board.left + (index + .5) * board.width / items.length;
    const {image, line} = cardAt(startIndex++);
    image.id = 'album-view-' + item.id + '-' + item.instance;
    if (image.getAttribute('src') !== activityConfig.art.icons[item.id]) {
      image.src = activityConfig.art.icons[item.id];
      image.alt = pictureTitles[item.id];
    }
    Object.assign(image.style, {left: (x - width / 2) + 'px', top: y + 'px', width: width + 'px', height: height + 'px'});
    const fromY = above ? y + height : y;
    const dx = item.x - x, dy = item.y - fromY;
    Object.assign(line.style, {left: x + 'px', top: fromY + 'px', width: Math.hypot(dx, dy) + 'px',
      transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)'});
    image.hidden = line.hidden = false;
  });
  return startIndex;
}

// The approved factory owns positions, rules and interactions. On a compact
// canvas this rail mirrors every item the factory actually paints.
activity.draw = function drawAlbumWithPictureRails(game, context) {
  for (const {image, line} of pictureCards) image.hidden = line.hidden = true;
  const board = game.canvas.getBoundingClientRect();
  if (board.width >= 340 || board.width <= 0 || !['play', 'between'].includes(game.state)) {
    return drawActivity(game, context);
  }
  const pictures = [], counts = new Map();
  const display = new Proxy(context, {
    get(target, key) {
      if (key === 'drawImage') return (picture, ...args) => {
        const id = picturesByUrl.get(picture.src);
        if (id && args.length === 4 && Math.max(args[2], args[3]) >= 60) {
          const [x, y, width, height] = args;
          const at = target.getTransform().transformPoint(new DOMPoint(x + width / 2, y + height / 2));
          const instance = counts.get(id) ?? 0;
          counts.set(id, instance + 1);
          pictures.push({id, instance, x: board.left + at.x * board.width / game.canvas.width,
            y: board.top + at.y * board.height / game.canvas.height});
        }
        return target.drawImage(picture, ...args);
      };
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  drawActivity(game, display);
  const destinations = pictures.filter(picture => picture.id.endsWith('-dock'));
  const items = pictures.filter(picture => !picture.id.endsWith('-dock'));
  placeRow(items, board, false, placeRow(destinations, board, true, 0));
};

K.game(activity);
