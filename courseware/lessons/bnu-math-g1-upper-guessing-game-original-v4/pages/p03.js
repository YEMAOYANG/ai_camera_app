K.ready({"title": "把能拼成六的扣子配在一起", "img": "__IMG:button-shop__"});
const config = {
  "art": {
    "backdrop": "__IMG:tile-background__",
    "icons": {
      "0": "__IMG:dots-0__",
      "1": "__IMG:dots-1__",
      "2": "__IMG:dots-2__",
      "3": "__IMG:dots-3__",
      "4": "__IMG:dots-4__",
      "5": "__IMG:dots-5__",
      "6": "__IMG:dots-6__"
    }
  },
  "levels": [
    {
      "bottom": [
        2,
        null,
        null,
        null,
        5,
        null
      ],
      "pieces": [
        4,
        1
      ],
      "total": 6,
      "interval": 1.8,
      "symbol": "6",
      "hints": [
        "先数这块和底下紧挨的一块。",
        "把两块一共六粒的放在一起。"
      ]
    },
    {
      "bottom": [
        3,
        null,
        null,
        null,
        0,
        null
      ],
      "pieces": [
        3,
        6
      ],
      "total": 6,
      "interval": 1.55,
      "symbol": "6",
      "hints": [
        "先数这块和底下紧挨的一块。",
        "把两块一共六粒的放在一起。"
      ]
    },
    {
      "bottom": [
        1,
        null,
        null,
        4,
        null,
        null
      ],
      "pieces": [
        2,
        5
      ],
      "total": 6,
      "interval": 1.35,
      "symbol": "6",
      "hints": [
        "先数这块和底下紧挨的一块。",
        "把两块一共六粒的放在一起。"
      ]
    }
  ]
};

const activity = K.gameTemplates.fallingTiles(config);
const setupBoard = activity.setup;
activity.setup = game => {
  setupBoard(game);
  document.querySelector('button.arc-key[data-arc-input="action"]').id = 'guessing-drop-control';
};
const drawBoard = activity.draw;

function tilePreview(id, image, x, y) {
  const card = document.createElement('img');
  card.id = id;
  card.alt = '';
  card.src = image;
  card.className = 'guessing-game-dots';
  Object.assign(card.style, {left: x + 'px', top: y + 'px'});
  return card;
}

let renderedTiles = '';
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const rail = document.getElementById('guessing-tile-rail');
  // Keep CSS pixels outside the scaled 1280 × 720 play surface.
  if (rail.parentElement !== document.body) document.body.append(rail);
  const frame = game.canvas.getBoundingClientRect();
  const show = window.innerWidth <= 640 && window.innerHeight <= 360 && frame.width >= 160 &&
    (game.state === 'play' || game.state === 'between');
  rail.hidden = !show;
  if (!show) return;
  const {w, level} = game.data;
  const current = level.pieces[w.i];
  const bottom = w.board[6].flatMap((value, column) => value === null ? [] : [{value, column}]);
  const key = JSON.stringify([current, bottom, frame.left, frame.top, frame.width, frame.height]);
  if (key === renderedTiles) return;
  renderedTiles = key;
  rail.replaceChildren();
  if (current !== undefined) {
    rail.append(tilePreview('guessing-current-dots', config.art.icons[current],
      Math.max(63, frame.left - 53), Math.round(frame.top + 14)));
  }
  const guide = document.createElement('canvas');
  guide.width = window.innerWidth;
  guide.height = window.innerHeight;
  rail.append(guide);
  const pen = guide.getContext('2d');
  pen.strokeStyle = '#527163';
  pen.lineWidth = 1;
  const step = Math.min(54, frame.width / Math.max(1, bottom.length));
  const left = frame.left + (frame.width - step * bottom.length) / 2;
  const top = Math.min(window.innerHeight - 51, frame.bottom - 11);
  bottom.forEach(({value, column}, index) => {
    const x = Math.round(left + step * index + (step - 46) / 2);
    const card = tilePreview('guessing-bottom-dots-' + column, config.art.icons[value], x, Math.round(top));
    rail.append(card);
    pen.beginPath();
    pen.moveTo(x + 23, top);
    pen.lineTo(frame.left + (430 + (column + 0.5) * 70) * frame.width / 1280,
      frame.top + 561 * frame.height / 720);
    pen.stroke();
  });
};
K.game(activity);
