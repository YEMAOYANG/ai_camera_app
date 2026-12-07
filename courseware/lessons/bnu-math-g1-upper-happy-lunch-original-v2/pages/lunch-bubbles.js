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

game.draw = function drawLunchBubbles(engine, canvas) {
  drawBubbles(engine, canvas);
  const round = engine.data.level?.rounds[engine.data.w?.round];
  if (!round) return;
  const width = round.cards.length === 2 ? 286 : 248;
  round.cards.forEach((key, index) => {
    const x = 640 + (index - (round.cards.length - 1) / 2) * 322;
    const image = cards[key];
    if (image?.naturalWidth) canvas.drawImage(image, x - width / 2, 2, width, 151);
  });
};
K.game(game);
