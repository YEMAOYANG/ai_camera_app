K.ready({"title": "给合做小队推材料", "sub": "看谁缺座位、画纸或画笔，把材料推到他旁边。", "img": "__IMG:studio-group__"});

const activityConfig = {
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:workshop-floor__",
    "frames": [
      "__IMG:post-car__",
      "__IMG:post-car-move__"
    ],
    "sticker": "__IMG:album-sticker__",
    "icons": {
      "chair": "__IMG:chair__",
      "paper": "__IMG:paper__",
      "brush": "__IMG:brush__",
      "seat-dock": "__IMG:seat-dock__",
      "paper-dock": "__IMG:paper-dock__",
      "brush-dock": "__IMG:brush-dock__"
    }
  },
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
          "token": "chair",
          "group": "seat"
        },
        {
          "x": 3,
          "y": 3,
          "token": "paper",
          "group": "sheet"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "seat-dock",
          "group": "seat"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "paper-dock",
          "group": "sheet"
        }
      ],
      "hints": [
        "先看缺什么，再想把哪一件推过去。",
        "绕到材料背后，用小车推。"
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
      "step": 0.25,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "chair",
          "group": "seat"
        },
        {
          "x": 4,
          "y": 4,
          "token": "brush",
          "group": "tool"
        },
        {
          "x": 3,
          "y": 3,
          "token": "paper",
          "group": "sheet"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "seat-dock",
          "group": "seat"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "brush-dock",
          "group": "tool"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "paper-dock",
          "group": "sheet"
        }
      ],
      "hints": [
        "先看缺什么，再想把哪一件推过去。",
        "绕到材料背后，用小车推。"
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
      "step": 0.2,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "chair",
          "group": "seat"
        },
        {
          "x": 7,
          "y": 4,
          "token": "paper",
          "group": "sheet"
        },
        {
          "x": 4,
          "y": 2,
          "token": "brush",
          "group": "tool"
        },
        {
          "x": 4,
          "y": 5,
          "token": "chair",
          "group": "seat"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "seat-dock",
          "group": "seat"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "paper-dock",
          "group": "sheet"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "brush-dock",
          "group": "tool"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "seat-dock",
          "group": "seat"
        }
      ],
      "hints": [
        "先看缺什么，再想把哪一件推过去。",
        "绕到材料背后，用小车推。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-intro",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-intro",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-intro",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    }
  ],
  "doneText": "画册小队都拿到适合自己的材料。"
};
const activity = K.gameTemplates.sortingDepot(activityConfig);
const pictureTitles = {chair:'小椅子',paper:'画纸',brush:'画笔','seat-dock':'缺椅子','paper-dock':'缺画纸','brush-dock':'缺画笔'};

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
        if (id && args.length === 4) {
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
