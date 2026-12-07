K.ready({"title": "到钟卡所在地收集记录", "img": "__IMG:route-start__"});
const config = {
  "art": {
    "icons": {
      "A": "__IMG:early-seven__",
      "B": "__IMG:day-twelve__",
      "C": "__IMG:night-seven__",
      "D": "__IMG:early-eight__",
      "F": "__IMG:day-eleven__",
      "G": "__IMG:night-eight__",
      "H": "__IMG:early-six__",
      "I": "__IMG:day-four__",
      "J": "__IMG:night-nine__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#S.B...E#",
        "#.......#",
        "#.A...C.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.33,
      "listenOnly": true,
      "hints": [
        "留意图上是早晨、白天还是夜里。",
        "找到还没收的时段，再走进那格。"
      ]
    },
    {
      "map": [
        "#########",
        "#S.F...E#",
        "#.......#",
        "#.G...D.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "D",
        "F",
        "G"
      ],
      "step": 0.33,
      "listenOnly": true,
      "hints": [
        "留意图上是早晨、白天还是夜里。",
        "找到还没收的时段，再走进那格。"
      ]
    },
    {
      "map": [
        "#########",
        "#S.J...E#",
        "#.......#",
        "#.H...I.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "H",
        "I",
        "J"
      ],
      "step": 0.33,
      "listenOnly": true,
      "hints": [
        "留意图上是早晨、白天还是夜里。",
        "找到还没收的时段，再走进那格。"
      ]
    }
  ]
};
// Use the position-independent semantic day marker already drawn on this card.
const dayByToken = {A:'rise', B:'day', C:'moon', D:'rise', F:'day', G:'moon',
  H:'rise', I:'day', J:'moon'};
const activity = K.gameTemplates.bubbleMaze(config);
const drawBoard = activity.draw;

function activePictures(game) {
  const {w} = game.data;
  return w.map.flatMap((row,y) => row.flatMap((cell,x) => config.art.icons[cell] ? [{
    id: cell, x: w.ox + (x + .5) * 67, y: w.oy + (y + .5) * 67,
    band: y < w.map.length / 2 ? 'top' : 'bottom',
    slot: x / row.length,
    marker: dayByToken[cell],
  }] : []));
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

    const left = Math.round(frame.left + (band === 'top' ? slot * 93 : 3 + slot * (frame.width - 45)));
    const top = Math.round(band === 'top' ? frame.top - 28 : frame.bottom - 8);
    const startX = left + 25;
    const startY = band === 'top' ? top + 43 : top;
    Object.assign(badge.style, { left: left + 'px', top: top + 'px' });
    rail.append(badge);
    pen.beginPath();
    pen.moveTo(startX, startY);
    pen.lineTo(frame.left + x * frame.width / 1280, frame.top + y * frame.height / 720);
    pen.stroke();
  }
};
K.game(activity);
