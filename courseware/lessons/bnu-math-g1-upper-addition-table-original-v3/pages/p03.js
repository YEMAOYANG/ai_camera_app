K.ready({"title": "看和，把算式送到对应托盘", "img": "__IMG:card-workshop__"});
const config = {
  "art": {
    "backdrop": "__IMG:depot-room__",
    "frames": [
      "__IMG:card-cart__"
    ],
    "icons": {
      "add-0-4": "__IMG:add-0-4__",
      "add-1-6": "__IMG:add-1-6__",
      "add-3-5": "__IMG:add-3-5__",
      "add-4-2": "__IMG:add-4-2__",
      "add-5-0": "__IMG:add-5-0__",
      "add-6-3": "__IMG:add-6-3__",
      "number-4": "__IMG:number-4__",
      "number-5": "__IMG:number-5__",
      "number-6": "__IMG:number-6__",
      "number-7": "__IMG:number-7__",
      "number-8": "__IMG:number-8__",
      "number-9": "__IMG:number-9__"
    }
  },
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.33,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "add-4-2",
          "group": "sum-6"
        },
        {
          "x": 3,
          "y": 3,
          "token": "add-1-6",
          "group": "sum-7"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "number-6",
          "group": "sum-6"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "number-7",
          "group": "sum-7"
        }
      ],
      "hints": [
        "先算整张卡的结果。",
        "找和的托盘，再站到算式卡的背面。"
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.29,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "add-3-5",
          "group": "sum-8"
        },
        {
          "x": 3,
          "y": 3,
          "token": "add-5-0",
          "group": "sum-5"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "number-8",
          "group": "sum-8"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "number-5",
          "group": "sum-5"
        }
      ],
      "hints": [
        "先算整张卡的结果。",
        "找和的托盘，再站到算式卡的背面。"
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.26,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "add-0-4",
          "group": "sum-4"
        },
        {
          "x": 3,
          "y": 3,
          "token": "add-6-3",
          "group": "sum-9"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "number-4",
          "group": "sum-4"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "number-9",
          "group": "sum-9"
        }
      ],
      "hints": [
        "先算整张卡的结果。",
        "找和的托盘，再站到算式卡的背面。"
      ]
    }
  ]
};
const activity = K.gameTemplates.sortingDepot(config);
const drawGame = activity.draw;

function visibleBoardPictures(game) {
  const {w, level} = game.data;
  const columns = level.map[0].length;
  const pictureAt = (pos, asset, band, slot) => ({
    band,
    slot,
    x: w.ox + (pos % columns + .5) * w.s,
    y: w.oy + (Math.floor(pos / columns) + .5) * w.s,
    asset,
  });
  const items = w.state.items.map((pos, index) =>
    pictureAt(pos < 0 ? -1 - pos : pos, config.art.icons[level.items[index].token], 'bottom', index));
  const docks = level.docks.flatMap(({x, y, sample}, index) => {
    const pos = y * columns + x;
    return w.state.items.includes(-1 - pos) ? [] : [pictureAt(pos, config.art.icons[sample], 'top', level.docks.length - 1 - index)];
  });
  return [...items, ...docks];
}

let renderedLayout = '';
activity.draw = (game, canvas) => {
  drawGame(game, canvas);
  const rail = document.getElementById('addition-picture-rail');
  if (rail.parentElement !== document.body) document.body.append(rail);
  const frame = game.canvas.getBoundingClientRect();
  rail.hidden = window.innerWidth > 640 || window.innerHeight > 360 ||
    frame.width < 180 || frame.top < 32 || frame.bottom + 32 > window.innerHeight ||
    !['play', 'between'].includes(game.state) || !game.data.w;
  if (rail.hidden) return;

  const pictures = visibleBoardPictures(game).sort((a,b) => a.y - b.y || a.x - b.x);
  const layout = JSON.stringify([pictures, frame.left, frame.top, frame.width, frame.height]);
  if (layout === renderedLayout) return;
  renderedLayout = layout;
  rail.replaceChildren();

  const guide = document.createElement('canvas');
  guide.width = window.innerWidth;
  guide.height = window.innerHeight;
  rail.append(guide);
  const pen = guide.getContext('2d');
  pen.strokeStyle = '#345c52';
  pen.lineWidth = 1;
  pictures.forEach(({asset, x, y, band, slot}, index) => {
    const card = document.createElement('img');
    card.id = 'addition-board-picture-' + index;
    card.src = asset;
    card.alt = '';
    const left = Math.round(frame.left + frame.width / 2 + (slot - .5) * 92 - 27.5);
    const cardTop = Math.round(band === 'top' ? frame.top - 32 : frame.bottom + 1);
    Object.assign(card.style, {left: left + 'px', top: cardTop + 'px'});
    rail.append(card);
    pen.beginPath();
    pen.moveTo(left + 27.5, cardTop + (band === 'top' ? 31 : 0));
    pen.lineTo(frame.left + x * frame.width / 1280, frame.top + y * frame.height / 720);
    pen.stroke();
  });
};
K.game(activity);
