const level = (map, route, start) => ({map, route, start, listenOnly:true, step:.36});
const levels = [
  level(['########','##E...##','##123S##','##....##','########'], ['3','2','1'], 4),
  level(['########','#E....##','#0123S##','#.....##','########'], ['3','2','1','0'], 4),
  level(['########','#E.....#','#1234S.#','#......#','########'], ['4','3','2','1'], 5)
];
const teacherLevel = level(['########','##E...##','##.12S##','##....##','########'], ['2','1'],3);
const playerLevel = levels[0];
const config = {levels, art:{backdrop:'__IMG:game-maze-background__', icons:{0:'__IMG:maze-digit-0__',1:'__IMG:maze-digit-1__',2:'__IMG:maze-digit-2__',3:'__IMG:maze-digit-3__',4:'__IMG:maze-digit-4__',5:'__IMG:maze-digit-5__'}},
  cues:levels.map(() => ({hint:'hint',hint2:'help',praise:'praise'}))};
K.ready({title:'走进迷宫，从起点逐格倒数',img:config.art.backdrop});
const game = K.gameTemplates.bubbleMaze(config);
const drawBoard = game.draw;
const rail = document.querySelector('#maze-reference');
document.body.append(rail);
rail.style.cssText = 'position:fixed;z-index:6;height:32px;pointer-events:none;background:#fbf8ed;color:#254153;border:1px solid #254153;border-radius:6px;box-sizing:border-box;font-weight:800;align-items:center;justify-content:space-around;display:none';
game.draw = (g, ctx) => {
  drawBoard(g, ctx);
  const board = g.canvas.getBoundingClientRect();
  const world = g.data.w, level = g.data.level;
  const visible = world && board.top >= 34 && ['play', 'between'].includes(g.state);
  rail.hidden = !visible;
  rail.style.display = visible ? 'flex' : 'none';
  if (!visible) return;
  Object.assign(rail.style, {top:board.top-34+'px', left:board.left+'px', width:board.width+'px'});
  const trail = [level.start, ...level.route.slice(0, Math.min(world.i,level.route.length))];
  const values = [0,1,2,3,4,5];
  rail.replaceChildren(...values.map(n => {
    const span = document.createElement('span');
    span.textContent = String(n);
    span.style.cssText = 'min-width:22px;text-align:center;font-size:20px';
    if (n === Number(trail.at(-1))) span.style.borderBottom = '3px solid #116c64';
    return span;
  }));
};
K.game(game);
const prepare = K.onState;
K.onState = state => {
  if (state.demo === true) levels[0] = teacherLevel;
  if (state.demo === false) levels[0] = playerLevel;
  prepare(state);
};
