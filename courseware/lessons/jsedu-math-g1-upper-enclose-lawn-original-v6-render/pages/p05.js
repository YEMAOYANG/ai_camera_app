K.ready({"title": "用拉直的路绳找更短", "img": "__IMG:route-overview__"});
const config = {
  "art": {
    "icons": {
      "5": "__IMG:route-straight__",
      "7": "__IMG:route-turn__",
      "9": "__IMG:route-around__"
    }
  },
  "levels": [
    {
      "start": 9,
      "seconds": 0.77,
      "rounds": [
        {
          "relation": "lt",
          "foods": [
            [
              5,
              4,
              9
            ],
            [
              6,
              4,
              7
            ]
          ]
        },
        {
          "relation": "lt",
          "foods": [
            [
              4,
              3,
              5
            ],
            [
              7,
              3,
              7
            ]
          ]
        }
      ]
    },
    {
      "start": 9,
      "seconds": 0.66,
      "rounds": [
        {
          "relation": "lt",
          "foods": [
            [
              4,
              3,
              7
            ],
            [
              7,
              3,
              9
            ]
          ]
        },
        {
          "relation": "lt",
          "foods": [
            [
              5,
              3,
              5
            ],
            [
              8,
              3,
              9
            ]
          ]
        }
      ]
    },
    {
      "start": 9,
      "seconds": 0.61,
      "rounds": [
        {
          "relation": "lt",
          "foods": [
            [
              2,
              2,
              7
            ],
            [
              7,
              1,
              9
            ]
          ]
        },
        {
          "relation": "lt",
          "foods": [
            [
              4,
              3,
              5
            ],
            [
              7,
              3,
              7
            ]
          ]
        }
      ]
    }
  ]
};
const activity = K.gameTemplates.compareSnake(config);
const drawBoard = activity.draw;

function pictures(game) {
  const {w} = game.data;
  const round = w.model.rounds[w.round];
  const choices = round ? Array.from(round.foods.entries())
    .filter(([position]) => !w.body.includes(position))
    .map(([position,id]) => ({id, kind:'candidate',
      pos:[194 + (position % 10 + .5) * 80, 96 + (Math.floor(position / 10) + .5) * 80]}))
    .sort((a,b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1])
    .map((item,slot) => ({...item,slot})) : [];
  return [{id:w.ref,kind:'reference',slot:0,pos:[1127,277]},...choices];
}

const compactIcons = {
  5: '__IMG:route-straight-rail__',
  7: '__IMG:route-turn-rail__',
  9: '__IMG:route-around-rail__',
};

let priorLayout = '';
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const layer = document.getElementById('lawn-visual-rail');
  if (layer.parentElement !== document.body) document.body.append(layer);
  const frame = game.canvas.getBoundingClientRect();
  layer.hidden = window.innerWidth > 640 || window.innerHeight > 360 ||
    frame.width < 180 || frame.left < 114 || frame.top < 24 || frame.bottom + 34 > window.innerHeight ||
    !game.data.w || !['play', 'between'].includes(game.state);
  if (layer.hidden) return;
  const scene = pictures(game);
  const key = JSON.stringify([scene, frame.left, frame.top, frame.width, frame.height]);
  if (key === priorLayout) return;
  priorLayout = key;
  layer.replaceChildren();
  const guide = document.createElement('canvas');
  guide.width = window.innerWidth;
  guide.height = window.innerHeight;
  layer.append(guide);
  const pen = guide.getContext('2d');
  pen.strokeStyle = '#315b54';
  pen.lineWidth = 1;
  for (const {id, pos, kind, slot} of scene) {
    const card = document.createElement('img');
    card.id = 'lawn-' + kind + '-' + id;
    card.className = 'lawn-card ' + kind;
    card.src = compactIcons[id];
    card.alt = '';
    const left = Math.round(kind === 'reference' ? frame.left - 60 :
      frame.left + 30 + (slot * 84));
    const top = Math.round(kind === 'reference' ? frame.top + 20 : frame.bottom - 9);
    const connectFrom = kind === 'reference' ? [left + 54,top + 24] : [left + 32,top];
    Object.assign(card.style, {left:left + 'px',top:top + 'px'});
    layer.append(card);
    if (!pos) continue;
    pen.beginPath();
    pen.moveTo(...connectFrom);
    pen.lineTo(frame.left + pos[0] * frame.width / 1280,frame.top + pos[1] * frame.height / 720);
    pen.stroke();
  }
};
K.game(activity);
