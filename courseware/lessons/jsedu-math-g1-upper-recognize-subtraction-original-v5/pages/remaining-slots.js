const level = (capacity, batches, seconds) => ({capacity,batches,seconds,catchRadius:140,wind:0});
const levels = [
  level([4,1], [[3,1],[1,2],[1,0]], 3.8),
  level([2,4], [[2,2],[3,0],[1,1]], 3.55),
  level([4,3], [[2,0],[3,1],[2,2]], 3.4)
];
const teacherLevel = level([5,1], [[3,1],[2,2],[1,0]], 3.8);
const playerLevel = levels[0];
const config = {
  levels,
  art:{backdrop:'__IMG:game-maze-background__', icons:{fruit:'__IMG:catch-fruit__'}},
  cues: levels.map(() => ({hint:'hint',hint2:'help',praise:'praise'}))
};
K.ready({title:'接完一串，还空几格？', img:config.art.backdrop});
const game = K.gameTemplates.orchardCatch(config);
const drawBoard = game.draw;
const rail = document.querySelector('#slots-reference');
document.body.append(rail);
rail.style.cssText = 'position:fixed;z-index:6;height:33px;pointer-events:none;box-sizing:border-box;background:#fbf8ed;border:1px solid #254153;border-radius:5px;align-items:center;justify-content:space-around;display:none';
const fruit = config.art.icons.fruit;
function group(capacity, filled, id) {
  const row = document.createElement('div');
  row.id = id;
  row.style.cssText = 'height:24px;display:flex;align-items:center;gap:2px;justify-content:center;min-width:40px';
  for (let i = 0; i < capacity; i++) {
    const cell = document.createElement('span');
    cell.style.cssText = 'box-sizing:border-box;width:12px;height:14px;border:1px solid #254153;border-radius:3px;background:#fff9ec;display:grid;place-items:center;flex:none';
    if (i < filled) {
      const image = document.createElement('img');
      image.src = fruit;
      image.alt = '';
      image.width = 10;
      image.height = 10;
      cell.append(image);
    }
    row.append(cell);
  }
  return row;
}
function renderSlots(g) {
  const board = g.canvas.getBoundingClientRect();
  const world = g.data.w, current = g.data.level;
  const visible = world && ['play','between'].includes(g.state);
  rail.hidden = !visible;
  rail.style.display = visible ? 'flex' : 'none';
  if (!visible) return;
  if (board.top >= 36) {
    Object.assign(rail.style, {top:board.top-36+'px',left:board.left+'px',width:board.width+'px'});
  } else {
    // A bare game has no space above the board. The middle of the top
    // strip is clear of the left route, right score, and the basket row.
    const width = board.width * .42;
    Object.assign(rail.style, {
      top: Math.max(0, board.top) + 6 + 'px',
      left: board.left + (board.width - width) / 2 + 'px',
      width: width + 'px'
    });
  }
  const bunch = current.batches[world.index]?.[0] ?? 0;
  const signature = [...current.capacity,...world.fill,bunch].join('|');
  if (rail.dataset.signature === signature) return;
  rail.dataset.signature = signature;
  const active = group(bunch,bunch,'slots-bunch');
  active.style.cssText += ';padding-inline:4px;border-inline:1px solid #254153';
  rail.replaceChildren(group(current.capacity[0],world.fill[0],'slots-left'),active,
                       group(current.capacity[1],world.fill[1],'slots-right'));
}
game.draw = (g, ctx) => {
  drawBoard(g, ctx);
  renderSlots(g);
};
const gameRuntime = K.game(game);
const prepare = K.onState;
K.onState = state => {
  if (state.demo === true) levels[0] = teacherLevel;
  if (state.demo === false) levels[0] = playerLevel;
  prepare(state);
  // The next authored highlight can arrive before the next animation frame.
  renderSlots(gameRuntime);
};
