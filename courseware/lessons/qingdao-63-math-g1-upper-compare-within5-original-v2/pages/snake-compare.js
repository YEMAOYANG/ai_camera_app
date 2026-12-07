const levels = [
  {start: 2, seconds: .83, rounds: [
    {relation: 'gt', foods: [[5, 3, 4], [7, 3, 1], [3, 2, 2]]},
    {relation: 'gt', foods: [[6, 2, 5], [4, 2, 3], [8, 3, 4]]}
  ]},
  {start: 5, seconds: .76, walls: [[4, 4]], rounds: [
    {relation: 'lt', foods: [[5, 2, 3], [7, 3, 5]]},
    {relation: 'lt', foods: [[6, 2, 2], [3, 3, 4], [8, 1, 3]]}
  ]},
  {start: 3, seconds: .68, walls: [[4, 3], [7, 2]], rounds: [
    {relation: 'eq', foods: [[5, 3, 3], [8, 3, 4], [3, 2, 2]]},
    {relation: 'eq', foods: [[6, 1, 3], [3, 1, 5], [7, 4, 1]]},
    {relation: 'eq', foods: [[8, 3, 3], [4, 2, 5], [5, 4, 2]]}
  ]}
];
const cues = ['want-more', 'want-less', 'want-equal'].map(goal => ({
  goal, hint: 'snake-hint', hint2: 'snake-retry', praise: 'snake-praise',
}));
const art = {backdrop: '__IMG:snake-stage__', frames: ['__IMG:garden-snake__']};

K.ready({title: '小蛇找合适的数', img: art.backdrop});
const activity = K.gameTemplates.compareSnake({levels, cues, art, voiceLead: true});

function plate(context, x, y, width, height, tone, fill) {
  context.beginPath();
  context.roundRect(x-width/2, y-height/2, width, height, 9);
  context.fillStyle = fill;
  context.fill();
  context.strokeStyle = tone;
  context.lineWidth = 5;
  context.stroke();
}

function mark(context, value, x, y, size) {
  context.font = '700 ' + size + 'px system-ui';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#21494f';
  context.fillText(String(value), x, y);
}

activity.drawTop = (game, context) => {
  const {w} = game.data;
  if (!w || !['play', 'between'].includes(game.state)) return;
  const round = w.model.rounds[w.round];
  if (!round) return;
  context.save();
  plate(context, 1127, 245, 156, 160, '#386659', '#fff6db');
  mark(context, {gt:'>', lt:'<', eq:'='}[round.relation], 1127, 204, 70);
  mark(context, w.ref, 1127, 283, 97);
  for (const [position, value] of round.foods) {
    if (w.body.includes(position)) continue;
    const x = 194 + (position % 10 + .5) * 80;
    const y = 96 + (Math.floor(position / 10) + .5) * 80;
    const valid = round.relation === 'gt' ? value > w.ref :
      round.relation === 'lt' ? value < w.ref : value === w.ref;
    plate(context, x, y, 72, 68, '#565a43', w.help && valid ? '#ffd067' : '#fff6db');
    mark(context, value, x, y+2, 65);
  }
  context.restore();
};
K.game(activity);
