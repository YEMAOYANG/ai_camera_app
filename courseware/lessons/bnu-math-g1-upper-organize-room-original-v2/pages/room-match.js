const title = '把物品送到同类样品旁';
const sub = '看当前物品是做什么的，瞄准用途相近的一类。';
const levels = [
  {samples:['car','shirt','pencil'],queue:['hat','book'],pairs:[['hat','shirt'],['book','pencil']],speed:392,drift:0},
  {samples:['ball','book','hat'],queue:['car','pencil'],pairs:[['car','ball'],['pencil','book']],speed:421,drift:8},
  {samples:['shirt','car','pencil'],queue:['book','hat','ball'],pairs:[['book','pencil'],['hat','shirt'],['ball','car']],speed:454,drift:14},
].map(({samples,queue,pairs,speed,drift})=>({targets:samples.map((value,i)=>({x:350+i*280,value})),queue,pairs,speed,drift,targetWidth:156,targetHeight:108}));
const icons={'book':'__IMG:book__','pencil':'__IMG:pencil__','shirt':'__IMG:shirt__','hat':'__IMG:hat__','ball':'__IMG:ball__','car':'__IMG:car__'};
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
const config = {levels,cues:levels.map(()=>cue),voiceLead:true,art:{icons, backdrop:"__IMG:match-backdrop__", frames:["__IMG:match-marble__"], sticker:"__IMG:room-reward__"}};

function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.setAttribute('data-semantic-diagram', 'classify-projection');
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
      const id = 'organize-room-rail-' + card.id;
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
