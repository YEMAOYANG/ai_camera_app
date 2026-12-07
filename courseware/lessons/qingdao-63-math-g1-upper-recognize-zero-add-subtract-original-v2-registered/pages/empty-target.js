K.ready({ title: "数一数，对准数卡" });

const config = {
  "title": "数一数，对准数卡",
  "sub": "数框里的点，再对准同样多的数卡。",
  "doneText": "点和数字成对了",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {"queue":[0,2],"targets":[{"x":390,"value":1},{"x":640,"value":0},{"x":914,"value":2}],"pairs":[[0,0],[2,2]],"targetWidth":185,"targetHeight":128,"speed":422,"drift":0},
    {"queue":[1,0],"targets":[{"x":385,"value":1},{"x":640,"value":3},{"x":913,"value":0}],"pairs":[[1,1],[0,0]],"targetWidth":183,"targetHeight":128,"speed":451,"drift":9},
    {"queue":[0,3,2],"targets":[{"x":381,"value":2},{"x":640,"value":3},{"x":910,"value":0}],"pairs":[[0,0],[2,2],[3,3]],"targetWidth":173,"targetHeight":128,"speed":489,"drift":16}
  ],
  "cues": [
    {"goal":"count-0","steps":["count-0","count-1"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"count-2","steps":["count-2","count-3"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"count-4","steps":["count-4","count-5","count-6"],"hint":"hint","hint2":"help","praise":"praise"}
  ],
  "art":{"backdrop":"__IMG:game-background__","sticker":"__IMG:orchard-fruit__"}
};
const board = K.gameTemplates.magnetMarbles(config);
const hardwareSetup = board.setup;
board.setup = game => {
  hardwareSetup(game);
  game.follow("#game-goal", () => ({x:252,y:66,w:212,h:113}));
};
const hardwareDraw = board.draw;
board.draw = (game, canvas) => {
  hardwareDraw(game, canvas);
  const data = game.data;
  if (!data?.w) return;
  const confirmed = data.w.locked;
  const demonstrateResult = game.auto && game.autoLoop && confirmed;
  const count = demonstrateResult ? confirmed.value : data.level.queue[data.w.i];
  const box = (x,y,w,h) => {
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas,x,y,w,h,22);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 7;
    canvas.stroke();
  };
  if (count !== undefined) {
    box(252,66,212,113);
    for (let i=0;i<count;i++) {
      canvas.fillStyle="#267967";
      K.draw.circle(canvas,358+(i-(count-1)/2)*49,120,17);
    }
  }
  if (confirmed) {
    box(810,328,187,124);
    K.draw.text(canvas,String(confirmed.value),903,390,96,"#173c37");
  }
};
K.game(board);
