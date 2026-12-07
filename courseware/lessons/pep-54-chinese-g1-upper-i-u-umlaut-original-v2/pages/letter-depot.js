const config = {
  title: '把同家的字母运回站',
  sub: '看字身和没变的点，从卡片背后推。',
  voiceLead: true,
  art: {
    backdrop: '__IMG:game-backdrop__',
    sticker: '__IMG:game-sticker__',
    frames: ['__IMG:rover-neutral__', '__IMG:rover-move__'],
    icons: {
      u: '__IMG:g-u__', i: '__IMG:g-i__', umlaut: '__IMG:g-umlaut__',
      u2: '__IMG:g-u2__', u3: '__IMG:g-u3__', u4: '__IMG:g-u4__',
      umlaut2: '__IMG:g-umlaut2__', umlaut3: '__IMG:g-umlaut3__',
      umlaut4: '__IMG:g-umlaut4__', i2: '__IMG:g-i2__',
    },
  },
  levels: [
    {
      map: ['########', '#......#', '#.S....#', '#......#', '########'],
      step: 0.30,
      items: [
        {x:3,y:2,token:'u3',group:'u'}, {x:3,y:3,token:'umlaut3',group:'umlaut'},
      ],
      docks: [
        {x:5,y:2,sample:'u',group:'u'}, {x:5,y:3,sample:'umlaut',group:'umlaut'},
      ],
    },
    {
      map: ['#########', '#.......#', '#.......#', '#.S.....#', '#.......#', '#########'],
      step: 0.25,
      items: [
        {x:4,y:2,token:'umlaut2',group:'umlaut'}, {x:3,y:3,token:'i2',group:'i'},
        {x:4,y:4,token:'u2',group:'u'},
      ],
      docks: [
        {x:6,y:2,sample:'umlaut',group:'umlaut'}, {x:6,y:3,sample:'i',group:'i'},
        {x:7,y:4,sample:'u',group:'u'},
      ],
    },
    {
      map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
      step: 0.20,
      items: [
        {x:4,y:3,token:'u4',group:'u'}, {x:7,y:4,token:'u2',group:'u'},
        {x:4,y:2,token:'i2',group:'i'}, {x:4,y:5,token:'umlaut4',group:'umlaut'},
      ],
      docks: [
        {x:7,y:3,sample:'u',group:'u'}, {x:8,y:4,sample:'u',group:'u'},
        {x:8,y:2,sample:'i',group:'i'}, {x:7,y:5,sample:'umlaut',group:'umlaut'},
      ],
    },
  ],
};
config.cues = ['goal-one', 'goal-two', 'goal-three'].map(goal => ({
  goal, hint: 'sort-hint', hint2: 'sort-help', praise: 'sort-praise',
}));

K.ready({title: config.title, sub: config.sub});
// The stock game owns input and scoring. These visual cards project its
// current model onto the space above and below the compact board.
function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.append(document.createElement('canvas'));
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const visible = width <= 640 && height <= 360 && frame.width > 160
    && (game.state === 'play' || game.state === 'between');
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
    const top = row === 0 ? 2 : height - size - 2;
    for (const [index, card] of cards.entries()) {
      const id = 'iuu-rail-' + card.id;
      active.add(id);
      let picture = document.getElementById(id);
      if (!picture) {
        picture = document.createElement('img');
        picture.id = id;
        picture.alt = '';
        rail.append(picture);
      }
      if (picture.getAttribute('src') !== card.src) picture.src = card.src;
      picture.classList.toggle('earned', Boolean(card.earned));
      const x = start + index * (size + gap);
      Object.assign(picture.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      context.strokeStyle = card.earned ? '#155f45' : '#576a54';
      context.beginPath();
      context.moveTo(x + size / 2, row === 0 ? top + size : top);
      context.lineTo(boardX, boardY);
      context.stroke();
    }
  }
  for (const picture of rail.querySelectorAll('img')) if (!active.has(picture.id)) picture.remove();
}
const activity = K.gameTemplates.sortingDepot(config);
function depotRailRows(config, world, level) {
  const cols = level.map[0].length;
  function cell(id, icon, position, earned) {
    const cellNumber = position >= 0 ? position : -1 - position;
    return {id, src: config.art.icons[icon], x: world.ox + (cellNumber % cols + .5) * world.s,
      y: world.oy + (Math.floor(cellNumber / cols) + .5) * world.s, earned};
  }
  const items = level.items.map((item, index) =>
    cell('item-' + index, item.token, world.state.items[index], world.state.items[index] < 0));
  const docks = level.docks.map((dock, index) => {
    const position = dock.y * cols + dock.x;
    return cell('dock-' + index, dock.sample, position, world.state.items.includes(-1 - position));
  });
  return [items, docks];
}
const drawBoard = activity.draw;
activity.draw = (game, canvas) => {
  drawBoard(game, canvas);
  const {w: world, level} = game.data;
  if (world && level) compactReadingRail(game, depotRailRows(config, world, level));
};
K.game(activity);
