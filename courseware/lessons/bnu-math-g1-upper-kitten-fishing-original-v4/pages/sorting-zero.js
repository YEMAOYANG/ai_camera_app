const title='把空鱼盒分出来';
const sub='绕到鱼盒后面，按有没有鱼送到对应的托盘。';
const group = n => n === 0 ? 'empty' : 'fish';
const box = (x,y,n)=>({x,y,token:'bowl-'+n,group:group(n)});
const tray = (x,y,n)=>({x,y,sample:'tray-'+n,group:group(n)});
const levels=[
  {map:['########','#......#','#..S...#','#......#','#......#','########'],
   items:[box(3,3,1),box(5,3,0)],docks:[tray(3,4,2),tray(5,4,0)],step:.28},
  {map:['########','#....S.#','#......#','#..#...#','#......#','########'],
   items:[box(2,2,0),box(5,4,3)],docks:[tray(2,4,0),tray(6,4,1)],step:.23},
  {map:['#########','#...S...#','#....#..#','#.......#','#.......#','#########'],
   items:[box(2,2,2),box(4,2,1),box(6,3,0)],docks:[tray(2,4,1),tray(4,4,3),tray(7,3,0)],step:.19},
];
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
const config = {levels,cues:levels.map(()=>cue),voiceLead:true,art:{backdrop: "__IMG:sort-dock-backdrop__", frames: ["__IMG:sort-kitten-idle__", "__IMG:sort-kitten-push__"], sticker:"__IMG:pond-reward__", icons:{
  'bowl-0':'__IMG:bowl-0__','bowl-1':'__IMG:bowl-1__','bowl-2':'__IMG:bowl-2__','bowl-3':'__IMG:bowl-3__',
  'tray-0':'__IMG:tray-0__','tray-1':'__IMG:tray-1__','tray-2':'__IMG:tray-2__','tray-3':'__IMG:tray-3__',
}}};

function compactReadingRail(game, rows) {
  let rail = document.querySelector('.phonics-compact-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'phonics-compact-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.setAttribute('data-semantic-diagram', 'zero-count');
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
      const id = 'kitten-rail-' + card.id;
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
