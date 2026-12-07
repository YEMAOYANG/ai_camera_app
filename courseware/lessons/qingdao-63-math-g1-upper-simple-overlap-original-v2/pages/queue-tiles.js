K.ready({title:"落块辨重叠"});
const config = {
  "title": "落块辨重叠",
  "sub": "分清有没有重叠，把落块送到总数卡旁边。",
  "doneText": "重叠和不重叠都分清了",
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "bottom": [null, 6, null, 7, null, 5],
      "pieces": ["a", "b"],
      "pairs": [["a", 6], ["b", 7]],
      "interval": 1.65,
      "labels": {"a": "前有2·后有3", "b": "前有4·后有2", "c": "前第4·后有3", "d": "前第5·后第5", "e": "前有5·后有4", "f": "前第7·后第3"},
      "symbol": "="
    },
    {
      "bottom": [null, 7, null, 9, null, 8],
      "pieces": ["c", "d"],
      "pairs": [["c", 7], ["d", 9]],
      "interval": 1.45,
      "labels": {"a": "前有2·后有3", "b": "前有4·后有2", "c": "前第4·后有3", "d": "前第5·后第5", "e": "前有5·后有4", "f": "前第7·后第3"},
      "symbol": "="
    },
    {
      "bottom": [null, 10, null, 9, null, 8],
      "pieces": ["e", "f"],
      "pairs": [["e", 10], ["f", 9]],
      "interval": 1.28,
      "labels": {"a": "前有2·后有3", "b": "前有4·后有2", "c": "前第4·后有3", "d": "前第5·后第5", "e": "前有5·后有4", "f": "前第7·后第3"},
      "symbol": "="
    }
  ],
  "cues": [
    {
      "goal": "goal0",
      "steps": ["goal0", "step0"],
      "hint": "hint",
      "hint2": "help0",
      "praise": "praise"
    },
    {
      "goal": "goal1",
      "steps": ["goal1", "step1"],
      "hint": "hint",
      "hint2": "helpMix",
      "praise": "praise"
    },
    {
      "goal": "goal2",
      "steps": ["goal2", "step2"],
      "hint": "hint",
      "hint2": "helpMix",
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
  game.follow("#game-goal", () => ({x: 39, y: 133, w: 370, h: 126}));
};
const expressions = {
  "a": "前有2 · 后有3",
  "b": "前有4 · 后有2",
  "c": "前第4 · 后有3",
  "d": "前第5 · 后第5",
  "e": "前有5 · 后有4",
  "f": "前第7 · 后第3"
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
  const panel = (value, x, y, width, size, height = 109, strokeWidth = 0) => {
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas, x, y, width, height, 18);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 8;
    canvas.stroke();
    printCardText(value, x + width / 2, y + height / 2, size, width - 24, strokeWidth);
  };
  const demoResult = game.auto && game.autoLoop && w.i > 0;
  if (w.i < level.pieces.length && !demoResult) {
    const current = level.pieces[w.i];
    panel(expressions[current], 39, 133, 370, 50, 126, 1.5);
  }
  for (const [col, value] of w.board.at(-1).entries()) {
    if (value === null) continue;
    const x = 465 + col * 70, labelX = 179 + 184 * col;
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 7;
    canvas.beginPath();
    canvas.moveTo(x, 590);
    canvas.lineTo(labelX, 608);
    canvas.stroke();
    panel(String(value), labelX - 75, 607, 150, 96, 100, 2);
  }
  if (w.i > 0) {
    const chosen = level.pieces[w.i - 1];
    const solved = level.pairs.find(([key]) => key === chosen);
    canvas.fillStyle = "#fff7e4";
    K.draw.rr(canvas, 867, 279, 395, 230, 20);
    canvas.fill();
    canvas.strokeStyle = "#173c37";
    canvas.lineWidth = 8;
    canvas.stroke();
    printCardText(expressions[chosen], 1064, 339, 52, 360, 1.5);
    printCardText("= " + solved[1], 1064, 445, 110, 360, 2);
  }
};
K.game(board);
