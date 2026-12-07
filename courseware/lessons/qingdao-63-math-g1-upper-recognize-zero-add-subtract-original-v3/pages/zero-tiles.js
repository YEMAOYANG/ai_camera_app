K.ready({ title: "让两块方块合起来" });

const config = {
  "title": "让两块方块合起来",
  "sub": "左右移动，快速落下，让两块挨着凑到目标数。",
  "doneText": "加起来正好",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {"bottom":[null,1,null,3,null,5],"pieces":[0,2],"total":3,"interval":1.36},
    {"bottom":[null,4,null,3,null,1],"pieces":[0,3,1],"total":4,"interval":1.18},
    {"bottom":[2,null,5,null,3,null],"pieces":[0,3,2],"total":5,"interval":1.03}
  ],
  "cues": [
    {"goal":"tile-0","steps":["tile-0","tile-next"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"tile-1","steps":["tile-1","tile-next","tile-next"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"tile-2","steps":["tile-2","tile-next","tile-next"],"hint":"hint","hint2":"help","praise":"praise"}
  ],
  "art":{"backdrop":"__IMG:game-background__","sticker":"__IMG:orchard-fruit__"}
};
const board = K.gameTemplates.fallingTiles(config);
const hardwareSetup = board.setup;
board.setup = game => {
  hardwareSetup(game);
  game.follow("#game-goal", () => ({x:186,y:178,w:207,h:113}));
};
const hardwareDraw = board.draw;
board.draw = (game, canvas) => {
  hardwareDraw(game, canvas);
  const data = game.data;
  if (!data?.w) return;
  const pieces = data.level.pieces;
  const i = data.w.i;
  const drawNumber = (text,x,y,width,size) => {
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas,x,y,width,113,18);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth=8;
    canvas.stroke();
    K.draw.text(canvas,text,x+width/2,y+56,size,"#173c37");
  };
  const demonstration = game.auto && game.autoLoop;
  if (i < pieces.length && (!demonstration || i === 0)) {
    drawNumber(String(pieces[i]),186,178,207,90);
  }
  drawNumber(String(data.level.total),908,155,175,98);
  const base = data.w.board.at(-1);
  for (const [column, value] of base.entries()) {
    if (value === null) continue;
    const tileX = 465 + column * 70;
    const labelX = 179 + column * 184;
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 7;
    canvas.beginPath();
    canvas.moveTo(tileX, 590);
    canvas.lineTo(labelX, 621);
    canvas.stroke();
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas, labelX-56, 621, 112, 84, 13);
    canvas.fill();
    canvas.stroke();
    K.draw.text(canvas, String(value), labelX, 663, 81, "#173c37");
  }
  if (i > 0) {
    const last = pieces[i-1];
    const total = data.level.total;
    drawNumber(last + "+" + (total-last) + "=" + total,887,356,359,78);
  }
};
K.game(board);
