K.ready({title:"让算式和得数相邻"});
const config = {
  "title": "让算式和得数相邻",
  "sub": "先算两步，再让算式落到得数的旁边。",
  "doneText": "算式都配到了",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "bottom": [
        null,
        7,
        null,
        null,
        6,
        9
      ],
      "pieces": [
        "a",
        "b"
      ],
      "pairs": [
        [
          "a",
          7
        ],
        [
          "b",
          6
        ]
      ],
      "interval": 1.6,
      "labels": {"a":"", "b":"", "c":"", "d":"", "e":"", "f":""},
      "symbol": "="
    },
    {
      "bottom": [
        null,
        4,
        null,
        5,
        8,
        null
      ],
      "pieces": [
        "c",
        "d"
      ],
      "pairs": [
        [
          "c",
          4
        ],
        [
          "d",
          8
        ]
      ],
      "interval": 1.43,
      "labels": {"a":"", "b":"", "c":"", "d":"", "e":"", "f":""},
      "symbol": "="
    },
    {
      "bottom": [
        null,
        3,
        null,
        0,
        7,
        null
      ],
      "pieces": [
        "e",
        "f"
      ],
      "pairs": [
        [
          "e",
          3
        ],
        [
          "f",
          0
        ]
      ],
      "interval": 1.27,
      "labels": {"a":"", "b":"", "c":"", "d":"", "e":"", "f":""},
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
  game.follow("#game-goal", () => ({x:46,y:136,w:363,h:116}));
};
const expressions = {
  a: "5−2+4", b: "3+5−2", c: "10−7+1",
  d: "5+4−1", e: "6−5+2", f: "2+3−5"
};
const draw = board.draw;
board.draw = (game, canvas) => {
  draw(game, canvas);
  const data = game.data;
  if (!data?.w) return;
  const w = data.w, level = data.level;
  const panel = (value,x,y,width,size,height=109) => {
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas,x,y,width,height,18);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 8; canvas.stroke();
    K.draw.text(canvas,value,x+width/2,y+height/2,size,"#173c37");
  };
  const demoResult = game.auto && game.autoLoop && w.i > 0;
  if (w.i < level.pieces.length && !demoResult) {
    const current = level.pieces[w.i];
    panel(expressions[current],46,136,363,94);
  }
  for (const [col,value] of w.board.at(-1).entries()) {
    if (value === null) continue;
    const x=465+col*70, labelX=179+184*col;
    canvas.strokeStyle="#173c37"; canvas.lineWidth=7; canvas.beginPath();
    canvas.moveTo(x,590); canvas.lineTo(labelX,608); canvas.stroke();
    panel(String(value),labelX-73,607,146,104,100);
  }
  if (w.i > 0) {
    const chosen = level.pieces[w.i-1];
    const solved = level.pairs.find(([key]) => key === chosen);
    panel(expressions[chosen] + " = " + solved[1],868,308,404,75);
  }
};
K.game(board);
