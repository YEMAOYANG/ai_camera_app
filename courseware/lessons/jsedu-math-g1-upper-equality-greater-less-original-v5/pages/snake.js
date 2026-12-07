const config = {
  levels: [
    {start: 2, seconds: .84, display: 'dots', rounds: [
      {relation: 'gt', foods: [[5, 3, 3], [7, 3, 1]]},
      {relation: 'gt', foods: [[5, 2, 4], [3, 2, 2]]}
    ]},
    {start: 4, seconds: .75, display: 'dots', walls: [[6, 3]], rounds: [
      {relation: 'lt', foods: [[7, 3, 2], [3, 3, 4], [2, 2, 5]]},
      {relation: 'lt', foods: [[3, 2, 1], [5, 2, 4], [8, 3, 3]]}
    ]},
    {start: 3, seconds: .66, display: 'dots', walls: [[4, 2], [6, 3]], rounds: [
      {relation: 'eq', foods: [[5, 3, 3], [3, 3, 2], [8, 2, 5]]},
      {relation: 'eq', foods: [[7, 2, 3], [2, 3, 0], [5, 1, 4]]},
      {relation: 'eq', foods: [[6, 2, 3], [3, 3, 4], [2, 2, 5]]}
    ]}
  ],
  art: {backdrop: '__IMG:snake-stage__', frames: ['__IMG:snake-frame__'], sticker: '__IMG:snake-reward__'},
  voiceLead: false,
  cues: Array.from({length: 3}, (_, i) => ({goal: ['more', 'less', 'same'][i], hint: 'hint', hint2: 'help', praise: 'praise'}))
};
const sprites = ['__IMG:quantity-0__', '__IMG:quantity-1__', '__IMG:quantity-2__',
  '__IMG:quantity-3__', '__IMG:quantity-4__', '__IMG:quantity-5__'];
const marks = {gt: '__IMG:gt__', lt: '__IMG:lt__', eq: '__IMG:eq__'};
K.ready({title: '带小蛇沿路比一比', img: config.art.backdrop});
const engine = K.gameTemplates.compareSnake(config);
const stockDraw = engine.draw;
const guide = document.querySelector('#compare-guide');
document.body.append(guide);
guide.style.cssText = 'position:fixed;z-index:6;pointer-events:none;height:32px;gap:5px;justify-content:center;align-items:center;background:#fff4da;border:1px solid #183938;border-radius:5px';
engine.draw = (game, context) => {
  stockDraw(game, context);
  const board = game.canvas.getBoundingClientRect();
  const world = game.data.w;
  const round = world?.model.rounds[world.round];
  const shown = Boolean(world && board.top >= 34 && ['play', 'between'].includes(game.state));
  guide.hidden = !shown;
  guide.style.display = shown ? 'flex' : 'none';
  if (!shown) return;
  Object.assign(guide.style, {left: board.left + 'px', top: board.top - 34 + 'px', width: board.width + 'px'});
  const foods = [...(round?.foods.entries() || [])].sort(([a], [b]) => a % 10 - b % 10);
  const entries = [world.ref, round?.relation, ...foods.map(([, value]) => value)];
  const signature = entries.join('|');
  if (guide.dataset.signature === signature) return;
  guide.dataset.signature = signature;
  guide.replaceChildren(...entries.filter(value => value !== undefined).map((value, index) => {
    if (index === 1 && Object.hasOwn(marks, value)) {
      const image = new Image(25, 29);
      image.alt = '';
      image.style.objectFit = 'contain';
      image.src = marks[value];
      return image;
    }
    const counter = document.createElement('span');
    counter.style.cssText = 'width:42px;height:26px;display:flex;flex-wrap:wrap;align-content:center;justify-content:center;gap:2px;padding:2px;border:1px solid #183938;border-radius:4px;box-sizing:border-box';
    if (index === 0) counter.style.borderWidth = '2px';
    for (let i = 0; i < value; i++) {
      const dot = document.createElement('i');
      dot.style.cssText = 'width:7px;height:7px;background:#2b727c;border-radius:50%';
      counter.append(dot);
    }
    return counter;
  }));
};
K.game(engine);
