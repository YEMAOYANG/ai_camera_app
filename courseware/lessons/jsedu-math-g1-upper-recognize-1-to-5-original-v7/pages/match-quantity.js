const makeLevel = (values, gaps, queue, speed, drift) => ({
  queue, speed, drift, listenOnly:true, targetWidth:108, targetHeight:116,
  matches:(heard,drawn)=>heard===drawn,
  targets:values.map((value,index)=>({value,x:gaps[index]}))
});
const levels=[
  makeLevel([1,2,3],[500,640,780],[2,1],356,2),
  makeLevel([3,5,4],[480,640,800],[4,5],380,9),
  makeLevel([5,1,3,2],[420,565,715,860],[3,5,2],410,12)
];
const art={backdrop:'__IMG:marble-background__',frames:['__IMG:marble-sprite__'],sticker:'__IMG:number-sticker__',
  icons:{1:'__IMG:dots-1__',2:'__IMG:dots-2__',3:'__IMG:dots-3__',4:'__IMG:dots-4__',5:'__IMG:dots-5__'}};
const cues=levels.map(({queue})=>({
  goal:'heard-'+queue[0],steps:queue.map(n=>'heard-'+n),hint:'match-hint',hint2:'match-retry',praise:'match-done'
}));
K.ready({title:'听数打点格',sub:'先听目标，从一边逐点数。瞄准对应的格，再发射。'});
const activity = K.gameTemplates.magnetMarbles({levels,art,cues,voiceLead:true,stepVoiceLead:true});

// The enlarged cards are a view of the actual game, with no hit areas or scoring.
function paintCompactCards(game, rows, digits = false) {
  let rail = document.getElementById('number-reading-rail');
  if (!rail) {
    rail = document.createElement('canvas');
    rail.id = 'number-reading-rail';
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
      if (digits) {
        ctx.font = 'bold 33px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(value), cardX + boxWidth / 2, top + boxHeight / 2);
      } else {
        const spacing = 10.5;
        const first = cardX + boxWidth / 2 - (value - 1) * spacing / 2;
        for (let i = 0; i < value; i++) {
          ctx.beginPath();
          ctx.arc(first + i * spacing, top + boxHeight/2, 3.9, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
    });
  });
}


const drawStock = activity.draw;
activity.draw = (game, canvas) => {
  drawStock(game, canvas);
  const {w, level} = game.data;
  if (!w || !level) return;
  const at = t => ({value:t.value, x:t.x + Math.sin(w.time*2.4+t.x*.019)*level.drift, y:229});
  const candidates = w.targets.filter(t => !t.used).map(at);
  paintCompactCards(game, [candidates, w.locked ? [at(w.locked)] : []]);
};
K.game(activity);
