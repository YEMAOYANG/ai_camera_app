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
// A single enlarged drawing below supplies candidate and caught identities.
const unpaintedToken = '__IMG:retained-board-token__';
const stockConfig = {
  ...config,
  art: {...config.art, icons: Object.fromEntries(Object.keys(config.art.icons).map(key => [key, unpaintedToken]))}
};
const penguin = new Image();
penguin.src = '__IMG:penguin__';
function drawGroup(canvas, center, top, count, {size = 57, gap = 46, perRow = 4} = {}) {
  const width = Math.min(perRow,count) * gap + 17;
  const rows = Math.ceil(count / perRow);
  canvas.fillStyle = '#fff2d7';
  canvas.fillRect(center - width / 2, top, width, rows * 45 + 6);
  for (let row = 0; row < rows; row++) {
    const rowCount = Math.min(perRow,count - row * perRow);
    for (let index = 0; index < rowCount; index++) {
      const left = center + (index - (rowCount - 1) / 2) * gap - size / 2;
      canvas.drawImage(penguin, left, top - 4 + row * 45, size, size);
    }
  }
}
const game = K.gameTemplates.wordBubbles(stockConfig);
const drawScene = game.draw;
game.draw = function drawPenguinCandidates(engine, canvas) {
  drawScene(engine, canvas);
  const level = engine.data.level;
  const state = engine.data.w;
  const round = level?.rounds[state?.round];
  if (!state || !level || !penguin.naturalWidth) return;
  const between = engine.state === 'between';
  const railRound = between && state.caught ? state.round - 1 : state.round;
  const parts = partsByLevel[levelByData.get(level)]?.[railRound];
  if (parts) {
    canvas.fillStyle = '#fbf4e3';
    canvas.fillRect(380, 567, 520, 123);
    const [total, seen] = parts;
    const drawCount = (number, y, color) => {
      canvas.fillStyle = color;
      for (let index = 0; index < number; index++) {
        canvas.beginPath();
        canvas.arc(416 + index * 49, y, 16, 0, Math.PI * 2);
        canvas.fill();
      }
    };
    drawCount(total, 600, '#315e59');
    drawCount(seen, 652, '#bf5529');
  }
  if (round && !between) {
    const gap = round.cards.length === 2 ? 310 : 238;
    round.cards.forEach((key, index) => {
      const drift = Math.sin(state.t * level.pace + index * 1.48 + state.round * 0.9) * level.drift;
      const center = 640 + (index - (round.cards.length - 1) / 2) * gap + drift;
      drawGroup(canvas, center, 221, Number(key.slice('group-'.length)));
    });
  }
  if (state.caught) {
    const count = Number(state.caught.token.slice('group-'.length));
    drawGroup(canvas, state.caught.x, 323, count, {size:68,gap:54,perRow:4});
  }
};
K.game(game);
