const title = '把鱼盒送到数字牌';
const sub = '数清盒里的鱼，再把弹珠送到对应数字。';
const levels = [
  { order:[0, 1, 2], queue:[1, 0], speed:410, drift:0 },
  { order:[2, 0, 3], queue:[0, 3], speed:435, drift:8 },
  { order:[1, 3, 0, 2], queue:[3, 0, 2], speed:454, drift:14 },
].map(({order, queue, speed, drift}) => ({
  targets:order.map((n,i)=>({x:order.length===4?350+190*i:380+260*i,value:'digit-'+n})),
  queue:queue.map(n=>'bowl-'+n), pairs:order.map(n=>['bowl-'+n,'digit-'+n]),
  targetWidth:154, targetHeight:112, speed, drift,
}));
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
const config = {levels,cues:levels.map(()=>cue),voiceLead:true,art:{backdrop: "__IMG:match-pond-backdrop__", frames: ["__IMG:match-bobber__"], sticker:"__IMG:pond-reward__", icons:{
  'bowl-0':'__IMG:bowl-0__','bowl-1':'__IMG:bowl-1__','bowl-2':'__IMG:bowl-2__','bowl-3':'__IMG:bowl-3__',
  'digit-0':'__IMG:digit-0__','digit-1':'__IMG:digit-1__','digit-2':'__IMG:digit-2__','digit-3':'__IMG:digit-3__',
}}};

function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.setAttribute('data-semantic-diagram', 'zero-count');
    rail.append(document.createElement('canvas'));
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const visible = width <= 640 && height <= 360 && frame.width > 160
    && game.state === 'play';
  rail.hidden = !visible;
  if (!visible) return;

  const wire = rail.firstElementChild;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width;
    wire.height = height;
  }
  const context = wire.getContext('2d');
  context.clearRect(0, 0, width, height);
  const active = new Set();
  const size = 48;
  const gap = 6;
  for (const [row, cards] of rows.entries()) {
    const start = Math.round(frame.left + (frame.width - cards.length * size
      - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - 54;
    for (const [index, card] of cards.entries()) {
      const id = 'kitten-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      if (picture.getAttribute('src') !== card.src) picture.src = card.src;
      picture.classList.toggle('quantity-token', row === 1);
      const x = start + index * (size + gap);
      Object.assign(picture.style, {left: (row === 0 ? x : x - 16) + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      context.strokeStyle = '#576a54';
      context.beginPath();
      context.moveTo(x + size / 2, row === 0 ? top + size : top);
      context.lineTo(boardX, boardY);
      context.stroke();
    }
  }
  for (const picture of rail.querySelectorAll('img')) if (!active.has(picture.id)) picture.remove();
}

function readingRows(world, level) {
  const options = world.targets.filter(target => !target.used).map(target => ({
    id: target.value, src: config.art.icons[target.value],
    x: target.x + Math.sin(world.time * 2.4 + target.x * .019) * level.drift, y: 229,
  }));
  const symbol = level.queue[world.i];
  const token = symbol && world.delay <= 0 ? [{
    id: 'quantity', src: config.art.icons[symbol], x: world.x, y: world.y,
  }] : [];
  return [options, token];
}

const activity = K.gameTemplates.magnetMarbles(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
