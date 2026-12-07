const levels=[
 {route:[1,2,3],speed:278,prompt:null,platforms:[[70,479,135,'start'],[175,365,78,5],[258,479,112,1],[440,468,114,2],[620,480,110,3],[814,461,110,4]]},
 {route:[2,3,4,5],speed:292,prompt:null,startLabel:'start-one',platforms:[[70,479,135,'start'],[175,365,78,1],[258,479,112,2],[440,468,114,3],[620,480,110,4],[810,458,112,5]]},
 {route:[1,2,3,4,5],speed:308,prompt:null,platforms:[[70,484,135,'start'],[258,479,112,1],[440,468,114,2],[620,480,110,3],[810,458,112,4],[994,480,107,5]]}
];
const icons={1:'__IMG:digit-1__',2:'__IMG:digit-2__',3:'__IMG:digit-3__',4:'__IMG:digit-4__',5:'__IMG:digit-5__','start-one':'__IMG:digit-1__'};
const art={icons,backdrop:'__IMG:hop-background__',frames:['__IMG:hop-idle__','__IMG:hop-run__','__IMG:hop-jump__'],sticker:'__IMG:number-sticker__'};
const cues=[
 {goal:'order-first',hint:'order-hint',hint2:'order-retry',praise:'order-done'},
 {goal:'order-after-one',hint:'order-hint',hint2:'order-retry',praise:'order-done'},
 {goal:'order-first',hint:'order-hint',hint2:'order-retry',praise:'order-done'}
];
K.ready({title:'数字跳台',sub:'看现在站在几，想想下一块。移过去，再跳上去。'});
const activity = K.gameTemplates.platformHop({levels,art,cues,voiceLead:true});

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
  const boxHeight = 49, gap = 5, edgeGap = 6;
  // Use the actual stock control positions as the side limits for labels and their lines.
  const visibleBounds = selector => [...document.querySelectorAll(selector)]
    .map(control => control.getBoundingClientRect())
    .filter(rect => rect.width > 0 && rect.height > 0);
  const leftControls = visibleBounds('.arc-music, .arc-voice').filter(rect => rect.right <= frame.left);
  const rightControls = visibleBounds('button[data-arc-input]').filter(rect => rect.left >= frame.right);
  const minimumLeft = Math.max(4, ...leftControls.map(rect => rect.right + edgeGap));
  const maximumRight = Math.min(frame.right - 5, ...rightControls.map(rect => rect.left - edgeGap));
  rows.forEach((cards, row) => {
    if (!cards.length) return;
    const ordered = cards.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const boxWidth = Math.min(62, (maximumRight - minimumLeft - (ordered.length - 1) * gap) / ordered.length);
    const span = ordered.length * boxWidth + (ordered.length - 1) * gap;
    const left = Math.max(minimumLeft, Math.min(maximumRight - span, frame.left + (frame.width - span) / 2));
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
  const card = ([x,y,width,id]) => ({value:id === 'start' ? 1 : id,
    x:x+width/2, y:y+21});
  const current = level.platforms.filter(p => p[3] !== 'start' || level.startLabel).map(card);
  const earned = w.i > 0 ? [card(w.checkpoint)] : [];
  paintCompactCards(game, [current, earned], true);
};
K.game(activity);
