K.ready({title:"把泡泡送到声音卡",sub:"听准再吹泡泡。",img:"__IMG:child-parent-reading__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:quiet-pond__",
    "frames": [
      "__IMG:boat__",
      "__IMG:boat-row__"
    ],
    "sticker": "__IMG:garden-sticker__",
    "icons": {
      "z": "__IMG:letter-z__",
      "zh": "__IMG:letter-zh__",
      "c": "__IMG:letter-c__",
      "ch": "__IMG:letter-ch__",
      "s": "__IMG:letter-s__",
      "sh": "__IMG:letter-sh__"
    }
  },
  "levels": [
    {
      "rounds": [
        {
          "cards": [
            "z",
            "zh"
          ],
          "target": "zh"
        },
        {
          "cards": [
            "zh",
            "z"
          ],
          "target": "z"
        }
      ],
      "drift": 10,
      "pace": 0.65,
      "tolerance": 61,
      "hints": [
        "重新听同一个声音。",
        "从卡下方吹泡泡。"
      ]
    },
    {
      "rounds": [
        {
          "cards": [
            "c",
            "ch"
          ],
          "target": "c"
        },
        {
          "cards": [
            "sh",
            "s",
            "ch"
          ],
          "target": "sh"
        },
        {
          "cards": [
            "ch",
            "c",
            "zh"
          ],
          "target": "ch"
        }
      ],
      "drift": 25,
      "pace": 0.92,
      "tolerance": 54,
      "hints": [
        "重新听同一个声音。",
        "从卡下方吹泡泡。"
      ]
    },
    {
      "rounds": [
        {
          "cards": [
            "z",
            "zh",
            "s"
          ],
          "target": "z"
        },
        {
          "cards": [
            "c",
            "ch",
            "z"
          ],
          "target": "ch"
        },
        {
          "cards": [
            "s",
            "sh",
            "z"
          ],
          "target": "s"
        },
        {
          "cards": [
            "s",
            "sh",
            "ch"
          ],
          "target": "sh"
        }
      ],
      "drift": 42,
      "pace": 1.19,
      "tolerance": 47,
      "hints": [
        "重新听同一个声音。",
        "从卡下方吹泡泡。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "verified-initial-zh-wav",
      "steps": [
        "verified-initial-zh-wav",
        "verified-initial-z-wav"
      ],
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise"
    },
    {
      "goal": "verified-initial-c-wav",
      "steps": [
        "verified-initial-c-wav",
        "verified-initial-sh-wav",
        "verified-initial-ch-wav"
      ],
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise"
    },
    {
      "goal": "verified-initial-z-wav",
      "steps": [
        "verified-initial-z-wav",
        "verified-initial-ch-wav",
        "verified-initial-s-wav",
        "verified-initial-sh-wav"
      ],
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise"
    }
  ]
};
const activity = K.gameTemplates.wordBubbles(config);

let symbolsByImage;
const cellBySymbol = new Map(Object.keys(config.art.icons).map((symbol, index) => [symbol, index + 1]));
const overlays = [];
const drawStock = activity.draw;

function overlay(index) {
  if (!overlays[index]) {
    const card = document.createElement('span');
    const guide = document.createElement('span');
    card.dataset.authoredVisual = 'garden-current-phonetic-glyph';
    card.style.cssText = 'position:fixed;z-index:6;pointer-events:none;color:#153b31;background:#fff6dc;border:1px solid #426455;border-radius:4px;box-sizing:border-box;text-align:center;font:700 24px/30px sans-serif;';
    guide.setAttribute('aria-hidden', 'true');
    guide.style.cssText = 'position:fixed;z-index:5;pointer-events:none;height:1px;background:#285447;transform-origin:left center;';
    document.body.append(guide, card);
    overlays[index] = {card, guide};
  }
  return overlays[index];
}

function paintRow(entries, bounds) {
  const height = 32, width = 49;
  const top = bounds.top - height - 2;
  if (top < 1 || top + height > innerHeight - 1) return;
  entries.sort((a, b) => a.x - b.x || a.y - b.y);
  entries.forEach(({symbol, x, y}, offset) => {
    const {card, guide} = overlay(offset);
    const xCenter = bounds.left + bounds.width * (offset + .5) / entries.length;
    card.id = 'garden-sound-glyph-' + cellBySymbol.get(symbol) + '-' + offset;
    card.textContent = symbol;
    const left = xCenter - width / 2;
    Object.assign(card.style, {left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px'});
    const yStart = top + height;
    const dx = x - xCenter, dy = y - yStart;
    Object.assign(guide.style, {left: xCenter + 'px', top: yStart + 'px', width: Math.hypot(dx,dy) + 'px',
      transform: 'rotate(' + Math.atan2(dy,dx) + 'rad)'});
    card.hidden = guide.hidden = false;
  });
}

// The template still draws and updates the board. Mirror only glyphs that the
// current world actually paints so an overlay cannot change play or scoring.
activity.draw = function drawWithCompactGlyphs(game, context) {
  for (const {card, guide} of overlays) card.hidden = guide.hidden = true;
  const board = game.canvas.getBoundingClientRect();
  if (board.width >= 340 || board.width <= 0 || !['play','between'].includes(game.state)) {
    return drawStock(game, context);
  }
  symbolsByImage ??= new Map(Object.entries(config.art.icons)
    .map(([symbol, url]) => [new URL(url, document.baseURI).href, symbol]));
  const activeCards = [];
  const observed = new Proxy(context,{
    get(target, key) {
      if (key === 'drawImage') return (image, ...args) => {
        const symbol = symbolsByImage.get(image.src);
        if (symbol && args.length === 4 && Math.max(args[2],args[3]) >= 50) {
          const [left, top, width, height] = args;
          const at = target.getTransform().transformPoint(new DOMPoint(left + width / 2, top + height / 2));
          const projectedX = at.x / game.canvas.width, projectedY = at.y / game.canvas.height;
          if (projectedY < .44) activeCards.push({symbol, x: board.left + projectedX * board.width,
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
  paintRow(activeCards, board);
};

K.game(activity);
