K.ready({"title": "把读过的记录送到对应篮", "img": "__IMG:route-start__"});
const config = {
  "art": {
    "icons": {
      "correct-dock": "__IMG:keep-dock__",
      "review-dock": "__IMG:fix-dock__",
      "clock-8-30": "__IMG:clock-8-30__",
      "bad-eight-half": "__IMG:bad-eight-half__",
      "clock-9-30": "__IMG:clock-9-30__",
      "bad-nine-half": "__IMG:bad-nine-half__",
      "clock-4-30": "__IMG:clock-4-30__",
      "bad-four-half": "__IMG:bad-four-half__"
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
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "clock-8-30",
          "group": "accurate"
        },
        {
          "x": 3,
          "y": 4,
          "token": "bad-eight-half",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 3,
          "sample": "correct-dock",
          "group": "accurate"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "review-dock",
          "group": "revise"
        }
      ],
      "hints": [
        "把两根针都对一遍。",
        "短针在两个数之间吗？"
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
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "clock-9-30",
          "group": "accurate"
        },
        {
          "x": 3,
          "y": 4,
          "token": "bad-nine-half",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 4,
          "sample": "correct-dock",
          "group": "accurate"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "review-dock",
          "group": "revise"
        }
      ],
      "hints": [
        "把两根针都对一遍。",
        "短针在两个数之间吗？"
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
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "clock-4-30",
          "group": "accurate"
        },
        {
          "x": 3,
          "y": 4,
          "token": "bad-four-half",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 3,
          "sample": "correct-dock",
          "group": "accurate"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "review-dock",
          "group": "revise"
        }
      ],
      "hints": [
        "把两根针都对一遍。",
        "短针在两个数之间吗？"
      ]
    }
  ]
};
const activity = K.gameTemplates.sortingDepot(config);
const drawBoard = activity.draw;

function activePictures(game) {
  const {w, level} = game.data;
  const columns = level.map[0].length;
  const position = pos => pos < 0 ? -1 - pos : pos;
  const xy = p => [w.ox + (p % columns + .5) * w.s,
    w.oy + (Math.floor(p / columns) + .5) * w.s];
  const cards = w.state.items.map((pos, index) => {
    const [x,y] = xy(position(pos));
    return {id: level.items[index].token, x, y, band: 'left', slot: index};
  });
  const docks = level.docks.map(({x,y,sample}) => {
    const [px,py] = xy(y * columns + x);
    return {id:sample,x:px,y:py,band:'bottom',slot:y};
  }).sort((first,second) => first.y - second.y)
    .map((badge,index) => ({...badge,slot:index}));
  return [...cards, ...docks];
}

let lastRender = '';
activity.draw = (game, ctx) => {
  drawBoard(game, ctx);
  const rail = document.getElementById('share-day-visual-extension');
  if (rail.parentElement !== document.body) document.body.append(rail);
  const frame = game.canvas.getBoundingClientRect();
  rail.hidden = window.innerWidth > 640 || window.innerHeight > 360 ||
    frame.left < 114 || frame.width < 180 || frame.top < 29 || frame.bottom + 30 > window.innerHeight ||
    !['play', 'between'].includes(game.state) || !game.data.w;
  if (rail.hidden) return;

  const pictures = activePictures(game);
  const key = JSON.stringify([pictures, frame.left, frame.top, frame.width, frame.height]);
  if (key === lastRender) return;
  lastRender = key;
  rail.replaceChildren();

  const guide = document.createElement('canvas');
  guide.width = window.innerWidth;
  guide.height = window.innerHeight;
  rail.append(guide);
  const pen = guide.getContext('2d');
  pen.strokeStyle = '#315c52';
  pen.lineWidth = 1;
  for (const {id, x, y, band, slot, marker} of pictures) {
    const badge = document.createElement('div');
    badge.id = 'share-day-picture-' + id;
    badge.className = 'share-day-picture ' + band;
    const image = document.createElement('img');
    image.src = config.art.icons[id];
    image.alt = '';
    badge.append(image);
    if (marker) {
      const icon = document.createElement('span');
      icon.className = 'share-day-sky ' + marker;
      badge.append(icon);
    }

    const left = Math.round(band === 'left' ? frame.left - 60 : frame.left + 50 + slot * 82);
    const top = Math.round(band === 'left' ? frame.top + 1 + slot * 58 : frame.bottom + 1);
    const startX = band === 'left' ? left + 54 : left + 18;
    const startY = band === 'left' ? top + 27 : top;
    Object.assign(badge.style, { left: left + 'px', top: top + 'px' });
    rail.append(badge);
    pen.beginPath();
    pen.moveTo(startX, startY);
    pen.lineTo(frame.left + x * frame.width / 1280, frame.top + y * frame.height / 720);
    pen.stroke();
  }
};
K.game(activity);
