K.ready({title: "瞄准搭档，两个数凑十"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": 8,
          "x": 395
        },
        {
          "value": 6,
          "x": 640
        },
        {
          "value": 7,
          "x": 885
        }
      ],
      "queue": [
        4,
        3
      ],
      "total": 10,
      "speed": 465,
      "drift": 0,
      "targetWidth": 198,
      "targetHeight": 126
    },
    {
      "targets": [
        {
          "value": 6,
          "x": 395
        },
        {
          "value": 8,
          "x": 640
        },
        {
          "value": 5,
          "x": 885
        }
      ],
      "queue": [
        5,
        2,
        4
      ],
      "total": 10,
      "speed": 465,
      "drift": 0,
      "targetWidth": 198,
      "targetHeight": 126
    },
    {
      "targets": [
        {
          "value": 3,
          "x": 395
        },
        {
          "value": 9,
          "x": 640
        },
        {
          "value": 4,
          "x": 885
        }
      ],
      "queue": [
        6,
        7,
        1
      ],
      "total": 10,
      "speed": 484,
      "drift": 8,
      "targetWidth": 198,
      "targetHeight": 126
    }
  ],
  "cues": [
    {
      "goal": "pair-0",
      "steps": [
        "pair-0",
        "pair-next"
      ],
      "hint": "pair-hint",
      "hint2": "pair-help",
      "praise": "pair-praise"
    },
    {
      "goal": "pair-1",
      "steps": [
        "pair-1",
        "pair-next",
        "pair-next"
      ],
      "hint": "pair-hint",
      "hint2": "pair-help",
      "praise": "pair-praise"
    },
    {
      "goal": "pair-2",
      "steps": [
        "pair-2",
        "pair-next",
        "pair-next"
      ],
      "hint": "pair-hint",
      "hint2": "pair-help",
      "praise": "pair-praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "1": "__IMG:n1__",
      "2": "__IMG:n2__",
      "3": "__IMG:n3__",
      "4": "__IMG:n4__",
      "5": "__IMG:n5__",
      "6": "__IMG:n6__",
      "7": "__IMG:n7__",
      "8": "__IMG:n8__",
      "9": "__IMG:n9__",
      "10": "__IMG:n10__"
    }
  }
};
const board = K.gameTemplates.magnetMarbles(config);
const drawBoard = board.draw;

board.draw = function drawCurrentMarbleNumber(engine, canvas) {
  drawBoard(engine, canvas);
  const {level, w: world} = engine.data;
  if (engine.state !== 'play' || !level || !world || world.air || world.delay > 0) return;
  const value = level.queue[world.i];
  if (!Number.isInteger(value)) return;
  canvas.fillStyle = '#fff2d5';
  K.draw.rr(canvas, world.x - 42, world.y - 39, 84, 78, 16);
  canvas.fill();
  canvas.fillStyle = '#29483d';
  canvas.textAlign = 'center';
  canvas.textBaseline = 'middle';
  canvas.font = 'bold 62px sans-serif';
  canvas.fillText(String(value), world.x, world.y + 1);
};

K.game(board);
