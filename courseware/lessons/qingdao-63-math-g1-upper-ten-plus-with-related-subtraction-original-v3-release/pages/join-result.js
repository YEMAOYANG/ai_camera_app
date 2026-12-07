K.ready({title:"配出合起来的数"});
const config = {
  "title": "配出合起来的数",
  "sub": "听算式，转向、发射来配数。",
  "doneText": "合起来的数都配到了",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "queue": [
        "signal-0-first",
        "signal-0-next"
      ],
      "targets": [
        {
          "x": 410,
          "value": 17
        },
        {
          "x": 640,
          "value": 15
        },
        {
          "x": 870,
          "value": 11
        }
      ],
      "pairs": [
        [
          "signal-0-first",
          15
        ],
        [
          "signal-0-next",
          11
        ]
      ],
      "speed": 448,
      "drift": 0,
      "targetWidth": 176,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "queue": [
        "signal-1-first",
        "signal-1-next"
      ],
      "targets": [
        {
          "x": 410,
          "value": 19
        },
        {
          "x": 640,
          "value": 16
        },
        {
          "x": 870,
          "value": 13
        }
      ],
      "pairs": [
        [
          "signal-1-first",
          13
        ],
        [
          "signal-1-next",
          19
        ]
      ],
      "speed": 460,
      "drift": 0,
      "targetWidth": 176,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "queue": [
        "signal-2-first",
        "signal-2-next"
      ],
      "targets": [
        {
          "x": 410,
          "value": 14
        },
        {
          "x": 640,
          "value": 12
        },
        {
          "x": 870,
          "value": 18
        }
      ],
      "pairs": [
        [
          "signal-2-first",
          14
        ],
        [
          "signal-2-next",
          18
        ]
      ],
      "speed": 472,
      "drift": 0,
      "targetWidth": 176,
      "targetHeight": 128,
      "listenOnly": true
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
const game = K.gameTemplates.magnetMarbles(config);
const taskLabels = {
  "signal-0-first": "10 + 5",
  "signal-0-next": "10 + 1",
  "signal-1-first": "3 + 10",
  "signal-1-next": "10 + 9",
  "signal-2-first": "4 + 10",
  "signal-2-next": "10 + 8"
};
const setup = game.setup;
game.setup = context => {
  setup(context);
  context.follow('#game-goal', () => ({x:238, y:12, w:475, h:148}));
};
const draw = game.draw;
game.draw = (context, canvas) => {
  draw(context, canvas);
  const data = context.data;
  const state = data?.w;
  if (!state) return;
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
  const panel = (x, y, width, height) => {
    K.draw.rr(canvas, x, y, width, height, 19);
    canvas.fillStyle = '#fff7e4'; canvas.fill();
    canvas.strokeStyle = '#173c37'; canvas.lineWidth = 7; canvas.stroke();
  };
  const hit = state.locked;
  const heldTeacherResult = context.auto && context.autoLoop && hit;
  const queue = data.level.queue;
  const activeIndex = heldTeacherResult ? 0 : state.i;
  const label = taskLabels[queue[activeIndex]];
  if (label !== undefined) {
    panel(238, 12, 475, 148);
    const ink = '#173c37';
    for (let step = 0; step <= activeIndex; step++) {
      K.draw.circle(canvas, 267 + step * 27, 34, 10);
      canvas.fillStyle = ink;
      canvas.fill();
    }
    printCardText(label, 477, 89, 108, 435, 3);
  }
  for (const target of state.targets) {
    if (target.used) continue;
    panel(target.x - 87, 166, 174, 126);
    printCardText(target.value, target.x, 229, 116, 150, 3);
  }
  if (hit) {
    panel(797, 320, 210, 136);
    printCardText(hit.value, 902, 388, 130, 181, 3);
  }
};
K.game(game);
