K.ready({title: "数的组成配对"});
const config = {
  title: "数的组成配对",
  sub: "看组成，瞄准对应的数卡发射弹珠。",
  doneText: "11到20的组成都配对了",
  voiceLead: true,
  stepVoiceLead: true,
  levels: [
    {
      queue: ["c-13", "c-15"],
      labels: {"c-13": "1十3一", "c-15": "1十5一"},
      symbol: "配数",
      targets: [
        {x: 410, value: 18},
        {x: 640, value: 13},
        {x: 870, value: 15}
      ],
      pairs: [
        ["c-13", 13],
        ["c-15", 15]
      ],
      speed: 448,
      drift: 0,
      targetWidth: 176,
      targetHeight: 128,
      listenOnly: false
    },
    {
      queue: ["c-12", "c-17"],
      labels: {"c-12": "1十2一", "c-17": "1十7一"},
      symbol: "配数",
      targets: [
        {x: 410, value: 12},
        {x: 640, value: 19},
        {x: 870, value: 17}
      ],
      pairs: [
        ["c-12", 12],
        ["c-17", 17]
      ],
      speed: 460,
      drift: 0,
      targetWidth: 176,
      targetHeight: 128,
      listenOnly: false
    },
    {
      queue: ["c-19", "c-20"],
      labels: {"c-19": "1十9一", "c-20": "2个十"},
      symbol: "配数",
      targets: [
        {x: 410, value: 11},
        {x: 640, value: 19},
        {x: 870, value: 20}
      ],
      pairs: [
        ["c-19", 19],
        ["c-20", 20]
      ],
      speed: 472,
      drift: 0,
      targetWidth: 176,
      targetHeight: 128,
      listenOnly: false
    }
  ],
  cues: [
    {goal: "goal0", steps: ["goal0", "step0"], hint: "hint", hint2: "help", praise: "praise"},
    {goal: "goal1", steps: ["goal1", "step1"], hint: "hint", hint2: "help", praise: "praise"},
    {goal: "goal2", steps: ["goal2", "step2"], hint: "hint", hint2: "help", praise: "praise"}
  ],
  art: {
    backdrop: "__IMG:game-bg-meadow__",
    sticker: "__IMG:sticker-star__"
  }
};

const taskLabels = {
  "c-13": "1个十和3个一",
  "c-15": "1个十和5个一",
  "c-12": "1个十和2个一",
  "c-17": "1个十和7个一",
  "c-19": "1个十和9个一",
  "c-20": "2个十"
};

const game = K.gameTemplates.magnetMarbles(config);
const setup = game.setup;
game.setup = context => {
  setup(context);
  context.follow("#game-goal", () => ({x: 456, y: 16, w: 368, h: 76}));
};

const draw = game.draw;
game.draw = (context, canvas) => {
  draw(context, canvas);
  const state = context.data?.w;
  if (!state) return;
  const level = config.levels[(context.level || 1) - 1];
  const currentId = level?.queue?.[state.i];
  const label = currentId ? taskLabels[currentId] : null;
  if (label) {
    canvas.save();
    canvas.fillStyle = "#fff9ec";
    canvas.strokeStyle = "#1e4d3e";
    canvas.lineWidth = 4;
    K.draw.roundRect(canvas, 456, 16, 368, 76, 18);
    canvas.fill();
    canvas.stroke();
    canvas.font = "800 34px " + K.FONT;
    canvas.textAlign = "center";
    canvas.textBaseline = "middle";
    canvas.fillStyle = "#173c37";
    canvas.fillText(label, 640, 54);
    canvas.restore();
  }
};

K.game(game);
