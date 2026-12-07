const makeLevel = (queue, values, pairs) => ({
  queue,
  targets: values.map((value, i) => ({x: [415, 640, 865][i], value})),
  pairs,
  speed: 510,
  drift: 0,
  targetWidth: 192,
  targetHeight: 128
});
const levels = [
  makeLevel(['story-5-1', 'story-3-2'], [4, 2, 1], [['story-5-1', 4], [ 'story-3-2', 1]]),
  makeLevel(['story-4-3', 'story-3-0'], [0, 1, 3], [['story-4-3', 1 ], [ 'story-3-0', 3]]),
  makeLevel(['story-5-4', 'story-2-2'], [1, 0, 2], [['story-5-4', 1 ], [ 'story-2-2', 0]])
];
const teacherLevel = makeLevel(['story-2-1','story-4-1'], [2, 1, 3], [['story-2-1', 1], ['story-4-1', 3]]);
const playerLevel = levels[0];
const icons = {
  0: '__IMG:result-0__', 1: '__IMG:result-1__', 2: '__IMG:result-2__',
  3: '__IMG:result-3__', 4: '__IMG:result-4__',
  'story-5-1': '__IMG:reference-5-1__',
  'story-3-2': '__IMG:reference-3-2__',
  'story-4-3': '__IMG:reference-4-3__',
  'story-3-0': '__IMG:reference-3-0__',
  'story-5-4': '__IMG:reference-5-4__',
  'story-2-2': '__IMG:reference-2-2__',
  'story-2-1': '__IMG:reference-2-1__',
  'story-4-1': '__IMG:reference-4-1__'
};
const config = {levels, art:{icons, backdrop:'__IMG:game-marbles-background__'},
  cues: levels.map(() => ({hint:'hint',hint2:'help',praise:'praise'}))};
K.ready({title:'发射弹珠，配给剩下的数量', img:config.art.backdrop});
const game = K.gameTemplates.magnetMarbles(config);
const drawBoard = game.draw;
const rail = document.querySelector('#marbles-reference');
document.body.append(rail);
rail.style.cssText = 'position:fixed;z-index:6;height:34px;pointer-events:none;background:#fbf8ed;color:#254153;border:1px solid #254153;border-radius:6px;box-sizing:border-box;display:none;align-items:center;justify-content:space-around';
game.draw = (g, ctx) => {
  drawBoard(g, ctx);
  const board = g.canvas.getBoundingClientRect();
  const world = g.data.w, level = g.data.level;
  const visible = world && board.top >= 36 && ['play', 'between'].includes(g.state);
  rail.hidden = !visible;
  rail.style.display = visible ? 'flex' : 'none';
  if (!visible) return;
  Object.assign(rail.style, {top:board.top-36+'px', left:board.left+'px', width:board.width+'px'});
  const current = level.queue[world.i];
  const signature = [current,...world.targets.map(t => t.used ? 'used' : t.value)].join('|');
  if (rail.dataset.signature === signature) return;
  rail.dataset.signature = signature;
  const story = document.createElement('img');
  story.alt = '';
  story.src = icons[current ?? level.queue.at(-1)];
  story.style.cssText = 'height:30px;width:64px;object-fit:fill';
  const slots = world.targets.map(t => {
    const slot = document.createElement('span');
    slot.textContent = t.used ? '✓' : String(t.value);
    slot.style.cssText = 'width:26px;text-align:center;font-size:20px;font-weight:800';
    return slot;
  });
  rail.replaceChildren(story,...slots);
};
K.game(game);
const prepare = K.onState;
K.onState = state => {
  if (state.demo === true) levels[0] = teacherLevel;
  if (state.demo === false) levels[0] = playerLevel;
  prepare(state);
};
