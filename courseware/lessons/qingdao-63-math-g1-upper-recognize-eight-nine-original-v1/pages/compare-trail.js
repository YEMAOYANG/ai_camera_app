const levels = [
  {start: 8, seconds: .87, rounds: [{relation: 'gt', foods: [[5, 4, 9], [7, 4, 8], [2, 3, 7]]}]},
  {start: 9, seconds: .77, walls: [[4, 4]], rounds: [
    {relation: 'lt', foods: [[5, 3, 8], [7, 3, 9], [2, 2, 7]]},
    {relation: 'lt', foods: [[5, 3, 6], [7, 2, 7], [2, 3, 9]]},
  ]},
  {start: 8, seconds: .68, walls: [[4, 3], [7, 2]], rounds: [
    {relation: 'eq', foods: [[5, 3, 8], [8, 3, 9], [3, 2, 7]]},
    {relation: 'eq', foods: [[6, 1, 8], [3, 2, 7], [5, 4, 9]]},
    {relation: 'eq', foods: [[8, 3, 8], [4, 2, 9], [5, 4, 7]]},
  ]},
];
const cues = ['want-more', 'want-less', 'want-equal'].map(goal => ({goal, hint: 'hint', hint2: 'help', praise: 'praise'}));
const art = {backdrop: '__IMG:museum-backdrop__', frames: ['__IMG:museum-snake__']};
K.ready({title: '小蛇比较数量', img: art.backdrop});
const activity = K.gameTemplates.compareSnake({levels, cues, art, voiceLead: true});
const relationMarks = {gt: '>', lt: '<', eq: '='};
function badge(ctx, x, y, width, height, base, label, font) {
  ctx.fillStyle = base;
  K.draw.rr(ctx, x-width/2, y-height/2, width, height, 12);
  ctx.fill();
  ctx.fillStyle = '#203e34';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 '+font+'px system-ui';
  ctx.fillText(label, x, y+2);
}
activity.drawTop = (game, ctx) => {
  const {w, level} = game.data ?? {};
  if (!w?.model || !level || !['play', 'between'].includes(game.state)) return;
  const round = w.model.rounds[w.round];
  ctx.save();
  if (round) {
    badge(ctx, 1132, 225, 153, 91, '#f8e1ab', relationMarks[round.relation], 66);
    badge(ctx, 1132, 320, 153, 91, '#fff4d8', String(w.ref), 89);
    for (const [position,value] of round.foods) {
      if (w.body.includes(position)) continue;
      const x = 194 + (position%10+.5)*80;
      const y = 96 + (Math.floor(position/10)+.5)*80;
      const valid = round.relation === 'gt' ? value > w.ref : round.relation === 'lt' ? value < w.ref : value === w.ref;
      badge(ctx, x, y, 71, 67, w.help && valid ? '#ffd067' : '#fff5d9', String(value), 67);
    }
  } else if (w.round === 1 && game.data.progress === 1 && level.rounds.length === 1) {
    badge(ctx, 1132, 206, 150, 83, '#d7eacb', String(w.ref), 74);
    badge(ctx, 1132, 291, 150, 73, '#d7eacb', relationMarks[level.rounds[0].relation], 61);
    badge(ctx, 1132, 376, 150, 83, '#d7eacb', String(level.start), 74);
  }
  ctx.restore();
};
K.game(activity);
