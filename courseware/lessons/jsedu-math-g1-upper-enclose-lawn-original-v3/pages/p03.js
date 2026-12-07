K.ready({"title": "把围好的图送到工作台", "img": "__IMG:more-lawn__"});
const config = {
  "art": {
    "icons": {
      "lawn-reference": "__IMG:lawn-reference__",
      "lawn-large": "__IMG:lawn-large__",
      "lawn-equal": "__IMG:lawn-equal__",
      "lawn-open": "__IMG:lawn-open__",
      "lawn-square-big": "__IMG:lawn-square-big__",
      "lawn-thin": "__IMG:lawn-thin__",
      "lawn-triangle": "__IMG:lawn-triangle__",
      "keep-marker": "__IMG:keep-marker__",
      "change-marker": "__IMG:change-marker__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#.......#",
        "#.S.....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "lawn-large",
          "group": "larger"
        },
        {
          "x": 3,
          "y": 4,
          "token": "lawn-open",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 3,
          "sample": "keep-marker",
          "group": "larger"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "change-marker",
          "group": "revise"
        }
      ],
      "step": 0.31,
      "hints": [
        "边有没有接起来？",
        "比里面的相同小格。"
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#.S.....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "lawn-square-big",
          "group": "larger"
        },
        {
          "x": 3,
          "y": 4,
          "token": "lawn-equal",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 4,
          "sample": "keep-marker",
          "group": "larger"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "change-marker",
          "group": "revise"
        }
      ],
      "step": 0.31,
      "hints": [
        "边有没有接起来？",
        "比里面的相同小格。"
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#.S.....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "lawn-large",
          "group": "larger"
        },
        {
          "x": 3,
          "y": 4,
          "token": "lawn-triangle",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 3,
          "sample": "keep-marker",
          "group": "larger"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "change-marker",
          "group": "revise"
        }
      ],
      "step": 0.31,
      "hints": [
        "边有没有接起来？",
        "比里面的相同小格。"
      ]
    }
  ]
};
const activity = K.gameTemplates.sortingDepot(config);
const drawBoard = activity.draw;

function pictures(game) {
  const {w, level} = game.data;
  const cols = level.map[0].length;
  const xy = raw => {
    const tile = raw < 0 ? -1 - raw : raw;
    return [w.ox + (tile % cols + .5) * w.s,
      w.oy + (Math.floor(tile / cols) + .5) * w.s];
  };
  const items = w.state.items.map((p,i) => ({
    id: level.items[i].token, pos: xy(p), kind: 'candidate', slot: i
  }));
  const docks = level.docks.map(({x,y,sample}) => ({
    id: sample, pos: xy(y * cols + x), kind: 'dock'
  })).sort((a,b) => a.pos[1] - b.pos[1])
    .map((dock,slot) => ({...dock,slot}));
  return [{id:'lawn-reference',kind:'reference',slot:0},...items,...docks];
}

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
    card.src = config.art.icons[id];
    card.alt = '';
    const left = Math.round(kind === 'dock' ? frame.left + 48 + slot * 85 : frame.left - 60);
    const top = Math.round(kind === 'dock' ? frame.bottom + 1 :
      frame.top - 21 + (kind === 'reference' ? 0 : 55 + slot * 55));
    const connectFrom = kind === 'dock' ? [left + 19,top] : [left + 54,top + 24];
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
