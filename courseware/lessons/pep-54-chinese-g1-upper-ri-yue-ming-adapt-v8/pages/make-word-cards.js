const icons = {
  sun:'__IMG:tile-sun__',moon:'__IMG:tile-moon__',bright:'__IMG:tile-bright__',
  field:'__IMG:tile-field__',force:'__IMG:tile-force__',man:'__IMG:tile-man__',
  person:'__IMG:tile-person__',follow:'__IMG:tile-follow__',
  small:'__IMG:tile-small__',big:'__IMG:tile-big__',sharp:'__IMG:tile-sharp__',
  soil:'__IMG:tile-soil__',dust:'__IMG:tile-dust__',tree:'__IMG:tile-tree__',grove:'__IMG:tile-grove__'
};
const art = {backdrop:'__IMG:studio__',sticker:'__IMG:paired-hands__',icons};
const levels = [
  {board:[[null,null,null,null],['sun',null,'moon',null],[null,null,null,null],[null,null,null,null]],
    pairs:[['sun','moon','bright']],targets:['bright'],seconds:.36},
  {board:[['sun',null,'field','moon'],[null,null,null,null],['force',null,'person','person'],[null,null,null,null]],
    walls:[5],pairs:[['sun','moon','bright'],['field','force','man'],['person','person','follow']],
    targets:['bright','man','follow'],seconds:.28},
  {board:[['sun','soil',null,'big'],[null,null,'tree',null],['small',null,'moon',null],[null,'tree','small',null]],
    walls:[5,11],pairs:[['small','big','sharp'],['sun','moon','bright'],['tree','tree','grove'],['small','soil','dust']],
    targets:['sharp','bright','grove','dust'],seconds:.22}
];
const cues = ['words-first','words-second','words-third'].map(goal =>
  ({goal,hint:'words-hint',hint2:'words-more',praise:'words-yes'}));
K.ready({title:'推卡片拼出新字',sub:'看部件，按箭头沿格子一起滑，把能合成新字的两片碰在一起。'});
const activity=K.gameTemplates.slideMerge({art,levels,cues,voiceLead:true,doneText:'字片变成了完整的汉字。'});

// Student view magnifies exact live figures without changing the game mechanic.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#sun-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'sun-compact-pictures';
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
      const id = 'sun-rail-' + card.id;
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
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const figures = [];
  w.board.forEach((key, index) => {
    if (key === null) return;
    figures.push({id:'tile-'+index,src:icons[key],x:362+(index%4)*104,y:172+Math.floor(index/4)*104});
  });
  level.targets.forEach((key, index) => {
    if (figures.length >= 8) return;
    figures.push({id:'shelf-'+index,src:icons[key],x:872+(index%2)*120,
      y:230+Math.floor(index/2)*94,earned:w.remaining[index]===null});
  });
  compactPictureRail(game,[figures.slice(0,4),figures.slice(4)]);
};
K.game(activity);
