K.ready({"title": "把同得数的卡运回去", "sub": "听老师的口令，再用方向键移动。"});
const config = {
  "art": {
    "icons": {
      "eq-7-3": "__IMG:eq-7-3__",
      "eq-7-4": "__IMG:eq-7-4__",
      "eq-8-4": "__IMG:eq-8-4__",
      "eq-8-5": "__IMG:eq-8-5__",
      "eq-9-5": "__IMG:eq-9-5__",
      "eq-9-6": "__IMG:eq-9-6__"
    },
    "backdrop": "__IMG:depot-court__",
    "frames": [
      "__IMG:depot-cart__",
      "__IMG:depot-cart-active__"
    ],
    "sticker": "__IMG:recess-award__"
  },
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 3,
          "token": "eq-7-3",
          "group": "difference-4"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "eq-8-5",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "eq-8-4",
          "group": "difference-4"
        }
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.25,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 3,
          "token": "eq-8-4",
          "group": "difference-4"
        },
        {
          "x": 3,
          "y": 4,
          "token": "eq-9-6",
          "group": "difference-3"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "eq-8-5",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "eq-9-5",
          "group": "difference-4"
        },
        {
          "x": 5,
          "y": 4,
          "sample": "eq-7-4",
          "group": "difference-3"
        }
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.25,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "eq-8-5",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 3,
          "token": "eq-9-5",
          "group": "difference-4"
        },
        {
          "x": 3,
          "y": 4,
          "token": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 5,
          "token": "eq-8-4",
          "group": "difference-4"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "eq-9-6",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "eq-7-3",
          "group": "difference-4"
        },
        {
          "x": 5,
          "y": 4,
          "sample": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 5,
          "sample": "eq-7-3",
          "group": "difference-4"
        }
      ]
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
const activity = K.gameTemplates.sortingDepot(config);

function visibleBoardCards(game) {
  const {w,level} = game.data;
  const columns = level.map[0].length;
  function card(position, token, band, key) {
    return {x:w.ox+(position%columns+.5)*w.s,
      y:w.oy+(Math.floor(position/columns)+.5)*w.s,
      asset:config.art.icons[token],band,key};
  }
  const items = w.state.items.map((position,i) =>
    card(position<0 ? -1-position : position,level.items[i].token,'bottom','item-'+i));
  const docks = level.docks.flatMap(({x,y,sample},i) => {
    const position = y*columns+x;
    return w.state.items.includes(-1-position) ? [] : [card(position,sample,'top','dock-'+i)];
  });
  return [...items,...docks];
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
