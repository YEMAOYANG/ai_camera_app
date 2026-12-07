const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "cards": [
            "few-spoon-2",
            "eq-plate-2"
          ],
          "target": "eq-plate-2"
        },
        {
          "cards": [
            "few-spoon-2",
            "eq-plate-2"
          ],
          "target": "few-spoon-2"
        }
      ],
      "drift": 11,
      "pace": 0.75,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "cards": [
            "more-cup-4",
            "few-spoon-4",
            "eq-plate-4"
          ],
          "target": "eq-plate-4"
        },
        {
          "cards": [
            "more-cup-4",
            "few-spoon-4",
            "eq-plate-4"
          ],
          "target": "few-spoon-4"
        },
        {
          "cards": [
            "more-cup-4",
            "few-spoon-4",
            "eq-plate-4"
          ],
          "target": "more-cup-4"
        }
      ],
      "drift": 21,
      "pace": 0.75,
      "tolerance": 60
    },
    {
      "rounds": [
        {
          "cards": [
            "eq-plate-6",
            "more-cup-6",
            "few-spoon-6"
          ],
          "target": "eq-plate-6"
        },
        {
          "cards": [
            "eq-plate-6",
            "more-cup-6",
            "few-spoon-6"
          ],
          "target": "few-spoon-6"
        },
        {
          "cards": [
            "eq-plate-6",
            "more-cup-6",
            "few-spoon-6"
          ],
          "target": "more-cup-6"
        }
      ],
      "drift": 27,
      "pace": 0.75,
      "tolerance": 58
    }
  ],
  "cues": [
    {
      "goal": "find-equal",
      "steps": [
        "find-equal",
        "find-few"
      ],
      "hint": "boat-hint",
      "hint2": "boat-help",
      "praise": "boat-win"
    },
    {
      "goal": "find-equal",
      "steps": [
        "find-equal",
        "find-few",
        "find-more"
      ],
      "hint": "boat-hint",
      "hint2": "boat-help",
      "praise": "boat-win"
    },
    {
      "goal": "find-equal",
      "steps": [
        "find-equal",
        "find-few",
        "find-more"
      ],
      "hint": "boat-hint",
      "hint2": "boat-help",
      "praise": "boat-win"
    }
  ],
  "art": {
    "backdrop": "__IMG:pond-background__",
    "sticker": "__IMG:lunch-sticker__",
    "frames": [
      "__IMG:boat__"
    ],
    "icons": {
      "eq-plate-2": "__IMG:eq-plate-2__",
      "few-spoon-2": "__IMG:few-spoon-2__",
      "more-cup-2": "__IMG:more-cup-2__",
      "eq-plate-4": "__IMG:eq-plate-4__",
      "few-spoon-4": "__IMG:few-spoon-4__",
      "more-cup-4": "__IMG:more-cup-4__",
      "eq-plate-6": "__IMG:eq-plate-6__",
      "few-spoon-6": "__IMG:few-spoon-6__",
      "more-cup-6": "__IMG:more-cup-6__"
    }
  }
};
K.ready({title: "找刚好、不够或多出的图"});
const game = K.gameTemplates.wordBubbles(config);

const drawBubbles = game.draw;
const cards = Object.fromEntries(Object.entries(config.art.icons).map(([key, src]) => {
  const image = new Image();
  image.src = src;
  return [key, image];
}));

function paintPair(canvas, key, x, width) {
  const image = cards[key];
  if (!image?.naturalWidth) return;
  const guests = Number(key.split('-').at(-1));
  const largest = guests + Number(key.startsWith('more-'));
  const span = Math.min(103 * (largest - 1), 660);
  // Both rows and the links undergo the same affine mapping. Extra items
  // remain at the original edge; every card in the round gets equal space.
  const sourceWidth = span + 106;
  const contentWidth = Math.min(width - 14, sourceWidth * 1.38);
  canvas.fillStyle = '#fff6df';
  canvas.fillRect(x - width / 2, 2, width, 184);
  canvas.drawImage(image, (image.naturalWidth - sourceWidth) / 2, 111,
    sourceWidth, 295, x - contentWidth / 2, 6, contentWidth, 174);
  if (key.startsWith('eq-plate-')) {
    const step = span / (guests - 1);
    const y = 6 + (361 - 111) * 174 / 295;
    const radius = Math.min(31, (step * contentWidth / sourceWidth) * 0.39);
    // Redraw one clean, thick plate at every original column center. The
    // replacement affects only the old plate band, below the pairing links.
    canvas.fillStyle = '#fff6df';
    canvas.fillRect(x - width / 2 + 1, y - 15, width - 2, 33);
    for (let i = 0; i < guests; i++) {
      const column = x + (i - (guests - 1) / 2) * step * contentWidth / sourceWidth;
      canvas.fillStyle = '#297594';
      canvas.beginPath();
      canvas.ellipse(column, y, radius, 16, 0, 0, 2 * Math.PI);
      canvas.fill();
      canvas.fillStyle = '#cdeaf0';
      canvas.beginPath();
      canvas.ellipse(column, y - 1, radius * 0.52, 5, 0, 0, 2 * Math.PI);
      canvas.fill();
    }
  }
}

game.draw = function drawLunchBubbles(engine, canvas) {
  drawBubbles(engine, canvas);
  const round = engine.data.level?.rounds[engine.data.w?.round];
  if (!round) return;
  const width = round.cards.length === 2 ? 332 : 375;
  const centers = round.cards.length === 2 ? [467, 813] : [239, 640, 1041];
  round.cards.forEach((key, index) => paintPair(canvas, key, centers[index], width));
};
K.game(game);
