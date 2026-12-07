K.ready({title:"听清再试",sub:"先看老师做一次。",img:"__IMG:field-scene__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "an",
          "cards": [
            "an",
            "en"
          ]
        },
        {
          "target": "en",
          "cards": [
            "an",
            "en"
          ]
        }
      ],
      "drift": 11,
      "pace": 0.65,
      "tolerance": 62,
      "hints": [
        "先听完录音。",
        "用船对准那张卡的下方。"
      ]
    },
    {
      "rounds": [
        {
          "target": "un",
          "cards": [
            "un",
            "ün",
            "in"
          ]
        },
        {
          "target": "ün",
          "cards": [
            "ün",
            "un",
            "en"
          ]
        },
        {
          "target": "in",
          "cards": [
            "in",
            "en",
            "an"
          ]
        }
      ],
      "drift": 25,
      "pace": 0.9,
      "tolerance": 55,
      "hints": [
        "先听完录音。",
        "用船对准那张卡的下方。"
      ]
    },
    {
      "rounds": [
        {
          "target": "yuan",
          "cards": [
            "yuan",
            "yin",
            "yun"
          ]
        },
        {
          "target": "yin",
          "cards": [
            "yuan",
            "yin",
            "yun"
          ]
        },
        {
          "target": "yun",
          "cards": [
            "yuan",
            "yin",
            "yun"
          ]
        },
        {
          "target": "en",
          "cards": [
            "an",
            "en",
            "un"
          ]
        }
      ],
      "drift": 38,
      "pace": 1.19,
      "tolerance": 48,
      "hints": [
        "先听完录音。",
        "用船对准那张卡的下方。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "verified-final-an-wav",
      "steps": [
        "verified-final-an-wav",
        "verified-final-en-wav"
      ],
      "hint": "listen-hint",
      "hint2": "aim-hint",
      "praise": "match-praise"
    },
    {
      "goal": "verified-final-un-wav",
      "steps": [
        "verified-final-un-wav",
        "verified-final-u-diaeresis-n-wav",
        "verified-final-in-wav"
      ],
      "hint": "listen-hint",
      "hint2": "aim-hint",
      "praise": "match-praise"
    },
    {
      "goal": "verified-whole-yuan-wav",
      "steps": [
        "verified-whole-yuan-wav",
        "verified-whole-yin-wav",
        "verified-whole-yun-wav",
        "verified-final-en-wav"
      ],
      "hint": "listen-hint",
      "hint2": "aim-hint",
      "praise": "match-praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:canal-background__",
    "frames": [
      "__IMG:canoe-rest__",
      "__IMG:canoe-moving__"
    ],
    "sticker": "__IMG:sticker__",
    "icons": {
      "an": "__IMG:symbol-1__",
      "en": "__IMG:symbol-2__",
      "in": "__IMG:symbol-3__",
      "un": "__IMG:symbol-4__",
      "ün": "__IMG:symbol-5__",
      "yuan": "__IMG:symbol-6__",
      "yin": "__IMG:symbol-7__",
      "yun": "__IMG:symbol-8__"
    }
  }
};
const activity = K.gameTemplates.wordBubbles(config);
const IS_MERGE = false;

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
