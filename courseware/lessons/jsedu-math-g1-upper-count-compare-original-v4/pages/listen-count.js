const targets = (values, spots) => values.map((value, index) => ({x: spots[index], value}));
const common = {
  listenOnly: true, targetWidth: 104, targetHeight: 120,
  matches: (token, count) => token === count,
  targetFallbackCounts: Object.fromEntries(Array.from({length: 10}, (_, i) => [i+1,i+1]))
};
const levels = [
  {...common, queue: [4,2], targets: targets([4,3,2], [501,640,779]), speed: 348, drift: 3},
  {...common, queue: [6,7], targets: targets([5,7,6], [495,640,785]), speed: 386, drift: 10},
  {...common, queue: [9,10,8], targets: targets([8,10,9,7], [425,565,715,855]), speed: 416, drift: 16},
];
const icons = {
  2:'__IMG:dots-2__',3:'__IMG:dots-3__',4:'__IMG:dots-4__',5:'__IMG:dots-5__',
  6:'__IMG:dots-6__',7:'__IMG:dots-7__',8:'__IMG:dots-8__',9:'__IMG:dots-9__',
  10:'__IMG:dots-10__'
};
const art = {icons,backdrop:'__IMG:marble-background__',frames:['__IMG:marble-sprite__'],sticker:'__IMG:count-sticker__'};
const cues = levels.map(({queue}) => ({
  goal:'count-'+queue[0],steps:queue.map(value=>'count-'+value),
  hint:'count-replay',hint2:'count-check-again',praise:'count-done'
}));
K.ready({title:'听数打中展台',sub:'听清目标数。数清每块图，再发射。'});
const activity = K.gameTemplates.magnetMarbles({levels,art,cues,voiceLead:true,stepVoiceLead:true});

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

const drawStock = activity.draw;
activity.draw = (game, context) => {
  drawStock(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const position = t => ({
    value: t.value, x: t.x + Math.sin(w.time * 2.4 + t.x * .019) * level.drift, y: 229
  });
  const targets = w.targets.filter(t => !t.used).map(position);
  paintCompactCounts(game, [targets, w.locked ? [position(w.locked)] : []]);
};
K.game(activity);
