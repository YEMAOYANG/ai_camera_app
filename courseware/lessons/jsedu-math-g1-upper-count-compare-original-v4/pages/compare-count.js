const levels = [
  {start:3,seconds:.78,display:'dots',walls:[],rounds:[
    {relation:'gt',foods:[[5,3,5],[7,4,2]]},{relation:'gt',foods:[[7,2,7],[3,3,4]]}
  ]},
  {start:7,seconds:.69,display:'dots',walls:[[3,2],[3,3]],rounds:[
    {relation:'lt',foods:[[5,3,6],[7,2,8],[2,3,9]]},{relation:'lt',foods:[[4,2,4],[7,3,6],[8,1,10]]}
  ]},
  {start:4,seconds:.59,display:'dots',walls:[[1,2],[2,2]],rounds:[
    {relation:'eq',foods:[[5,3,4],[7,2,6],[3,4,2]]},{relation:'gt',foods:[[5,3,8],[7,2,4],[3,4,3]]}
  ]}
];
const art = {backdrop:'__IMG:snake-background__',frames:['__IMG:snake-sprite__'],sticker:'__IMG:count-sticker__'};
const calls = ['more','less','same'];
const cues = levels.map(({rounds}, index) => ({
  goal:calls[index], steps:rounds.map(({relation})=>({gt:'more',lt:'less',eq:'same'})[relation]),
  hint:'compare-pairs',hint2:'compare-recheck',praise:'compare-done'
}));
K.ready({title:'给小蛇找合适的数量',sub:'先听多、少或一样多，再看当前参照。'});
const activity = K.gameTemplates.compareSnake({levels,art,cues,voiceLead:true,stepVoiceLead:true});

// The enlarged cards are a view of the actual game, with no hit areas or scoring.
function paintCompactCounts(game, rows) {
  let rail = document.getElementById('count-reading-rail');
  if (!rail) {
    rail = document.createElement('canvas');
    rail.id = 'count-reading-rail';
    rail.setAttribute('aria-hidden', 'true');
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = innerWidth, height = innerHeight;
  rail.hidden = width > 640 || height > 360 || frame.width < 160 ||
    !['play', 'between'].includes(game.state);
  if (rail.hidden) return;
  if (rail.width !== width || rail.height !== height) {
    rail.width = width;
    rail.height = height;
  }
  const ctx = rail.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const boxWidth = 62, boxHeight = 49, gap = 5;
  rows.forEach((cards, row) => {
    const ordered = cards.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const span = ordered.length * boxWidth + (ordered.length - 1) * gap;
    const left = Math.max(4, Math.min(width - span - 4, frame.left + (frame.width - span) / 2));
    const top = row === 0 ? 2 : height - boxHeight - 2;
    ordered.forEach(({value, x, y}, index) => {
      const cardX = left + index * (boxWidth + gap);
      ctx.strokeStyle = '#50614f';
      ctx.beginPath();
      ctx.moveTo(cardX + boxWidth / 2, row === 0 ? top + boxHeight : top);
      ctx.lineTo(frame.left + x * frame.width / 1280, frame.top + y * frame.height / 720);
      ctx.stroke();
      ctx.fillStyle = '#fff3d4';
      ctx.beginPath();
      ctx.roundRect(cardX, top, boxWidth, boxHeight, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#205b58';
      for (let i = 0; i < value; i++) {
        ctx.beginPath();
        ctx.arc(cardX + 10 + (i % 5) * 10.5, top + 15 + Math.floor(i / 5) * 18, 3.9, 0, 2 * Math.PI);
        ctx.fill();
      }
    });
  });
}

let lastWorld = null, lastRound = 0, result = null;
const drawStock = activity.draw;
activity.draw = (game, context) => {
  drawStock(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const point = (pos, value) => ({value, x: 194 + (pos % 10 + .5) * 80,
    y: 96 + (Math.floor(pos / 10) + .5) * 80});
  const current = w.model.rounds[w.round];
  const candidates = current ? [...current.foods.entries()].map(([pos, value]) => {
    const card = point(pos, value);
    if (w.body.includes(pos)) card.y -= 18;
    return card;
  }) : [];
  if (lastWorld !== w) {
    lastWorld = w;
    lastRound = w.round;
    result = null;
  }
  if (w.round > lastRound) {
    result = point(w.body[0], w.ref);
    lastRound = w.round;
  }
  const reference = {value: w.ref, x: 1127, y: 277};
  paintCompactCounts(game, [candidates, result ? [result, reference] : [reference]]);
};
K.game(activity);
