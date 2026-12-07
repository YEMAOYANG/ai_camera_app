const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "cards": [
            "two-shapes",
            "two-colors"
          ],
          "target": "two-colors"
        },
        {
          "cards": [
            "shapes-shapes",
            "shapes-colors"
          ],
          "target": "shapes-shapes"
        }
      ],
      "drift": 11,
      "pace": 0.7,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "cards": [
            "shapes-colors",
            "shapes-shapes"
          ],
          "target": "shapes-shapes"
        },
        {
          "cards": [
            "shapes-colors",
            "shapes-shapes"
          ],
          "target": "shapes-colors"
        }
      ],
      "drift": 22,
      "pace": 0.7,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "cards": [
            "shapes-colors",
            "shapes-twogroups",
            "shapes-shapes"
          ],
          "target": "shapes-shapes"
        },
        {
          "cards": [
            "shapes-colors",
            "shapes-twogroups",
            "shapes-shapes"
          ],
          "target": "shapes-colors"
        }
      ],
      "drift": 29,
      "pace": 0.7,
      "tolerance": 61
    }
  ],
  "cues": [
    {
      "goal": "boat-color",
      "steps": [
        "boat-color",
        "boat-shape"
      ],
      "hint": "boat-hint",
      "hint2": "boat-help",
      "praise": "boat-done"
    },
    {
      "goal": "boat-all-three",
      "steps": [
        "boat-all-three",
        "boat-color"
      ],
      "hint": "boat-hint",
      "hint2": "boat-help",
      "praise": "boat-done"
    },
    {
      "goal": "boat-all-three",
      "steps": [
        "boat-all-three",
        "boat-color"
      ],
      "hint": "boat-hint",
      "hint2": "boat-help",
      "praise": "boat-done"
    }
  ],
  "art": {
    "frames": [
      "__IMG:sorting-boat__"
    ],
    "sticker": "__IMG:sort-badge__",
    "backdrop": "__IMG:shape-water__",
    "icons": {
      "shapes-colors": "__IMG:shapes-colors__",
      "shapes-shapes": "__IMG:shapes-shapes__",
      "shapes-twogroups": "__IMG:shapes-twogroups__",
      "two-colors": "__IMG:two-colors__",
      "two-shapes": "__IMG:two-shapes__"
    }
  }
};
K.ready({title: "找合规则的分类图"});
const game = K.gameTemplates.wordBubbles(config);

const drawBubbles = game.draw;
const cards = Object.fromEntries(Object.entries(config.art.icons).map(([key, src]) => {
  const image = new Image();
  image.src = src;
  return [key, image];
}));

game.draw = function drawSortingCandidates(engine, canvas) {
  drawBubbles(engine, canvas);
  const round = engine.data.level?.rounds[engine.data.w?.round];
  if (!round) return;
  const width = round.cards.length === 2 ? 335 : 375;
  const centers = round.cards.length === 2 ? [467, 813] : [239, 640, 1041];
  round.cards.forEach((key, index) => {
    const image = cards[key];
    if (!image?.naturalWidth) return;
    canvas.drawImage(image, centers[index] - width / 2, 5, width, 181);
  });
};
K.game(game);
