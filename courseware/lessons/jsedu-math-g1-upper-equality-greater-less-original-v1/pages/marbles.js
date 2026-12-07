const pairs = [['p33','eq'], ['p31','gt'], ['p13','lt'], ['p02','lt'], ['p44','eq'], ['p42','gt']];
const shape = (x, value) => ({x, value});
const config = {
  levels: [
    {queue: ['p33','p31'], targets: [shape(417,'eq'),shape(640,'lt'),shape(863,'gt')], speed: 395, drift: 0},
    {queue: ['p02','p44'], targets: [shape(417,'gt'),shape(640,'eq'),shape(863,'lt')], speed: 460, drift: 9},
    {queue: ['p42','p13','p44'], targets: [shape(417,'lt'),shape(640,'gt'),shape(863,'eq')], speed: 530, drift: 17}
  ].map(level => ({...level,pairs,targetWidth:172,targetHeight:118,symbol:'↔'})),
  art: {
    backdrop: '__IMG:marble-stage__', frames: ['__IMG:marble-frame__'], sticker: '__IMG:marble-reward__',
    icons: {p33:'__IMG:pair-3-3__', p31:'__IMG:pair-3-1__', p13:'__IMG:pair-1-3__',
      p02:'__IMG:pair-0-2__', p44:'__IMG:pair-4-4__', p42:'__IMG:pair-4-2__',
      gt:'__IMG:gt__',lt:'__IMG:lt__',eq:'__IMG:eq__'}
  },
  cues: Array.from({length: 3}, () => ({goal:'goal',hint:'hint',hint2:'help',praise:'praise'}))
};
K.ready({title: '把关系发到正确的靶', img: config.art.backdrop});
const engine = K.gameTemplates.magnetMarbles(config);
const stockDraw = engine.draw;
const guide = document.querySelector('#relation-guide');
document.body.append(guide);
guide.style.cssText = 'position:fixed;z-index:6;pointer-events:none;height:47px;gap:6px;justify-content:center;align-items:center;background:#fff4da;border:1px solid #183938;border-radius:5px';
engine.draw = (game, context) => {
  stockDraw(game, context);
  const board = game.canvas.getBoundingClientRect();
  const world = game.data.w;
  const shown = Boolean(world && board.top >= 47 && ['play', 'between'].includes(game.state));
  guide.hidden = !shown;
  guide.style.display = shown ? 'flex' : 'none';
  if (!shown) return;
  Object.assign(guide.style, {left: board.left + 'px', top: board.top - 47 + 'px', width: board.width + 'px'});
  const shot = game.data.level.queue[world.i];
  const entries = [shot, ...world.targets.filter(target => !target.used).map(target => target.value)];
  const signature = entries.join('|');
  if (guide.dataset.signature === signature) return;
  guide.dataset.signature = signature;
  guide.replaceChildren(...entries.filter(Boolean).map((key, index) => {
    const image = new Image(shot && index === 0 ? 77 : 38, 42);
    image.alt = '';
    image.src = config.art.icons[key];
    return image;
  }));
};
K.game(engine);
