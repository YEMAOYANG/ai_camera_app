K.ready({title:"听清再试",sub:"先看老师做一次。",img:"__IMG:field-scene__"});
const config = {
  "voiceLead": true,
  "levels": [
    {
      "board": [
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          "r",
          null,
          "én"
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "r",
          "én",
          "rén"
        ]
      ],
      "targets": [
        "rén"
      ],
      "seconds": 0.38,
      "hints": [
        "看看架上的目标，再找两张合在一起的。",
        "试试让两张在同一排。"
      ]
    },
    {
      "board": [
        [
          "n",
          null,
          "x",
          null
        ],
        [
          null,
          null,
          "īn",
          null
        ],
        [
          "án",
          null,
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "walls": [
        5
      ],
      "pairs": [
        [
          "n",
          "án",
          "nán"
        ],
        [
          "x",
          "īn",
          "xīn"
        ]
      ],
      "targets": [
        "nán",
        "xīn"
      ],
      "seconds": 0.28,
      "hints": [
        "看看架上的目标，再找两张合在一起的。",
        "试试让两张在同一排。"
      ]
    },
    {
      "board": [
        [
          "r",
          "ūn",
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          null,
          "én",
          null
        ],
        [
          null,
          null,
          "h",
          null
        ]
      ],
      "walls": [
        5,
        11
      ],
      "pairs": [
        [
          "r",
          "én",
          "rén"
        ],
        [
          "h",
          "ūn",
          "hūn"
        ]
      ],
      "targets": [
        "rén",
        "hūn"
      ],
      "seconds": 0.2,
      "hints": [
        "看看架上的目标，再找两张合在一起的。",
        "试试让两张在同一排。"
      ]
    }
  ],
  "art": {
    "backdrop": "__IMG:canal-background__",
    "frames": [
      "__IMG:cart-rest__",
      "__IMG:cart-moving__"
    ],
    "sticker": "__IMG:sticker__",
    "icons": {
      "r": "__IMG:symbol-20__",
      "én": "__IMG:symbol-21__",
      "rén": "__IMG:symbol-19__",
      "n": "__IMG:symbol-22__",
      "án": "__IMG:symbol-23__",
      "nán": "__IMG:symbol-24__",
      "l": "__IMG:symbol-25__",
      "ún": "__IMG:symbol-26__",
      "lún": "__IMG:symbol-18__",
      "x": "__IMG:symbol-27__",
      "īn": "__IMG:symbol-28__",
      "xīn": "__IMG:symbol-29__",
      "h": "__IMG:symbol-30__",
      "ūn": "__IMG:symbol-31__",
      "hūn": "__IMG:symbol-32__"
    }
  },
  "cues": [
    {
      "goal": "goal-one",
      "hint": "slide-hint",
      "hint2": "slide-help",
      "praise": "slide-praise"
    },
    {
      "goal": "goal-more",
      "hint": "slide-hint",
      "hint2": "slide-help",
      "praise": "slide-praise"
    },
    {
      "goal": "goal-final",
      "hint": "slide-hint",
      "hint2": "slide-help",
      "praise": "slide-praise"
    }
  ]
};
const activity = K.gameTemplates.slideMerge(config);
const IS_MERGE = true;

const symbolsByImage = new Map(Object.entries(config.art.icons)
  .map(([symbol, url]) => [new URL(url, document.baseURI).href, symbol]));
const cellBySymbol = new Map(Object.keys(config.art.icons).map((symbol, index) => [symbol, index + 1]));
const overlays = [];
const drawStock = activity.draw;

function overlay(index) {
  if (!overlays[index]) {
    const card = document.createElement('span');
    const guide = document.createElement('span');
    card.dataset.authoredVisual = 'nasal-current-phonetic-glyph';
    card.style.cssText = 'position:fixed;z-index:6;pointer-events:none;color:#153b31;background:#fff6dc;border:1px solid #426455;border-radius:4px;box-sizing:border-box;text-align:center;font:700 24px/30px sans-serif;';
    guide.setAttribute('aria-hidden', 'true');
    guide.style.cssText = 'position:fixed;z-index:5;pointer-events:none;height:1px;background:#285447;transform-origin:left center;';
    document.body.append(guide, card);
    overlays[index] = {card, guide};
  }
  return overlays[index];
}

function paintRow(entries, bounds, above, first) {
  const height = 32, width = 49;
  const top = above ? bounds.top - height - 2 : bounds.bottom + 2;
  if (top < 1 || top + height > innerHeight - 1) return first;
  entries.sort((a, b) => a.x - b.x || a.y - b.y);
  entries.forEach(({symbol, x, y}, offset) => {
    const {card, guide} = overlay(first + offset);
    const xCenter = bounds.left + bounds.width * (offset + .5) / entries.length;
    card.id = 'nasal-glyph-' + (above ? 'upper-' : 'lower-') + cellBySymbol.get(symbol) + '-' + offset;
    card.textContent = symbol.normalize('NFD').replace('a', 'ɑ').normalize('NFC');
    card.style.fontSize = (symbol.length >= 4 ? 19 : symbol.length === 3 ? 21 : 24) + 'px';
    const left = xCenter - width / 2;
    Object.assign(card.style, {left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px'});
    const yStart = above ? top + height : top;
    const dx = x - xCenter, dy = y - yStart;
    Object.assign(guide.style, {left: xCenter + 'px', top: yStart + 'px', width: Math.hypot(dx,dy) + 'px',
      transform: 'rotate(' + Math.atan2(dy,dx) + 'rad)'});
    card.hidden = guide.hidden = false;
  });
  return first + entries.length;
}

// The template still draws and updates the board. Mirror only glyphs that the
// current world actually paints so an overlay cannot change play or scoring.
activity.draw = function drawWithCompactGlyphs(game, context) {
  for (const {card, guide} of overlays) card.hidden = guide.hidden = true;
  const board = game.canvas.getBoundingClientRect();
  if (board.width >= 340 || board.width <= 0 || !['play','between'].includes(game.state)) {
    return drawStock(game, context);
  }
  const upper = [], lower = [];
  const observed = new Proxy(context,{
    get(target, key) {
      if (key === 'drawImage') return (image, ...args) => {
        const symbol = symbolsByImage.get(image.src);
        if (symbol && args.length === 4 && Math.max(args[2],args[3]) >= 50) {
          const [left, top, width, height] = args;
          const at = target.getTransform().transformPoint(new DOMPoint(left + width / 2, top + height / 2));
          const projectedX = at.x / game.canvas.width, projectedY = at.y / game.canvas.height;
          const row = IS_MERGE ? (projectedX > .62 ? upper : lower) : (projectedY < .44 ? upper : null);
          if (row) row.push({symbol, x: board.left + projectedX * board.width,
            y: board.top + projectedY * board.height});
        }
        return target.drawImage(image, ...args);
      };
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  drawStock(game, observed);
  const next = paintRow(upper, board, true, 0);
  if (IS_MERGE) paintRow(lower, board, false, next);
};

K.game(activity);
