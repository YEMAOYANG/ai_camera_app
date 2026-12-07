K.ready({"title": "听线索找读书办法", "sub": "听线索，用左右箭头对准相符的图，再吹泡泡。"});

const config = {
  "levels": [
    {
      "rounds": [
        {
          "target": "read-together",
          "cards": [
            "read-together",
            "tell-friend"
          ]
        },
        {
          "target": "tell-friend",
          "cards": [
            "read-together",
            "tell-friend"
          ]
        }
      ],
      "drift": 16,
      "pace": 0.65,
      "tolerance": 62
    },
    {
      "rounds": [
        {
          "target": "reading-corner",
          "cards": [
            "reading-corner",
            "return-book",
            "read-together"
          ]
        },
        {
          "target": "return-book",
          "cards": [
            "reading-corner",
            "return-book",
            "tell-friend"
          ]
        }
      ],
      "drift": 32,
      "pace": 0.96,
      "tolerance": 56
    },
    {
      "rounds": [
        {
          "target": "echo-read",
          "cards": [
            "tell-friend",
            "take-turns",
            "echo-read"
          ]
        },
        {
          "target": "take-turns",
          "cards": [
            "take-turns",
            "echo-read",
            "ask-adult"
          ]
        },
        {
          "target": "ask-adult",
          "cards": [
            "echo-read",
            "ask-adult",
            "take-turns"
          ]
        }
      ],
      "drift": 48,
      "pace": 1.37,
      "tolerance": 49
    }
  ],
  "art": {
    "backdrop": "__IMG:reading-desk__",
    "frames": [
      "__IMG:book-rover__",
      "__IMG:book-rover-active__"
    ],
    "icons": {
      "read-together": "__IMG:read-together__",
      "tell-friend": "__IMG:tell-friend__",
      "reading-corner": "__IMG:reading-corner__",
      "return-book": "__IMG:return-book__",
      "echo-read": "__IMG:echo-read__",
      "take-turns": "__IMG:take-turns__",
      "ask-adult": "__IMG:ask-adult__"
    }
  },
  "cues": [
    {
      "goal": "read-together",
      "steps": [
        "read-together",
        "tell-friend"
      ],
      "hint": "find-clue",
      "hint2": "find-clue-again",
      "praise": "pick-yes"
    },
    {
      "goal": "reading-corner",
      "steps": [
        "reading-corner",
        "return-book"
      ],
      "hint": "find-clue",
      "hint2": "find-clue-again",
      "praise": "pick-yes"
    },
    {
      "goal": "echo-read",
      "steps": [
        "echo-read",
        "take-turns",
        "ask-adult"
      ],
      "hint": "find-clue",
      "hint2": "find-clue-again",
      "praise": "pick-yes"
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "听到的读书办法都找到图了。"
};
// Mirror the original board tiles at a readable size on the compact player.
let rail;
let connectors;

function drawCompactTiles(game, rows) {
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width >= 194
    && (game.state === 'play' || game.state === 'between');
  if (!show) {
    if (rail) rail.hidden = true;
    return;
  }
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'reading-picture-rail';
    rail.setAttribute('aria-hidden', 'true');
    connectors = document.createElement('canvas');
    rail.append(connectors);
    document.body.append(rail);
  }
  rail.hidden = false;
  if (connectors.width !== width || connectors.height !== height) {
    connectors.width = width;
    connectors.height = height;
  }
  const ink = connectors.getContext('2d');
  ink.clearRect(0, 0, width, height);
  const active = new Set();
  const size = 56, gap = 7;
  rows.forEach((cards, row) => {
    const span = cards.length * size + (cards.length - 1) * gap;
    const start = Math.round(frame.left + (frame.width - span) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'reading-rail-' + card.id;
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
  for (const image of rail.querySelectorAll('img')) if (!active.has(image.id)) image.remove();
}

function readingBoardTiles(w, level) {
  const round = level.rounds[w.round];
  if (!round) return [];
  const gap = round.cards.length === 2 ? 310 : 238;
  return round.cards.map((token, index) => ({
    id: token, token, y: 250,
    x: 640 + (index - (round.cards.length - 1) / 2) * gap
      + Math.sin(w.t * level.pace + index * 1.48 + w.round * .9) * level.drift,
  }));
}

const activity = K.gameTemplates.wordBubbles(config);

const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  drawCompactTiles(game, [readingBoardTiles(w, level)]);
};
K.game(activity);
