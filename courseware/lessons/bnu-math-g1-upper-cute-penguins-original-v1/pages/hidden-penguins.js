K.ready({"title": "吹泡泡找藏着的"});
const config = {
  "voiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "group-3",
          "cards": [
            "group-4",
            "group-3"
          ]
        },
        {
          "target": "group-5",
          "cards": [
            "group-5",
            "group-4"
          ]
        }
      ],
      "drift": 10,
      "pace": 0.62,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "target": "group-4",
          "cards": [
            "group-5",
            "group-4"
          ]
        },
        {
          "target": "group-5",
          "cards": [
            "group-5",
            "group-4"
          ]
        }
      ],
      "drift": 17,
      "pace": 0.73,
      "tolerance": 58
    },
    {
      "rounds": [
        {
          "target": "group-4",
          "cards": [
            "group-5",
            "group-2",
            "group-4"
          ]
        },
        {
          "target": "group-7",
          "cards": [
            "group-7",
            "group-5",
            "group-6"
          ]
        }
      ],
      "drift": 24,
      "pace": 0.84,
      "tolerance": 55
    },
    {
      "rounds": [
        {
          "target": "group-5",
          "cards": [
            "group-6",
            "group-3",
            "group-5"
          ]
        },
        {
          "target": "group-7",
          "cards": [
            "group-7",
            "group-5",
            "group-6"
          ]
        }
      ],
      "drift": 31,
      "pace": 0.95,
      "tolerance": 52
    }
  ],
  "cues": [
    {
      "goal": "goal-1",
      "steps": [
        "goal-1",
        "goal-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-3",
      "steps": [
        "goal-3",
        "goal-4"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-5",
      "steps": [
        "goal-5",
        "goal-6"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-7",
      "steps": [
        "goal-7",
        "goal-8"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:bay__",
    "sticker": "__IMG:penguin__",
    "frames": [
      "__IMG:boat__",
      "__IMG:boat-blow__"
    ],
    "icons": {
      "group-1": "__IMG:penguin-group-1__",
      "group-2": "__IMG:penguin-group-2__",
      "group-3": "__IMG:penguin-group-3__",
      "group-4": "__IMG:penguin-group-4__",
      "group-5": "__IMG:penguin-group-5__",
      "group-6": "__IMG:penguin-group-6__",
      "group-7": "__IMG:penguin-group-7__",
      "group-8": "__IMG:penguin-group-8__"
    }
  },
  "doneText": "全都安顿好啦。",
  "stepVoiceLead": true
};
const partsByLevel = [[[5,2],[6,1]],[[6,2],[7,2]],[[7,3],[9,2]],[[9,4],[10,3]]];
const levelByData = new Map(config.levels.map((level, index) => [level, index]));
const candidates = Object.fromEntries(Object.entries(config.art.icons).map(([key, src]) => {
  const image = new Image();
  image.src = src;
  return [key, image];
}));
const game = K.gameTemplates.wordBubbles(config);
const drawScene = game.draw;
game.draw = function drawPenguinCandidates(engine, canvas) {
  drawScene(engine, canvas);
  const level = engine.data.level;
  const state = engine.data.w;
  const round = level?.rounds[state?.round];
  if (!round) return;
  const parts = partsByLevel[levelByData.get(level)]?.[state.round];
  if (parts) {
    canvas.fillStyle = '#fbf4e3';
    canvas.fillRect(407, 571, 466, 108);
    const [total, seen] = parts;
    const drawCount = (number, y, color) => {
      canvas.fillStyle = color;
      for (let index = 0; index < number; index++) {
        canvas.beginPath();
        canvas.arc(443 + index * 40, y, 12, 0, Math.PI * 2);
        canvas.fill();
      }
    };
    drawCount(total, 596, '#315e59');
    drawCount(seen, 649, '#bf5529');
  }
  const gap = round.cards.length === 2 ? 310 : 238;
  round.cards.forEach((key, index) => {
    const image = candidates[key];
    if (!image?.naturalWidth) return;
    const drift = Math.sin(state.t * level.pace + index * 1.48 + state.round * 0.9) * level.drift;
    const center = 640 + (index - (round.cards.length - 1) / 2) * gap + drift;
    canvas.drawImage(image, center - 87, 94, 174, 116);
  });
};
K.game(game);
