const art = {
  backdrop:'__IMG:studio__',sticker:'__IMG:gold-leaves__',
  frames:['__IMG:play-rover__','__IMG:play-rover-active__'],
  icons:{
    tears:'__IMG:tears__',seedling:'__IMG:seedling-bed__',tilt:'__IMG:tilted-frame__',
    dust:'__IMG:dust-beam__',sharp:'__IMG:tip-cone__',forest:'__IMG:forest-view__'
  }
};
const levels = [
  {rounds:[{target:'tears',cards:['tears','tilt']},{target:'tilt',cards:['tears','tilt']}],
    drift:18,pace:.64,tolerance:62},
  {rounds:[{target:'seedling',cards:['seedling','sharp','tilt']},{target:'dust',cards:['sharp','dust','seedling']}],
    drift:30,pace:1.04,tolerance:56},
  {rounds:[{target:'sharp',cards:['sharp','tilt','dust']},{target:'forest',cards:['tilt','forest','seedling']},
    {target:'tears',cards:['dust','sharp','tears']}],
    drift:46,pace:1.45,tolerance:48}
];
const cues = levels.map(level => {
  const steps = level.rounds.map(round=>'guess-'+round.target);
  return {goal:steps[0],steps,hint:'guess-hint',hint2:'guess-more',praise:'guess-praise'};
});
K.ready({title:'用泡泡给字找到图',sub:'先听字，再用左右键移动小艇，最后对准图发射。'});
const activity=K.gameTemplates.wordBubbles({art,levels,cues,voiceLead:true,stepVoiceLead:true,doneText:'这些字在生活里有了图。'});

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
  const round = level.rounds[w.round];
  const cards = (round?.cards ?? []).map((key, i) => {
    const count = round.cards.length;
    const gap = count === 2 ? 310 : 238;
    const position = 640 + (i - (count - 1) / 2) * gap + Math.sin(w.t * level.pace + i * 1.48 + w.round * .9) * level.drift;
    return {id: key, src: art.icons[key], x: position, y: 250};
  });
  const result = w.caught ? [{id: 'earned', src: art.icons[w.caught.token], x: w.caught.x, y: round ? 357 : 250, earned: true}] : [];
  compactPictureRail(game, [cards, result]);
};
K.game(activity);
