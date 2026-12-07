K.ready({"title": "按数向走过座位"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "map": [
        "#########",
        "#.......#",
        "#.ABCD..#",
        "#.......#",
        "#..S.E..#",
        "#########"
      ],
      "route": [
        "B",
        "A",
        "C",
        "D"
      ],
      "step": 0.37,
      "listenOnly": true,
      "labels": {
        "A": " ",
        "B": " ",
        "C": " ",
        "D": " "
      }
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#.ABCD..#",
        "#.......#",
        "#..S.E..#",
        "#########"
      ],
      "route": [
        "C",
        "D",
        "B",
        "A"
      ],
      "step": 0.325,
      "listenOnly": true,
      "labels": {
        "A": " ",
        "B": " ",
        "C": " ",
        "D": " "
      }
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#.ABCD..#",
        "#.......#",
        "#..S.E..#",
        "#########"
      ],
      "route": [
        "C",
        "A",
        "D",
        "B"
      ],
      "step": 0.28,
      "listenOnly": true,
      "labels": {
        "A": " ",
        "B": " ",
        "C": " ",
        "D": " "
      }
    }
  ],
  "cues": [
    {
      "goal": "route-1-1",
      "steps": [
        "route-1-1",
        "route-1-2",
        "route-1-3",
        "route-1-4",
        "exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "route-2-1",
      "steps": [
        "route-2-1",
        "route-2-2",
        "route-2-3",
        "route-2-4",
        "exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "route-3-1",
      "steps": [
        "route-3-1",
        "route-3-2",
        "route-3-3",
        "route-3-4",
        "exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:corridor__",
    "icons": {
      "A": "__IMG:seat__",
      "B": "__IMG:seat__",
      "C": "__IMG:seat__",
      "D": "__IMG:seat__"
    },
    "frames": [
      "__IMG:rover__",
      "__IMG:rover-action__"
    ]
  }
};
const board = K.gameTemplates.bubbleMaze(config);
const drawMaze = board.draw;
const reverse = new Set([config.levels[1]]);
board.draw = function drawOrientation(engine, canvas) {
  drawMaze(engine,canvas);
  const level=engine.data.level, state=engine.data.w;
  if (!level || !state) return;
  const size=67;
  const seats=[...level.map[2]].flatMap((id,x)=>level.route.includes(id)?[{id,x}]:[]);
  const y=state.oy+2.5*size;
  const xs=seats.map(seat=>state.ox+(seat.x+.5)*size);
  canvas.fillStyle='#fbeccc';
  canvas.fillRect(xs[0]-34,y-76,xs.at(-1)-xs[0]+68,32);
  const from=reverse.has(level)?xs.at(-1)+20:xs[0]-20;
  const to=reverse.has(level)?xs[0]-20:xs.at(-1)+20;
  const sign=Math.sign(to-from);
  canvas.strokeStyle='#245e56';canvas.fillStyle='#245e56';canvas.lineWidth=8;
  canvas.beginPath();canvas.moveTo(from,y-60);canvas.lineTo(to,y-60);canvas.stroke();
  canvas.beginPath();canvas.moveTo(to,y-60);canvas.lineTo(to-sign*19,y-73);canvas.lineTo(to-sign*19,y-47);canvas.closePath();canvas.fill();
  // The badges are the route tiles themselves. A seat only changes after its real visit.
  seats.forEach(({id},index)=>{
    const x=xs[index];
    const visited=level.route.indexOf(id)<state.i;
    const underneath=state.y===2&&state.x===seats[index].x;
    if (underneath && !visited) return;
    canvas.fillStyle=visited?'#6b9a73':'#f3c895';
    const h=underneath?16:46;
    canvas.fillRect(x-25,y+27-h,50,h);
    canvas.strokeStyle='#254d43';canvas.lineWidth=4;canvas.strokeRect(x-25,y+27-h,50,h);
  });
};
K.game(board);
