const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "cues": [
    {
      "steps": [
        "door-shut",
        "door-open"
      ],
      "goal": "door-shut",
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-win"
    },
    {
      "steps": [
        "boat-after",
        "boat-before"
      ],
      "goal": "boat-after",
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-win"
    },
    {
      "steps": [
        "bird-out",
        "bird-in"
      ],
      "goal": "bird-out",
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-win"
    }
  ],
  "levels": [
    {
      "rounds": [
        {
          "target": "door-shut",
          "cards": [
            "door-open",
            "door-shut"
          ]
        },
        {
          "target": "door-open",
          "cards": [
            "door-shut",
            "door-open"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.75,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "target": "boat-after",
          "cards": [
            "boat-before",
            "boat-after"
          ]
        },
        {
          "target": "boat-before",
          "cards": [
            "boat-after",
            "boat-before"
          ]
        }
      ],
      "drift": 32,
      "pace": 1.02,
      "tolerance": 54
    },
    {
      "rounds": [
        {
          "target": "bird-out",
          "cards": [
            "bird-in",
            "bird-out"
          ]
        },
        {
          "target": "bird-in",
          "cards": [
            "bird-out",
            "bird-in"
          ]
        }
      ],
      "drift": 45,
      "pace": 1.25,
      "tolerance": 49
    }
  ],
  "art": {
    "frames": [
      "__IMG:bubble-boat__"
    ],
    "icons": {
      "door-open": "__IMG:door-open__",
      "door-shut": "__IMG:door-shut__",
      "boat-before": "__IMG:boat-before__",
      "boat-after": "__IMG:boat-after__",
      "bird-in": "__IMG:bird-in__",
      "bird-out": "__IMG:bird-out__"
    },
    "backdrop": "__IMG:garden-five-bubbles-background__",
    "sticker": "__IMG:reward-blossom__"
  }
};

K.ready({title: "给相反的图送泡泡", img: config.art.backdrop});
const oppositeActivity = K.gameTemplates.wordBubbles(config);
// Mirror the live board's cards at readable size without taking over any input.
if (typeof document !== 'undefined') {
  const detail = K.$('#garden-five-opposite-rail');
  document.body.append(detail);
  const canvas = detail.querySelector('canvas');
  const cards = Array.from(detail.querySelectorAll('img'));
  const drawBoard = oppositeActivity.draw;
  oppositeActivity.draw = (game, context) => {
    drawBoard(game, context);
    const {w, level: currentLevel} = game.data;
    const active = currentLevel?.rounds[w?.round]?.cards;
    const caught = game.auto && game.autoLoop && game.level === 0 && game.state === 'between'
      ? w?.caught : null;
    const width = window.innerWidth;
    const height = window.innerHeight;
    detail.hidden = !(width <= 450 && height <= 215 && (active || caught)
      && (game.state === 'play' || game.state === 'between'));
    if (detail.hidden) return;
    const board = game.canvas.getBoundingClientRect();
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const wire = canvas.getContext('2d');
    wire.clearRect(0, 0, width, height);
    wire.strokeStyle = '#4b7373';
    wire.lineWidth = 1;
    const size = 48;
    const gap = 12;
    const top = Math.max(2, board.top - size + 9);
    if (caught && config.art.icons[caught.token]) {
      const [picture, other] = cards;
      if (picture.getAttribute('src') !== config.art.icons[caught.token]) picture.src = config.art.icons[caught.token];
      picture.hidden = false;
      other.hidden = true;
      const center = board.left + caught.x * board.width / 1280;
      picture.style.left = center - size / 2 + 'px';
      picture.style.top = top + 'px';
      wire.beginPath();
      wire.moveTo(center, top + size);
      wire.lineTo(center, board.top + (active ? 357 : 250) * board.height / 720);
      wire.stroke();
      return;
    }
    for (const [index, card] of cards.entries()) {
      const value = active?.[index];
      card.hidden = !value;
      if (!value) continue;
      if (card.getAttribute('src') !== config.art.icons[value]) card.src = config.art.icons[value];
      const offset = index - (active.length - 1) / 2;
      const x = board.left + board.width / 2 + offset * (size + gap);
      card.style.left = x - size / 2 + 'px';
      card.style.top = top + 'px';
      // wordBubbles@1 draws active cards at y=250 with this horizontal drift.
      const spread = active.length === 2 ? 310 : 238;
      const movement = Math.sin(w.t * currentLevel.pace + index * 1.48 + w.round * .9) * currentLevel.drift;
      const boardX = board.left + (640 + offset * spread + movement) * board.width / 1280;
      const boardY = board.top + 192 * board.height / 720;
      wire.beginPath();
      wire.moveTo(x, top + size);
      wire.lineTo(boardX, boardY);
      wire.stroke();
    }
  };
}
K.game(oppositeActivity);
