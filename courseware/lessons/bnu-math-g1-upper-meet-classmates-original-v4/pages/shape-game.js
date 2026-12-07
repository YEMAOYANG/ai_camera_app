K.ready({title:'跟着同类外形走',sub:'看参照图的边和角，再去找同一类外形。'});
const hints = ['先看右边的参照图。','注意边是直的还是弯的，有没有角。'];
const cues = {goal:'shape-goal',hint:'shape-hint',hint2:'shape-help',praise:'shape-praise'};
const groups = {round:'round','round-small':'round',long:'long','long-upright':'long',tri:'tri'};
const diagrams = {
  round:{kind:'circle',color:'#c14c3c'},'round-small':{kind:'circle',color:'#33705f'},
  long:{kind:'rectangle',color:'#33705f'},'long-upright':{kind:'rectangle',degrees:90,color:'#c14c3c'},
  tri:{kind:'triangle',color:'#d4904a'}
};
const match = foods => ({relation:'match',foods});
const activity = K.gameTemplates.compareSnake({
  voiceLead:true, cues:[cues,cues,cues],
  art:{backdrop:'__IMG:game-board__',frames:['__IMG:paper-train__'],sticker:'__IMG:class-sticker__'},
  levels:[
    {start:'round',seconds:.88,groups,diagrams,hints,rounds:[match([[5,3,'round-small'],[8,3,'long']]),match([[2,2,'tri'],[4,2,'round']])]},
    {start:'long',seconds:.83,groups,diagrams,hints,rounds:[match([[6,3,'long-upright'],[3,3,'round']]),match([[4,3,'long'],[8,3,'tri']])]},
    {start:'long-upright',seconds:.81,groups,diagrams,hints,rounds:[match([[6,3,'long'],[3,3,'round-small']]),match([[6,2,'round'],[4,2,'long-upright']])]}
  ],
  doneText:'参照和选到的图属于同类外形。'
});

const stockDraw = activity.draw;
const rail = document.querySelector('#meet-shape-rail');
const wires = document.querySelector('#meet-shape-wires');
document.body.append(wires, rail);
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w, level} = game.data;
  const round = w?.model.rounds[w.round];
  const show = innerWidth <= 640 && innerHeight <= 360 && round &&
    (game.state === 'play' || game.state === 'between');
  rail.hidden = wires.hidden = !show;
  if (!show) return;
  const ink = rail.getContext('2d');
  ink.clearRect(0, 0, rail.width, rail.height);
  const frame = game.canvas.getBoundingClientRect();
  const drawn = rail.getBoundingClientRect();
  if (wires.width !== innerWidth || wires.height !== innerHeight) {
    wires.width = innerWidth;
    wires.height = innerHeight;
  }
  const links = wires.getContext('2d');
  links.clearRect(0, 0, wires.width, wires.height);
  links.strokeStyle = '#36534399';
  links.lineWidth = 1;

  function card(x, token, reference) {
    const diagram = level.diagrams[token];
    ink.fillStyle = reference ? '#dbe9b8' : '#fff0d2';
    ink.fillRect(x, 4, 37, 37);
    ink.strokeStyle = '#4c6145';
    ink.strokeRect(x + .5, 4.5, 36, 36);
    ink.save();
    ink.translate(x + 18.5, 22.5);
    ink.rotate((diagram.degrees ?? 0) * Math.PI / 180);
    ink.fillStyle = '#984925';
    if (diagram.kind === 'circle') {
      ink.beginPath();
      ink.arc(0, 0, 11, 0, Math.PI * 2);
      ink.fill();
    } else if (diagram.kind === 'rectangle') {
      ink.fillRect(-14, -8, 28, 16);
    } else {
      ink.beginPath();
      ink.moveTo(0, -13);
      ink.lineTo(13, 10);
      ink.lineTo(-13, 10);
      ink.closePath();
      ink.fill();
    }
    ink.restore();
  }

  const foods = [...round.foods].sort(([a], [b]) => a % 10 - b % 10 || a - b);
  const start = (173 - foods.length * 43) / 2;
  foods.forEach(([position, token], i) => {
    const x = start + i * 43;
    card(x, token, false);
    const worldX = 194 + (position % 10 + .5) * 80;
    const worldY = 96 + (Math.floor(position / 10) + .5) * 80;
    links.beginPath();
    links.moveTo(drawn.left + x + 18.5, drawn.top + 42);
    links.lineTo(frame.left + worldX * frame.width / 1280, frame.top + worldY * frame.height / 720);
    links.stroke();
  });
  card(182, w.ref, true);
};
K.game(activity);
