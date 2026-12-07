K.ready({"title": "按一列的顺序找到卡", "img": "__IMG:card-workshop__"});
const config = {
  "art": {
    "backdrop": "__IMG:maze-room__",
    "frames": [
      "__IMG:card-cart__"
    ],
    "icons": {
      "A": "__IMG:add-6-0__",
      "B": "__IMG:add-5-1__",
      "C": "__IMG:add-4-2__",
      "D": "__IMG:add-4-1__",
      "F": "__IMG:add-3-2__",
      "G": "__IMG:add-2-3__",
      "H": "__IMG:add-7-0__",
      "I": "__IMG:add-6-1__",
      "J": "__IMG:add-5-2__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#S.A...E#",
        "#.......#",
        "#.B...C.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.35,
      "hints": [
        "先找左边的数大的一张。",
        "下一张左边少一，右边多一。"
      ]
    },
    {
      "map": [
        "#########",
        "#S.D...E#",
        "#.......#",
        "#.F...G.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "D",
        "F",
        "G"
      ],
      "step": 0.31,
      "hints": [
        "先找左边的数大的一张。",
        "下一张左边少一，右边多一。"
      ]
    },
    {
      "map": [
        "#########",
        "#S.H...E#",
        "#.......#",
        "#.I...J.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "H",
        "I",
        "J"
      ],
      "step": 0.27,
      "hints": [
        "先找左边的数大的一张。",
        "下一张左边少一，右边多一。"
      ]
    }
  ]
};
const activity = K.gameTemplates.bubbleMaze(config);
const drawGame = activity.draw;

function visibleBoardPictures(game) {
  const {w} = game.data;
  return w.map.flatMap((row,y) => row.flatMap((cell,x) => config.art.icons[cell] ? [{
    x: w.ox + (x + .5) * 67,
    y: w.oy + (y + .5) * 67,
    asset: config.art.icons[cell],
    band: y < w.map.length / 2 ? 'top' : 'bottom',
  }] : []));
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
    const left = Math.round(frame.left + 12 +
      (x - game.data.w.ox) / (game.data.w.map[0].length * 67) * (frame.width - 79));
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
