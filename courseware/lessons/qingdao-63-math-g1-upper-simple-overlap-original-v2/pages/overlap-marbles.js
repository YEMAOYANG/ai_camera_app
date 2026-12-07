K.ready({title:"弹珠算队列"});
const config = {
  "title": "弹珠算队列",
  "sub": "听清队列条件，瞄准正确的总数发射。",
  "doneText": "每一排总数都算对了",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "queue": [
        "signal-0-first",
        "signal-0-next"
      ],
      "targets": [
        { "x": 410, "value": 7 },
        { "x": 640, "value": 6 },
        { "x": 870, "value": 8 }
      ],
      "pairs": [
        ["signal-0-first", 6],
        ["signal-0-next", 8]
      ],
      "speed": 448,
      "drift": 0,
      "targetWidth": 176,
      "targetHeight": 128,
      "labels": {
        "signal-0-first": "前第2·后第5",
        "signal-0-next": "前第2·后第7"
      }
    },
    {
      "queue": [
        "signal-1-first",
        "signal-1-next"
      ],
      "targets": [
        { "x": 410, "value": 5 },
        { "x": 640, "value": 7 },
        { "x": 870, "value": 9 }
      ],
      "pairs": [
        ["signal-1-first", 7],
        ["signal-1-next", 5]
      ],
      "speed": 460,
      "drift": 0,
      "targetWidth": 176,
      "targetHeight": 128,
      "labels": {
        "signal-1-first": "前第4·后第4",
        "signal-1-next": "前第3·后第3"
      }
    },
    {
      "queue": [
        "signal-2-first",
        "signal-2-next"
      ],
      "targets": [
        { "x": 410, "value": 8 },
        { "x": 640, "value": 9 },
        { "x": 870, "value": 10 }
      ],
      "pairs": [
        ["signal-2-first", 9],
        ["signal-2-next", 10]
      ],
      "speed": 472,
      "drift": 0,
      "targetWidth": 176,
      "targetHeight": 128,
      "labels": {
        "signal-2-first": "前第6·后第4",
        "signal-2-next": "前第5·后有5"
      }
    }
  ],
  "cues": [
    {
      "goal": "goal0",
      "steps": ["goal0", "step0"],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal1",
      "steps": ["goal1", "step1"],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal2",
      "steps": ["goal2", "step2"],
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
  "signal-0-first": "前第2 · 后第5",
  "signal-0-next": "前第2 · 后第7",
  "signal-1-first": "前第4 · 后第4",
  "signal-1-next": "前第3 · 后第3",
  "signal-2-first": "前第6 · 后第4",
  "signal-2-next": "前第5 · 后有5"
};
const setup = game.setup;
game.setup = context => {
  setup(context);
  context.follow('#game-goal', () => ({x: 238, y: 12, w: 475, h: 148}));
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
    const str = String(value);
    const total = canvas.measureText(str).width;
    canvas.scale(Math.min(1, maxWidth / Math.max(total, 1)), 1);
    if (strokeWidth > 0) {
      canvas.lineWidth = strokeWidth;
      canvas.strokeText(str, 0, 0);
    }
    canvas.fillText(str, 0, 0);
    canvas.restore();
  };
  const panel = (x, y, width, height) => {
    K.draw.rr(canvas, x, y, width, height, 19);
    canvas.fillStyle = '#fff7e4';
    canvas.fill();
    canvas.strokeStyle = '#173c37';
    canvas.lineWidth = 7;
    canvas.stroke();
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
    printCardText(label, 477, 94, 62, 430, 1.5);
  }
  for (const target of state.targets) {
    if (target.used) continue;
    panel(target.x - 87, 166, 174, 126);
    printCardText(target.value, target.x, 229, 108, 150, 2);
  }
  if (hit) {
    panel(797, 320, 210, 136);
    printCardText(hit.value, 902, 388, 118, 181, 2);
  }
};
K.game(game);
