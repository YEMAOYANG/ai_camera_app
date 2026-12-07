K.ready({"title": "听准开头再发泡泡", "sub": "听完整词，对准开头的声母卡。"});

const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:bubble-backdrop__",
    "frames": [
      "__IMG:bubble-boat__",
      "__IMG:bubble-boat-pop__"
    ],
    "icons": {
      "n": "__IMG:initial-n__",
      "l": "__IMG:initial-l__",
      "sh": "__IMG:initial-sh__",
      "s": "__IMG:initial-s__",
      "z": "__IMG:initial-z__",
      "zh": "__IMG:initial-zh__"
    },
    "sticker": "__IMG:garden-reward__"
  },
  "doneText": "泡泡都对准了对应的声母卡。",
  "cues": [
    {
      "goal": "cow",
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise",
      "steps": [
        "cow",
        "pear"
      ]
    },
    {
      "goal": "stone",
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise",
      "steps": [
        "stone",
        "umbrella",
        "hand"
      ]
    },
    {
      "goal": "date",
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise",
      "steps": [
        "date",
        "bell",
        "fall",
        "four"
      ]
    }
  ],
  "levels": [
    {
      "rounds": [
        {
          "target": "n",
          "cards": [
            "n",
            "l"
          ]
        },
        {
          "target": "l",
          "cards": [
            "n",
            "l"
          ]
        }
      ],
      "drift": 10,
      "pace": 0.55,
      "tolerance": 61,
      "hints": [
        "重听词语，找开头的声母。",
        "对准亮起来的声母，再发泡泡。"
      ]
    },
    {
      "rounds": [
        {
          "target": "sh",
          "cards": [
            "s",
            "sh",
            "n"
          ]
        },
        {
          "target": "s",
          "cards": [
            "l",
            "sh",
            "s"
          ]
        },
        {
          "target": "sh",
          "cards": [
            "sh",
            "l",
            "s"
          ]
        }
      ],
      "drift": 22,
      "pace": 0.76,
      "tolerance": 56,
      "hints": [
        "重听词语，找开头的声母。",
        "对准亮起来的声母，再发泡泡。"
      ]
    },
    {
      "rounds": [
        {
          "target": "z",
          "cards": [
            "zh",
            "z",
            "sh"
          ]
        },
        {
          "target": "zh",
          "cards": [
            "s",
            "z",
            "zh"
          ]
        },
        {
          "target": "l",
          "cards": [
            "l",
            "n",
            "zh"
          ]
        },
        {
          "target": "s",
          "cards": [
            "l",
            "sh",
            "s"
          ]
        }
      ],
      "drift": 32,
      "pace": 1.04,
      "tolerance": 51,
      "hints": [
        "重听词语，找开头的声母。",
        "对准亮起来的声母，再发泡泡。"
      ]
    }
  ]
};

// Mirror the original board tiles at a readable size on the compact player.
const rail = document.createElement('div');
rail.className = 'garden-letter-rail';
rail.setAttribute('aria-hidden', 'true');
const connectors = document.createElement('canvas');
rail.append(connectors);
document.body.append(rail);

function drawCompactTiles(game, rows, delivered = []) {
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width >= 194
    && (game.state === 'play' || game.state === 'between');
  rail.hidden = !show;
  if (!show) return;
  if (connectors.width !== width || connectors.height !== height) {
    connectors.width = width;
    connectors.height = height;
  }
  const ink = connectors.getContext('2d');
  ink.clearRect(0, 0, width, height);
  const active = new Set();
  const size = 44, gap = 5;
  rows.forEach((cards, row) => {
    const span = cards.length * size + (cards.length - 1) * gap;
    const start = Math.round(frame.left + (frame.width - span) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'garden-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        picture.src = config.art.icons[card.token];
        rail.append(picture);
      }
      const left = start + index * (size + gap);
      picture.style.left = left + 'px';
      picture.style.top = top + 'px';
      ink.strokeStyle = '#314d43';
      ink.lineWidth = 1;
      ink.beginPath();
      ink.moveTo(left + size / 2, row === 0 ? top + size : top);
      ink.lineTo(frame.left + card.x * frame.width / 1280, frame.top + card.y * frame.height / 720);
      ink.stroke();
    });
  });
  const resultSize = 40;
  const resultGap = 4;
  const resultLeft = frame.right + 6;
  if (delivered.length && resultLeft + delivered.length * (resultSize + resultGap) <= width) {
    const anchor = delivered[0];
    const targetX = frame.left + anchor.x * frame.width / 1280;
    const targetY = frame.top + anchor.y * frame.height / 720;
    const top = Math.max(frame.top, Math.min(targetY - resultSize / 2, frame.bottom - resultSize));
    for (const [index, card] of delivered.entries()) {
      const id = 'garden-demo-result-' + card.role;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      picture.src = config.art.icons[card.token];
      picture.style.left = resultLeft + index * (resultSize + resultGap) + 'px';
      picture.style.top = top + 'px';
      picture.style.width = resultSize + 'px';
      picture.style.height = resultSize + 'px';
    }
    ink.strokeStyle = '#314d43';
    ink.lineWidth = 1;
    ink.beginPath();
    ink.moveTo(resultLeft, top + resultSize / 2);
    ink.lineTo(targetX, targetY);
    ink.stroke();
  }
  for (const image of rail.querySelectorAll('img')) if (!active.has(image.id)) image.remove();
}

const activity = K.gameTemplates.wordBubbles(config);
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;

  const round = level.rounds[w.round];
  if (!round) {
    drawCompactTiles(game, []);
    return;
  }
  const gap = round.cards.length === 2 ? 310 : 238;
  const result = game.auto && w.caught && config.art.icons[w.caught.token]
    ? [{role: 'caught', token: w.caught.token, x: w.caught.x, y: 357}]
    : [];
  drawCompactTiles(game, [round.cards.map((token, index) => ({
    id: token, token, y: 250,
    x: 640 + (index - (round.cards.length - 1) / 2) * gap
      + Math.sin(w.t * level.pace + index * 1.48 + w.round * .9) * level.drift,
  }))], result);
};
K.game(activity);
