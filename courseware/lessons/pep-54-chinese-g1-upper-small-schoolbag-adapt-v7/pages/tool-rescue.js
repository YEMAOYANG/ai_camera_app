K.ready({"title": "文具泡泡艇", "sub": "听名字，移动小艇，用泡泡碰实物图。", "img": "__IMG:opening-desk__"});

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
      "notebook": "__IMG:notebook__"
    }
  },
  "levels": [
    {
      "rounds": [
        {
          "target": "ruler",
          "cards": [
            "ruler",
            "eraser"
          ]
        },
        {
          "target": "eraser",
          "cards": [
            "ruler",
            "eraser"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.65,
      "tolerance": 62,
      "hints": [
        "点喇叭，听清词尾。",
        "对准亮图，等泡泡发出去。"
      ]
    },
    {
      "rounds": [
        {
          "target": "notebook",
          "cards": [
            "pencilcase",
            "notebook",
            "sharpener"
          ]
        },
        {
          "target": "pencilcase",
          "cards": [
            "sharpener",
            "notebook",
            "pencilcase"
          ]
        }
      ],
      "drift": 37,
      "pace": 1,
      "tolerance": 55,
      "hints": [
        "点喇叭，听清词尾。",
        "对准亮图，等泡泡发出去。"
      ]
    },
    {
      "rounds": [
        {
          "target": "sharpener",
          "cards": [
            "pencil",
            "sharpener",
            "pencilcase"
          ]
        },
        {
          "target": "pencil",
          "cards": [
            "pencilcase",
            "sharpener",
            "pencil"
          ]
        },
        {
          "target": "pencilcase",
          "cards": [
            "pencilcase",
            "pencil",
            "sharpener"
          ]
        }
      ],
      "drift": 52,
      "pace": 1.5,
      "tolerance": 48,
      "hints": [
        "点喇叭，听清词尾。",
        "对准亮图，等泡泡发出去。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "ruler",
      "steps": [
        "ruler",
        "eraser"
      ],
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-praise"
    },
    {
      "goal": "notebook",
      "steps": [
        "notebook",
        "pencilcase"
      ],
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-praise"
    },
    {
      "goal": "sharpener",
      "steps": [
        "sharpener",
        "pencil",
        "pencilcase"
      ],
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-praise"
    }
  ],
  "doneText": "听到工具的名字，泡泡找到了对应的实物。"
};

const activity = K.gameTemplates.wordBubbles(activityConfig);
const ACTIVITY_KIND = "bubble";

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
    ? game.data.w?.caught?.token : undefined;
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
          if (id === resultId && Math.max(width, height) < 60) result = item;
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
