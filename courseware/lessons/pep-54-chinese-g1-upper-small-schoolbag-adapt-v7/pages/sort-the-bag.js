K.ready({"title": "文具小车送到站", "sub": "听做什么，先拿工具，再开车送到图上需要的位置。", "img": "__IMG:opening-desk__"});

const activityConfig = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "icons": {
      "ruler": "__IMG:ruler__",
      "eraser": "__IMG:eraser__",
      "pencilcase": "__IMG:pencilcase__",
      "pencil": "__IMG:pencil__",
      "sharpener": "__IMG:sharpener__",
      "notebook": "__IMG:notebook__",
      "task-line": "__IMG:task-line__",
      "task-erase": "__IMG:task-erase__",
      "task-pens": "__IMG:task-pens__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "ruler",
          4
        ],
        [
          "eraser",
          6
        ]
      ],
      "drop": [
        [
          "task-line",
          4
        ],
        [
          "task-erase",
          6
        ]
      ],
      "orders": [
        [
          "ruler",
          "task-line"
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
      "step": 0.34,
      "hints": [
        "先想这件文具的用处，等路空开再走。",
        "路慢下来了。看亮起来的站台，也可以重听。"
      ]
    },
    {
      "pickup": [
        [
          "ruler",
          2
        ],
        [
          "pencilcase",
          4
        ],
        [
          "eraser",
          8
        ]
      ],
      "drop": [
        [
          "task-line",
          2
        ],
        [
          "task-pens",
          4
        ],
        [
          "task-erase",
          8
        ]
      ],
      "orders": [
        [
          "pencilcase",
          "task-pens"
        ],
        [
          "eraser",
          "task-erase"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1,
          "spacing": 4.9,
          "phase": 1.1
        },
        {
          "row": 3,
          "speed": 1.18,
          "spacing": 5.2,
          "phase": 1.7
        }
      ],
      "step": 0.28,
      "hints": [
        "先想这件文具的用处，等路空开再走。",
        "路慢下来了。看亮起来的站台，也可以重听。"
      ]
    },
    {
      "pickup": [
        [
          "ruler",
          1
        ],
        [
          "pencilcase",
          4
        ],
        [
          "eraser",
          7
        ]
      ],
      "drop": [
        [
          "task-line",
          7
        ],
        [
          "task-pens",
          1
        ],
        [
          "task-erase",
          4
        ]
      ],
      "orders": [
        [
          "eraser",
          "task-erase"
        ],
        [
          "ruler",
          "task-line"
        ],
        [
          "pencilcase",
          "task-pens"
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
      "step": 0.23,
      "hints": [
        "先想这件文具的用处，等路空开再走。",
        "路慢下来了。看亮起来的站台，也可以重听。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "take-ruler",
      "steps": [
        "take-ruler",
        "give-ruler"
      ],
      "hint": "ride-hint",
      "hint2": "ride-help",
      "praise": "ride-praise"
    },
    {
      "goal": "take-pencilcase",
      "steps": [
        "take-pencilcase",
        "give-pencilcase",
        "take-eraser",
        "give-eraser"
      ],
      "hint": "ride-hint",
      "hint2": "ride-help",
      "praise": "ride-praise"
    },
    {
      "goal": "take-eraser",
      "steps": [
        "take-eraser",
        "give-eraser",
        "take-ruler",
        "give-ruler",
        "take-pencilcase",
        "give-pencilcase"
      ],
      "hint": "ride-hint",
      "hint2": "ride-help",
      "praise": "ride-praise"
    }
  ],
  "doneText": "每件文具送到用得上的地方。"
};

const activity = K.gameTemplates.listenDelivery(activityConfig);
const ACTIVITY_KIND = "delivery";

const imagesByUrl = new Map(Object.entries(activityConfig.art.icons)
  .map(([id, url]) => [new URL(url, document.baseURI).href, id]));
const pictureTitles = {
  ruler: '尺子', eraser: '橡皮', pencilcase: '笔袋', pencil: '铅笔',
  sharpener: '转笔刀', notebook: '作业本', 'task-line': '两个点的纸',
  'task-erase': '铅笔乱线', 'task-pens': '桌面上的散笔'
};
const pictureCards = new Map();
const pointLines = [];
const drawActivity = activity.draw;

function hidePictureRail() {
  for (const item of pictureCards.values()) item.hidden = true;
  for (const line of pointLines) line.hidden = true;
}

function getPictureCard(id, slot = id) {
  if (!pictureCards.has(slot)) {
    const image = document.createElement('img');
    image.id = 'schoolbag-view-' + slot;
    image.dataset.authoredVisual = 'schoolbag-physical-teaching-picture';
    image.style.cssText = 'position:fixed;z-index:6;pointer-events:none;object-fit:contain;background:#fff8ea;border:1px solid #476553;border-radius:4px;box-sizing:border-box;';
    document.body.append(image);
    pictureCards.set(slot, image);
  }
  const image = pictureCards.get(slot);
  if (image.dataset.icon !== id) {
    image.dataset.icon = id;
    image.src = activityConfig.art.icons[id];
    image.alt = pictureTitles[id];
  }
  return image;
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

function placeDemoResult(result, board, lineIndex) {
  if (!result) return;
  const width = 49, height = 32, left = board.right + 6;
  if (left + width > innerWidth - 1) return;
  const top = Math.max(board.top, Math.min(result.y - height / 2, board.bottom - height));
  const image = getPictureCard(result.id, 'demo-result');
  Object.assign(image.style, {
    left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px',
    borderWidth: '2px'
  });
  image.hidden = false;
  placeRailLine(lineIndex, left, top + height / 2, result);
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
  const resultId = game.auto && game.autoLoop && game.state === 'between' && game.level === 0
    ? game.data.w?.carried : undefined;
  let result;
  const display = new Proxy(context, {
    get(target, key) {
      if (key === 'drawImage') return (picture, ...args) => {
        const id = imagesByUrl.get(picture.src);
        if (id && args.length === 4) {
          const [x, y, width, height] = args;
          const at = target.getTransform().transformPoint(new DOMPoint(x + width / 2, y + height / 2));
          const item = {
            id, x: board.left + at.x * board.width / game.canvas.width,
            y: board.top + at.y * board.height / game.canvas.height
          };
          // The template draws the cargo indicator to the right of all stations.
          if (id === resultId && at.x > game.canvas.width * .84) result = item;
          if (Math.max(width, height) >= 60 && !frame.has(id)) frame.set(id, item);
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
  placeDemoResult(result, board, placePictureRow(bottom, board, false, next));
};

K.game(activity);
