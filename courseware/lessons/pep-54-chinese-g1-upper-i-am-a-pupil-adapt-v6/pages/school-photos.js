const learn = (x, y, token) => ({x, y, token, group: 'learn'});
const work = (x, y, token) => ({x, y, token, group: 'work'});
const dock = (x, y, group) => ({x, y, group, sample: group === 'learn' ? 'study' : 'work'});
const config = {
  title: '把校园画牌推到合适的托盘',
  sub: '从画牌背后推，看看孩子是在学本领还是为大家做事。',
  art: {
    backdrop: '__IMG:school-sort-backdrop__',
    sticker: '__IMG:school-sticker__',
    frames: ['__IMG:school-rover__', '__IMG:school-rover-move__'],
    icons: {
      model: '__IMG:learn-making-model__', leaf: '__IMG:learn-leaf-prints__',
      read: '__IMG:school-garden-read__', wipe: '__IMG:wipe-desk__',
      water: '__IMG:water-class-plant__', sweep: '__IMG:school-sweep__',
      wash: '__IMG:water-class-plant__', study: '__IMG:school-lesson-dock__',
      work: '__IMG:school-work-dock__'
    }
  },
  levels: [
    {map: ['########', '#......#', '#.S....#', '#......#', '########'], step: .33,
      items: [learn(3, 2, 'model'), work(3, 3, 'wipe')],
      docks: [dock(5, 2, 'learn'), dock(5, 3, 'work')]},
    {map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'], step: .27,
      items: [learn(4, 2, 'leaf'), work(4, 4, 'water'), learn(3, 3, 'read')],
      docks: [dock(6, 2, 'learn'), dock(7, 4, 'work'), dock(6, 3, 'learn')]},
    {map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'], step: .23,
      items: [learn(4, 3, 'leaf'), learn(7, 4, 'read'), work(4, 2, 'sweep'), work(4, 5, 'wash')],
      docks: [dock(7, 3, 'learn'), dock(8, 4, 'learn'), dock(8, 2, 'work'), dock(7, 5, 'work')]}
  ],
  cues: Array.from({length: 3}, () => ({
    goal: 'sort-goal', hint: 'sort-hint', hint2: 'sort-help', praise: 'sort-praise'
  }))
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.sortingDepot(config);
const originalSetup = activity.setup;
activity.setup = game => {
  originalSetup(game);
  game.follow('#pupil-learning-dock', () => {
    const {w, level} = game.data;
    const firstLearningDock = level?.docks.find(item => item.group === 'learn');
    if (!w || !firstLearningDock) return null;
    return {x: w.ox + firstLearningDock.x * w.s, y: w.oy + firstLearningDock.y * w.s, w: w.s, h: w.s};
  });
};
// The same card and the same board location are projected from the active
// classical game state. This visual layer has no input or scoring handlers.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#pupil-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'pupil-compact-pictures';
    view.setAttribute('aria-hidden', 'true');
    view.innerHTML = '<canvas></canvas>';
    document.body.append(view);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width > 160 &&
    (game.state === 'play' || game.state === 'between');
  view.hidden = !show;
  if (!show) return;
  const size = 48, gap = 7;
  const wire = view.firstElementChild;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width;
    wire.height = height;
  }
  const brush = wire.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const active = new Set();
  rows.forEach((cards, row) => {
    const left = Math.round(frame.left + (frame.width - cards.length * size - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'pupil-rail-' + card.id;
      active.add(id);
      let node = document.getElementById(id);
      if (!node) {
        node = document.createElement('img');
        node.id = id;
        node.alt = '';
        view.append(node);
      }
      if (node.getAttribute('src') !== card.src) node.src = card.src;
      node.classList.toggle('earned', !!card.earned);
      const x = left + index * (size + gap);
      Object.assign(node.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      brush.strokeStyle = card.earned ? '#115746' : '#586d5a';
      brush.lineWidth = 1;
      brush.beginPath();
      brush.moveTo(x + size / 2, row === 0 ? top + size : top);
      brush.lineTo(boardX, boardY);
      brush.stroke();
    });
  });
  for (const node of view.querySelectorAll('img')) if (!active.has(node.id)) node.remove();
}
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w, level} = game.data;
  if (!w || !level) return;
  const columns = level.map[0].length;
  function cell(id, icon, position, earned) {
    const p = position >= 0 ? position : -1 - position;
    return {id, src: config.art.icons[icon], x: w.ox + (p % columns + .5) * w.s,
      y: w.oy + (Math.floor(p / columns) + .5) * w.s, earned};
  }
  const items = level.items.map((item, index) =>
    cell('item-' + index, item.token, w.state.items[index], w.state.items[index] < 0));
  const docks = level.docks.map((dock, index) => {
    const position = dock.y * columns + dock.x;
    return cell('dock-' + index, dock.sample, position, w.state.items.includes(-1 - position));
  });
  compactPictureRail(game, [items, docks]);
};
K.game(activity);
