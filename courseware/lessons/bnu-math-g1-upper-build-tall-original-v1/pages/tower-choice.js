const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "base-0",
          "cards": [
            "base-0",
            "base-1"
          ]
        },
        {
          "target": "base-0",
          "cards": [
            "base-2",
            "base-0"
          ]
        }
      ],
      "drift": 0,
      "pace": 0.6,
      "tolerance": 60
    },
    {
      "rounds": [
        {
          "target": "align-0",
          "cards": [
            "align-1",
            "align-0"
          ]
        },
        {
          "target": "align-0",
          "cards": [
            "align-0",
            "align-2"
          ]
        }
      ],
      "drift": 12,
      "pace": 0.8,
      "tolerance": 56
    },
    {
      "rounds": [
        {
          "target": "base-0",
          "cards": [
            "base-2",
            "base-1",
            "base-0"
          ]
        },
        {
          "target": "align-0",
          "cards": [
            "align-1",
            "align-0",
            "align-2"
          ]
        },
        {
          "target": "orient-1",
          "cards": [
            "orient-1",
            "orient-0"
          ]
        }
      ],
      "drift": 22,
      "pace": 1,
      "tolerance": 53
    }
  ],
  "cues": [
    {
      "goal": "base-cue",
      "steps": [
        "base-cue",
        "base-cue"
      ],
      "hint": "choice-hint",
      "hint2": "choice-help",
      "praise": "choice-praise"
    },
    {
      "goal": "align-cue",
      "steps": [
        "align-cue",
        "align-cue"
      ],
      "hint": "choice-hint",
      "hint2": "choice-help",
      "praise": "choice-praise"
    },
    {
      "goal": "base-cue",
      "steps": [
        "base-cue",
        "align-cue",
        "turn-cue"
      ],
      "hint": "choice-hint",
      "hint2": "choice-help",
      "praise": "choice-praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:bubble-workshop__",
    "frames": ["__IMG:bubble-craft__"],
    "icons": {
      "align-0": "__IMG:align-0__",
      "align-1": "__IMG:align-1__",
      "align-2": "__IMG:align-2__",
      "base-0": "__IMG:base-0__",
      "base-1": "__IMG:base-1__",
      "base-2": "__IMG:base-2__",
      "orient-0": "__IMG:orient-0__",
      "orient-1": "__IMG:orient-1__"
    }
  }
};

K.ready({title: '吹泡泡选摆法'});
const game = K.gameTemplates.wordBubbles(config);
const originalDraw = game.draw;
const pictures = Object.fromEntries(Object.entries(config.art.icons).map(([key, url]) => {
  const image = new Image();
  image.src = url;
  return [key, image];
}));
game.draw = function drawChoiceRail(runtime, context) {
  originalDraw(runtime, context);
  const round = runtime.data.level?.rounds[runtime.data.w?.round];
  if (!round) return;
  const gap = round.cards.length === 2 ? 310 : 238;
  round.cards.forEach((key, i) => {
    const picture = pictures[key];
    if (!picture?.naturalWidth) return;
    const center = 640 + (i - (round.cards.length - 1) / 2) * gap;
    context.drawImage(picture, center - 88, 10, 176, 116);
  });
};
K.game(game);
