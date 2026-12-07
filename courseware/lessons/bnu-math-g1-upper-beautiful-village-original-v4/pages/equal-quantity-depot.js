const title = '同样多的放一起';
const sub = '每个托盘只收同样多的一箱，绕到箱子后面推。';
const group = (count) => 'quantity-' + count;
const item = (x, y, count) => ({x, y, group: group(count), token: 'count-' + count});
const dock = (x, y, count) => ({x, y, group: group(count), sample: 'round-' + count});
const levels = [
  {
    map: ['########', '#.S....#', '#......#', '#......#', '#......#', '########'],
    items: [item(2, 2, 2), item(5, 2, 4)],
    docks: [dock(2, 3, 2), dock(5, 3, 4)],
    step: .28,
  },
  {
    map: ['########', '#...S..#', '#......#', '#.#....#', '#......#', '########'],
    items: [item(3, 2, 6), item(5, 3, 8)],
    docks: [dock(3, 4, 6), dock(6, 3, 8)],
    step: .23,
  },
  {
    map: ['#########', '#..S....#', '#...#...#', '#.......#', '#.......#', '#########'],
    items: [item(2, 2, 5), item(5, 2, 7), item(6, 3, 10)],
    docks: [dock(2, 4, 5), dock(5, 4, 7), dock(7, 3, 10)],
    step: .19,
  },
];
const icons = {
  'count-2': '__IMG:count-2__', 'count-4': '__IMG:count-4__', 'count-5': '__IMG:count-5__',
  'count-6': '__IMG:count-6__', 'count-7': '__IMG:count-7__', 'count-8': '__IMG:count-8__',
  'count-10': '__IMG:count-10__', 'round-2': '__IMG:round-2__', 'round-4': '__IMG:round-4__',
  'round-5': '__IMG:round-5__', 'round-6': '__IMG:round-6__', 'round-7': '__IMG:round-7__',
  'round-8': '__IMG:round-8__', 'round-10': '__IMG:round-10__',
};
const cue = {goal: 'goal', hint: 'hint', hint2: 'retry', praise: 'praise'};
K.ready({title, sub});
const config = {
  levels, cues: levels.map(() => cue), voiceLead: true, art: {icons, backdrop: '__IMG:depot-backdrop__', frames: ['__IMG:depot-walk__', '__IMG:depot-push__'], sticker: '__IMG:village-pair-sticker__'},
};

function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.setAttribute('data-semantic-diagram', 'quantity-number');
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
  const cardWidth = 64;
  const gap = 6;
  for (const [row, cards] of rows.entries()) {
    const start = Math.round(frame.left + (frame.width - cards.length * cardWidth
      - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    for (const [index, card] of cards.entries()) {
      const id = 'village-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      if (picture.getAttribute('src') !== card.src) picture.src = card.src;
  
      const x = start + index * (cardWidth + gap);
      Object.assign(picture.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      context.strokeStyle = '#576a54';
      context.beginPath();
      context.moveTo(x + cardWidth / 2, row === 0 ? top + size : top);
      context.lineTo(boardX, boardY);
      context.stroke();
    }
  }
  for (const picture of rail.querySelectorAll('img')) if (!active.has(picture.id)) picture.remove();
}


function readingRows(world, level) {
  const columns = level.map[0].length;
  const card = (kind, index, src, col, row) => ({
    id: kind + '-' + index, src,
    x: world.ox + (col + .5) * world.s, y: world.oy + (row + .5) * world.s,
  });
  const items = world.state.items.flatMap((position, index) => position < 0 ? [] : [
    card('box', index, icons[level.items[index].token], position % columns, Math.floor(position / columns)),
  ]).sort((first, second) => first.x - second.x || first.y - second.y);
  const trays = level.docks.map(({x, y, sample}, index) => card('tray', index, icons[sample], x, y))
    .sort((first, second) => first.x - second.x || first.y - second.y);
  return [items, trays];
}

const activity = K.gameTemplates.sortingDepot(config);
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, readingRows(world, level));
};
K.game(activity);
