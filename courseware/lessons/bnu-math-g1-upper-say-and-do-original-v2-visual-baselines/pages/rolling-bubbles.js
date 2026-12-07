K.ready({"title": "给会滚的图吹泡泡"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "cylinder-side",
          "cards": [
            "cylinder-side",
            "cylinder-standing"
          ]
        },
        {
          "target": "sphere",
          "cards": [
            "cube",
            "sphere"
          ]
        }
      ],
      "drift": 10,
      "pace": 0.65,
      "tolerance": 62
    },
    {
      "rounds": [
        {
          "target": "cylinder-standing",
          "cards": [
            "sphere",
            "cylinder-standing"
          ]
        },
        {
          "target": "sphere",
          "cards": [
            "cuboid",
            "sphere"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.77,
      "tolerance": 57
    },
    {
      "rounds": [
        {
          "target": "cylinder-side",
          "cards": [
            "cube",
            "cylinder-standing",
            "cylinder-side"
          ]
        },
        {
          "target": "cylinder-standing",
          "cards": [
            "sphere",
            "cylinder-standing",
            "cylinder-side"
          ]
        }
      ],
      "drift": 26,
      "pace": 0.89,
      "tolerance": 53
    }
  ],
  "cues": [
    {
      "goal": "pick-1-1",
      "steps": [
        "pick-1-1",
        "pick-1-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "pick-2-1",
      "steps": [
        "pick-2-1",
        "pick-2-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "pick-3-1",
      "steps": [
        "pick-3-1",
        "pick-3-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:river__",
    "sticker": "__IMG:badge__",
    "frames": [
      "__IMG:boat__",
      "__IMG:boat-fire__"
    ],
    "icons": {
      "cylinder-standing": "__IMG:object-cylinder__",
      "cylinder-side": "__IMG:object-cylinder-side__",
      "cube": "__IMG:object-cube__",
      "cuboid": "__IMG:object-cuboid__",
      "sphere": "__IMG:object-sphere__"
    }
  }
};
const stockConfig = {
  ...config,
  art: {...config.art, icons: Object.fromEntries(Object.keys(config.art.icons).map(id => [id,'__IMG:hidden-stock-thumbnail__']))}
};
const game = K.gameTemplates.wordBubbles(stockConfig);
const paintStockBoard = game.draw;
const diagram = {
  'cylinder-side':'__IMG:goods-cylinder-side__', 'cylinder-standing':'__IMG:goods-cylinder__',
  cube:'__IMG:goods-cube__', cuboid:'__IMG:goods-cuboid__', sphere:'__IMG:goods-sphere__'
};
const icons = Object.fromEntries(Object.entries(diagram).map(([id,src]) => {
  const image = new Image();
  image.src = src;
  return [id,image];
}));
function paintSolid(canvas, id, x, y, width, height) {
  const image = icons[id];
  if (!image?.naturalWidth) return;
  canvas.fillStyle = '#fff2d7';
  canvas.fillRect(x - width/2, y - height/2, width, height);
  canvas.strokeStyle = '#765846';
  canvas.lineWidth = 4;
  const deskY = y + height/2 - 12;
  canvas.beginPath();canvas.moveTo(x-width/2+7,deskY);canvas.lineTo(x+width/2-7,deskY);canvas.stroke();
  const ratio = Math.min((width-30)/image.naturalWidth,(height-25)/image.naturalHeight);
  const w = image.naturalWidth*ratio, h = image.naturalHeight*ratio;
  canvas.drawImage(image,x-w/2,deskY-h,w,h);
}
game.draw = function showSolidOrientation(engine, canvas) {
  paintStockBoard(engine,canvas);
  const {level,w:state} = engine.data;
  const round = level?.rounds[state?.round];
  if (!state) return;
  if (engine.state === 'between' && state.caught) {
    // The first result remains visible without showing the following question.
    canvas.fillStyle = '#347b7b';
    canvas.fillRect(266,183,748,132);
    paintSolid(canvas,state.caught.token,state.caught.x,264,162,120);
    return;
  }
  if (round) {
    const gap = round.cards.length===2 ? 310 : 238;
    round.cards.forEach((key,index) => {
      const drift=Math.sin(state.t*level.pace+index*1.48+state.round*.9)*level.drift;
      const x=640+(index-(round.cards.length-1)/2)*gap+drift;
      paintSolid(canvas,key,x,250,157,116);
    });
  }
  if (state.caught) paintSolid(canvas,state.caught.token,state.caught.x,382,148,103);
};
K.game(game);
