K.ready({title:'帮值日生取刚好的文具',sub:'数一整串，再看篮里剩几个空位。'});
const hints = ['先数这一串有几个。','看篮里还有几个空位。'];
const cues = {goal:'count-goal',hint:'count-hint',hint2:'count-help',praise:'count-praise'};
const activity = K.gameTemplates.orchardCatch({
  voiceLead:true, cues:[cues,cues,cues],
  art:{backdrop:'__IMG:game-classroom__',frames:['__IMG:school-cart__'],sticker:'__IMG:class-sticker__',
    icons:{fruit:'__IMG:pencil-token__'}},
  levels:[
    {capacity:[3,2],batches:[[2,1],[2,0],[1,2]],seconds:5.8,catchRadius:140,hints},
    {capacity:[4,3],batches:[[3,1],[2,2],[2,0]],seconds:5.2,catchRadius:134,hints},
    {capacity:[5,4],batches:[[2,1],[4,0],[3,2]],seconds:4.9,catchRadius:128,hints}
  ],
  doneText:'两个篮子都刚好装满。'
});

const stockDraw = activity.draw;
const rail = document.querySelector('#meet-count-rail');
document.body.append(rail);
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w, level} = game.data;
  const current = level?.batches[w?.index];
  rail.hidden = !(innerWidth <= 640 && innerHeight <= 360 && w &&
    (game.state === 'play' || game.state === 'between'));
  if (rail.hidden) return;
  const ink = rail.getContext('2d');
  ink.clearRect(0, 0, rail.width, rail.height);

  function pencil(x, y) {
    ink.fillStyle = '#9b4c24';
    ink.fillRect(x - 2, y - 10, 4, 16);
    ink.beginPath();
    ink.moveTo(x - 2, y + 6);
    ink.lineTo(x + 2, y + 6);
    ink.lineTo(x, y + 10);
    ink.fill();
  }

  function basket(side, x) {
    ink.fillStyle = '#fff0d2';
    ink.fillRect(x, 8, 70, 30);
    ink.strokeStyle = side === 0 ? '#a64d2f' : '#286352';
    ink.lineWidth = w.side === side ? 2 : 1;
    ink.strokeRect(x + 1, 9, 68, 28);
    for (let i = 0; i < level.capacity[side]; i++) {
      const slot = x + (i + .5) * 70 / level.capacity[side];
      ink.strokeStyle = '#a58b5f';
      ink.lineWidth = 1;
      ink.strokeRect(slot - 5, 13, 10, 20);
      if (i < w.fill[side]) pencil(slot, 23);
    }
  }

  basket(0, 0);
  basket(1, 150);
  if (current) {
    ink.fillStyle = '#fff0d2';
    ink.fillRect(78, 1, 64, 44);
    for (let i = 0; i < current[0]; i++) {
      pencil(110 + (i - (current[0] - 1) / 2) * 13, 23);
    }
  }
};
K.game(activity);
