const title = '把物品推回同类柜';
const sub = '先看柜上样品的用途，再绕到物品后面推。';
const item = (x,y,token,group)=>({x,y,token,group});
const dock = (x,y,sample,group)=>({x,y,sample,group});
const levels = [
  {map:['########','#......#','#....S.#','#......#','#......#','########'],
   items:[item(5,3,'book','school'),item(2,3,'hat','wear')],
   docks:[dock(5,4,'pencil','school'),dock(2,4,'shirt','wear')],step:.28},
  {map:['########','#..S...#','#......#','#...#..#','#......#','########'],
   items:[item(2,2,'car','play'),item(5,3,'shirt','wear')],
   docks:[dock(2,4,'ball','play'),dock(5,4,'hat','wear')],step:.24},
  {map:['#########','#..S....#','#.....#.#','#.......#','#.......#','#########'],
   items:[item(2,2,'hat','wear'),item(4,2,'pencil','school'),item(6,3,'ball','play')],
   docks:[dock(2,4,'shirt','wear'),dock(4,4,'book','school'),dock(7,3,'car','play')],step:.20},
];
const icons={'book':'__IMG:book__','pencil':'__IMG:pencil__','shirt':'__IMG:shirt__','hat':'__IMG:hat__','ball':'__IMG:ball__','car':'__IMG:car__'};
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
const config = {levels,cues:levels.map(()=>cue),voiceLead:true,art:{icons, backdrop:"__IMG:closet-backdrop__", frames:["__IMG:closet-walk__", "__IMG:closet-push__"], sticker:"__IMG:room-reward__"}};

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
  const cardWidth = 64;
  const gap = 6;
  for (const [row, cards] of rows.entries()) {
    const start = Math.round(frame.left + (frame.width - cards.length * cardWidth
      - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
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
    card('box', index, config.art.icons[level.items[index].token], position % columns, Math.floor(position / columns)),
  ]).sort((first, second) => first.x - second.x || first.y - second.y);
  const trays = level.docks.map(({x, y, sample}, index) => card('tray', index, config.art.icons[sample], x, y))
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
