K.ready({title:"配出拿走后的数"});
const config = {
  "title": "配出拿走后的数",
  "sub": "让落块挨着得数卡。",
  "doneText": "剩下的数都配到了",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "bottom": [
        null,
        2,
        null,
        10,
        null,
        6
      ],
      "pieces": [
        "a",
        "b"
      ],
      "pairs": [
        [
          "a",
          2
        ],
        [
          "b",
          10
        ]
      ],
      "interval": 1.6,
      "labels": {
        "a": "",
        "b": "",
        "c": "",
        "d": "",
        "e": "",
        "f": ""
      },
      "symbol": "="
    },
    {
      "bottom": [
        null,
        6,
        null,
        10,
        null,
        4
      ],
      "pieces": [
        "c",
        "d"
      ],
      "pairs": [
        [
          "c",
          6
        ],
        [
          "d",
          10
        ]
      ],
      "interval": 1.43,
      "labels": {
        "a": "",
        "b": "",
        "c": "",
        "d": "",
        "e": "",
        "f": ""
      },
      "symbol": "="
    },
    {
      "bottom": [
        null,
        9,
        null,
        10,
        null,
        7
      ],
      "pieces": [
        "e",
        "f"
      ],
      "pairs": [
        [
          "e",
          9
        ],
        [
          "f",
          10
        ]
      ],
      "interval": 1.27,
      "labels": {
        "a": "",
        "b": "",
        "c": "",
        "d": "",
        "e": "",
        "f": ""
      },
      "symbol": "="
    }
  ],
  "cues": [
    {
      "goal": "goal0",
      "steps": [
        "goal0",
        "step0"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal1",
      "steps": [
        "goal1",
        "step1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal2",
      "steps": [
        "goal2",
        "step2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__"
  }
};
const board = K.gameTemplates.fallingTiles(config);
const setup = board.setup;
board.setup = game => {
  setup(game);
  game.follow("#game-goal", () => ({x:39,y:133,w:370,h:126}));
};
const expressions = {
  "a": "12−10",
  "b": "14−4",
  "c": "16−10",
  "d": "16−6",
  "e": "19−10",
  "f": "18−8"
};
const draw = board.draw;
board.draw = (game, canvas) => {
  draw(game, canvas);
  const data = game.data;
  if (!data?.w) return;
  const w = data.w, level = data.level;
  const printCardText = (value, x, y, size, maxWidth, strokeWidth = 0) => {
    canvas.save();
    canvas.font = "800 " + size + "px " + K.FONT;
    canvas.textAlign = "center";
    canvas.textBaseline = "middle";
    canvas.fillStyle = canvas.strokeStyle = "#173c37";
    canvas.lineJoin = "round";
    canvas.translate(x, y);
    const glyphs = [...String(value)];
    const advances = glyphs.map(glyph => canvas.measureText(glyph).width);
    const total = advances.reduce((sum, advance) => sum + advance, 0);
    canvas.scale(Math.min(1, maxWidth / total), 1);
    let start = -total / 2;
    glyphs.forEach((glyph, index) => {
      const advance = advances[index];
      const center = start + advance / 2;
      if (glyph === "1") {
        const cap = Math.min(advance * 0.41, size * 0.24);
        canvas.beginPath();
        canvas.moveTo(center - cap, -size * 0.20);
        canvas.lineTo(center + size * 0.025, -size * 0.37);
        canvas.lineTo(center + size * 0.025, size * 0.30);
        canvas.moveTo(center - cap, size * 0.30);
        canvas.lineTo(center + cap, size * 0.30);
        canvas.lineCap = "round";
        canvas.lineWidth = size * 0.115;
        canvas.stroke();
      } else {
        if (strokeWidth > 0) {
          canvas.lineWidth = strokeWidth;
          canvas.strokeText(glyph, center, 0);
        }
        canvas.fillText(glyph, center, 0);
      }
      start += advance;
    });
    canvas.restore();
  };
  const panel = (value,x,y,width,size,height=109,strokeWidth=0) => {
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas,x,y,width,height,18);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 8; canvas.stroke();
    printCardText(value,x+width/2,y+height/2,size,width-18,strokeWidth);
  };
  const demoResult = game.auto && game.autoLoop && w.i > 0;
  if (w.i < level.pieces.length && !demoResult) {
    const current = level.pieces[w.i];
    panel(expressions[current],39,133,370,104,126,8);
  }
  for (const [col,value] of w.board.at(-1).entries()) {
    if (value === null) continue;
    const x=465+col*70, labelX=179+184*col;
    canvas.strokeStyle="#173c37"; canvas.lineWidth=7; canvas.beginPath();
    canvas.moveTo(x,590); canvas.lineTo(labelX,608); canvas.stroke();
    panel(String(value),labelX-75,607,150,102,100,3);
  }
  if (w.i > 0) {
    const chosen = level.pieces[w.i-1];
    const solved = level.pairs.find(([key]) => key === chosen);
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas, 867, 279, 395, 230, 20);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 8; canvas.stroke();
    printCardText(expressions[chosen],1064,339,104,374,6);
    printCardText("= " + solved[1],1064,445,120,374,4);
  }
};
K.game(board);
