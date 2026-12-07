K.ready({"title": "沿路读出减法卡", "sub": "听老师的口令，再用方向键移动。"});
const config = {
  "art": {
    "icons": {
      "A": "__IMG:eq-8-8__",
      "B": "__IMG:eq-8-7__",
      "C": "__IMG:eq-8-6__",
      "D": "__IMG:eq-7-7__",
      "F": "__IMG:eq-7-6__",
      "G": "__IMG:eq-7-5__",
      "H": "__IMG:eq-9-9__",
      "I": "__IMG:eq-9-8__",
      "J": "__IMG:eq-9-7__"
    },
    "backdrop": "__IMG:maze-yard__",
    "frames": [
      "__IMG:maze-satchel__"
    ],
    "sticker": "__IMG:recess-award__"
  },
  "levels": [
    {
      "map": [
        "#########",
        "#..B....#",
        "#.S..A.E#",
        "#...C...#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.31,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#..F....#",
        "#.S..D.E#",
        "#...G...#",
        "#########"
      ],
      "route": [
        "D",
        "F",
        "G"
      ],
      "step": 0.25,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#..I....#",
        "#.S..H.E#",
        "#...J...#",
        "#########"
      ],
      "route": [
        "H",
        "I",
        "J"
      ],
      "step": 0.21,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "voiceLead": true
};
const activity = K.gameTemplates.bubbleMaze(config);

function visibleBoardCards(game) {
  const {w,level} = game.data;
  return w.map.flatMap((row,y) => row.flatMap((token,x) =>
    level.route.includes(token) ? [{x:w.ox+(x+.5)*67,y:w.oy+(y+.5)*67,
      asset:config.art.icons[token],band:'bottom',key:token}] : []));
}

let shownLayout = '';
const boardDraw = activity.draw;
activity.draw = (game, canvas) => {
  boardDraw(game, canvas);
  const rail = document.getElementById('subtraction-board-cards');
  if (rail.parentElement !== document.body) document.body.append(rail);
  const frame = game.canvas.getBoundingClientRect();
  rail.hidden = window.innerWidth > 640 || window.innerHeight > 360 ||
    frame.width < 198 || frame.top < 29 || frame.bottom + 27 > window.innerHeight ||
    !['play','between'].includes(game.state) || !game.data.w;
  if (rail.hidden) return;
  const pictures = visibleBoardCards(game);
  const signature = JSON.stringify([pictures, frame.left, frame.top, frame.width, frame.height]);
  if (shownLayout === signature) return;
  shownLayout = signature;
  rail.replaceChildren();
  const guide = document.createElement('canvas');
  guide.width = window.innerWidth;
  guide.height = window.innerHeight;
  rail.append(guide);
  const pen = guide.getContext('2d');
  pen.strokeStyle = '#45635a';
  pen.lineWidth = 1;
  for (const band of ['top', 'bottom']) {
    const cards = pictures.filter(card => card.band === band)
      .sort((a,b) => a.x-b.x || a.y-b.y);
    const pitch = Math.min(55, frame.width / Math.max(1,cards.length));
    cards.forEach(({key,asset,x,y}, i) => {
      const card = document.createElement('img');
      card.id = 'subtraction-board-card-' + key;
      card.src = asset;
      card.alt = '';
      const left = Math.round(frame.left + frame.width/2 + (i-(cards.length-1)/2)*pitch - 23);
      const top = Math.round(band==='top' ? frame.top-26 : frame.bottom+1);
      Object.assign(card.style,{left:left+'px',top:top+'px'});
      rail.append(card);
      pen.beginPath();
      pen.moveTo(left+23,top+(band==='top'?25:0));
      pen.lineTo(frame.left+x*frame.width/1280,frame.top+y*frame.height/720);
      pen.stroke();
    });
  }
};
K.game(activity);
