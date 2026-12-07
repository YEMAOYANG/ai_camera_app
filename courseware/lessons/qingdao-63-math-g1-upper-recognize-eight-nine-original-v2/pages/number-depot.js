const levels = [
  {
    map: ['#########', '#.......#', '#.S.....#', '#.......#', '#########'],
    step: .34,
    items: [{x: 3, y: 2, token: 'dots-eight', group: 'eight'}, {x: 6, y: 1, token: 'dots-nine', group: 'nine'}],
    docks: [{x: 4, y: 2, sample: 'number-eight', group: 'eight'}, {x: 3, y: 1, sample: 'number-nine', group: 'nine'}],
  },
  {
    map: ['#########', '#.......#', '#.S.....#', '#.......#', '#########'],
    step: .29,
    items: [{x: 3, y: 2, token: 'dots-nine', group: 'nine'}, {x: 6, y: 3, token: 'dots-eight', group: 'eight'}],
    docks: [{x: 6, y: 2, sample: 'number-nine', group: 'nine'}, {x: 3, y: 3, sample: 'number-eight', group: 'eight'}],
  },
  {
    map: ['#########', '#.......#', '#.S.....#', '#.......#', '#.......#', '#########'],
    step: .25,
    items: [{x: 3, y: 2, token: 'dots-eight', group: 'eight'}, {x: 6, y: 3, token: 'dots-nine', group: 'nine'}],
    docks: [{x: 6, y: 1, sample: 'number-eight', group: 'eight'}, {x: 3, y: 3, sample: 'number-nine', group: 'nine'}],
  },
];
const cues = levels.map(() => ({goal: 'goal', hint: 'hint', hint2: 'help', praise: 'praise'}));
const art = {
  backdrop: '__IMG:museum-backdrop__',
  frames: ['__IMG:museum-rover__'],
  icons: {'dots-eight': '__IMG:quantity-eight__', 'dots-nine': '__IMG:quantity-nine__',
    'number-eight': '__IMG:number-eight__', 'number-nine': '__IMG:number-nine__'},
};
K.ready({title: '把点卡送到数牌旁', img: art.backdrop});
const activity = K.gameTemplates.sortingDepot({levels, art, cues, voiceLead: true});
activity.drawTop = (game, ctx) => {
  const {w, level} = game.data ?? {};
  if (!w?.state?.items || !level || !['play', 'between'].includes(game.state)) return;
  ctx.save();
  for (const [i, position] of w.state.items.entries()) {
    const item = level.items[i];
    const isEight = item.token === 'dots-eight';
    const quantity = isEight ? 8 : 9;
    const x = i === 0 ? 26 : 1105;
    const parked = position < 0;
    ctx.fillStyle = '#fff4d8';
    K.draw.rr(ctx, x, 250, 150, 142, 15);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = parked ? '#458059' : isEight ? '#b35430' : '#3d6885';
    ctx.stroke();
    ctx.fillStyle = isEight ? '#b35430' : '#3d6885';
    for (let at = 0; at < quantity; at++) {
      K.draw.circle(ctx, x+28+47*(at%3), 275+39*Math.floor(at/3), 13);
      ctx.fill();
    }
    if (!parked) continue;
    ctx.fillStyle = '#29513c';
    ctx.font = '700 68px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(String(quantity), x+75, 475);
  }
  ctx.restore();
};
K.game(activity);
