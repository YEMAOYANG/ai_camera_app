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
const rail = document.querySelector('#tall-choice-rail');
document.body.append(rail);
const links = rail.querySelector('canvas');
const pictures = [...rail.querySelectorAll('img')];
game.draw = function drawChoiceRail(runtime, context) {
  originalDraw(runtime, context);
  const {level, w} = runtime.data;
  const cards = level?.rounds[w?.round]?.cards ?? [];
  const frame = runtime.canvas.getBoundingClientRect();
  rail.hidden = !cards.length || !['play', 'between'].includes(runtime.state);
  if (rail.hidden) return;

  const width = Math.min(72, Math.floor((frame.width - 12) / cards.length));
  const start = frame.left + (frame.width - cards.length * width - (cards.length - 1) * 4) / 2;
  if (links.width !== innerWidth || links.height !== innerHeight) {
    links.width = innerWidth;
    links.height = innerHeight;
  }
  const brush = links.getContext('2d');
  brush.clearRect(0, 0, links.width, links.height);
  brush.lineWidth = 1;
  brush.strokeStyle = '#52604c';
  const gap = cards.length === 2 ? 310 : 238;
  pictures.forEach((picture, i) => {
    picture.hidden = i >= cards.length;
    if (picture.hidden) return;
    const image = config.art.icons[cards[i]];
    if (picture.getAttribute('src') !== image) picture.src = image;
    const left = start + (width + 4) * i;
    Object.assign(picture.style, {left: left + 'px', top: '2px', width: width + 'px'});
    const clock = w.t * level.pace + i * 1.48 + w.round * .9;
    const x = 640 + (i - (cards.length - 1) / 2) * gap + Math.sin(clock) * level.drift;
    brush.beginPath();
    brush.moveTo(left + width / 2, 50);
    brush.lineTo(frame.left + x * frame.width / 1280, frame.top + 188 * frame.height / 720);
    brush.stroke();
  });
};
K.game(game);
