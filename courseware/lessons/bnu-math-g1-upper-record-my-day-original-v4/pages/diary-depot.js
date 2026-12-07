const item = (x,y,token,group) => ({x,y,token,group});
const dock = (x,y,sample,group) => ({x,y,sample,group});
const levels = [
  {map:['########','#......#','#..S...#','#......#','#......#','########'],
   items:[item(3,3,'event-breakfast','seven'),item(5,3,'event-reading','nine')],
   docks:[dock(3,4,'seven','seven'),dock(5,4,'nine','nine')],step:.30},
  {map:['########','#......#','#..S...#','#......#','#......#','########'],
   items:[item(2,3,'event-watering','four-half'),item(5,3,'event-music','eight-half')],
   docks:[dock(5,4,'four-half','four-half'),dock(2,4,'eight-half','eight-half')],step:.26},
  {map:['#########','#.......#','#...S...#','#.......#','#.......#','#########'],
   items:[item(2,2,'event-snack','five'),item(4,3,'event-phone','five-half'),item(6,2,'event-reading','nine')],
   docks:[dock(2,4,'five','five'),dock(4,4,'five-half','five-half'),dock(6,4,'nine','nine')],step:.24}
];
const icons = {
  'event-breakfast':'__IMG:event-breakfast__','event-reading':'__IMG:event-reading__',
  'event-watering':'__IMG:event-watering__','event-music':'__IMG:event-music__',
  'event-snack':'__IMG:event-snack__','event-phone':'__IMG:event-phone__',
  seven:'__IMG:seven__',nine:'__IMG:nine__',five:'__IMG:five__',
  'four-half':'__IMG:four-half__','eight-half':'__IMG:eight-half__','five-half':'__IMG:five-half__'
};
const cues = levels.map(() => ({goal:'goal',hint:'hint',hint2:'retry',praise:'praise'}));
K.ready({title:'把活动送到对应时刻',sub:'读活动卡，再推给表示同一时刻的钟面。'});
const activity = K.gameTemplates.sortingDepot({levels,art:{icons,backdrop:'__IMG:workroom__'},cues,voiceLead:true});

// Extract identical visible cards from the stock game's current state. This rail adds no hit targets.
function projectReadingRail(game, rows) {
  let rail = document.getElementById('day-reading-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.id = 'day-reading-rail';
    rail.setAttribute('aria-hidden','true');
    rail.append(document.createElement('canvas'));
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = innerWidth, height = innerHeight;
  rail.hidden = width > 640 || height > 360 || frame.width < 160 ||
    !['play','between'].includes(game.state);
  if (rail.hidden) return;
  const board = rail.firstElementChild;
  if (board.width !== width || board.height !== height) {
    board.width = width;
    board.height = height;
  }
  const ink = board.getContext('2d');
  ink.clearRect(0,0,width,height);
  ink.strokeStyle = '#4d6659';
  const active = new Set();
  const size = 63, gap = 6;
  rows.forEach((cards,row) => {
    const sorted = cards.slice().sort((a,b) => a.x-b.x || a.y-b.y);
    const rowWidth = sorted.length*size + (sorted.length-1)*gap;
    const left = Math.max(3,Math.min(width-rowWidth-3,Math.round(frame.left+(frame.width-rowWidth)/2)));
    const top = row === 0 ? 2 : height-size-2;
    sorted.forEach(({id,src,x,y},index) => {
      const imageId = 'read-'+id;
      active.add(imageId);
      let image = document.getElementById(imageId);
      if (!image) {
        image = document.createElement('img');
        image.id = imageId;
        image.alt = '';
        rail.append(image);
      }
      if (image.getAttribute('src') !== src) image.src = src;
      const offset = left+index*(size+gap);
      image.style.left = offset+'px';
      image.style.top = top+'px';
      ink.beginPath();
      ink.moveTo(offset+size/2, row === 0 ? top+size : top);
      ink.lineTo(frame.left+x*frame.width/1280, frame.top+y*frame.height/720);
      ink.stroke();
    });
  });
  for (const im of rail.querySelectorAll('img')) if (!active.has(im.id)) im.remove();
}

const drawStock = activity.draw;
activity.draw = (game, context) => {
  drawStock(game, context);
  const {w,level} = game.data;
  if (!w || !level) return;
  const columns = level.map[0].length;
  const point = (id,src,x,y) => ({id,src,x:w.ox+(x+.5)*w.s,y:w.oy+(y+.5)*w.s});
  const items = w.state.items.map((cell,index) => {
    const destination = (value) => value < 0 ? -1-value : value;
    const position = destination(cell), previous = destination(w.old.items[index]);
    const progress = 1-Math.max(0,1-(game.t-w.slideStart)/.15)**3;
    const x = previous%columns + (position%columns-previous%columns)*progress;
    const y0 = Math.floor(previous/columns), y1 = Math.floor(position/columns);
    return point('event-'+index,icons[level.items[index].token],x,y0+(y1-y0)*progress);
  });
  const docks = level.docks.map(({sample,x,y},index) => point('dock-'+index,icons[sample],x,y));
  projectReadingRail(game,[docks,items]);
};
K.game(activity);
