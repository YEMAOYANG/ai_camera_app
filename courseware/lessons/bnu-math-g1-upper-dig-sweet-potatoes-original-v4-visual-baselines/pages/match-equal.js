K.ready({title: '瞄准一样多的点阵', sub: '把弹珠的两组点合起来数，瞄准总数一样多的靶。'});
const cue = {goal:'goal', hint:'hint', hint2:'retry', praise:'praise'};
const sets = [
  {chip:'split-2-2', match:'dots-4', samples:['dots-3','dots-4','dots-5'], speed:392, drift:0},
  {chip:'split-3-3', match:'dots-6', samples:['dots-6','dots-7','dots-5'], speed:424, drift:8},
  {chip:'split-4-3', match:'dots-7', samples:['dots-8','dots-6','dots-7'], speed:450, drift:14}
];
const art = {backdrop:'__IMG:marble-background__', icons:{
  'split-2-2':'__IMG:split-2-2__', 'split-3-3':'__IMG:split-3-3__', 'split-4-3':'__IMG:split-4-3__',
  'dots-3':'__IMG:dots-3__','dots-4':'__IMG:dots-4__','dots-5':'__IMG:dots-5__',
  'dots-6':'__IMG:dots-6__','dots-7':'__IMG:dots-7__','dots-8':'__IMG:dots-8__'
}};
const levels = sets.map(({chip, match, samples, speed, drift}) => ({
  queue:[chip],
  targets:samples.map((value, index) => ({x:350+280*index, value})),
  pairs:[[chip, match]],
  speed, drift, targetWidth:164, targetHeight:112
}));
const activity = K.gameTemplates.magnetMarbles({levels, art, voiceLead:true, cues:levels.map(() => cue)});

function showQuantityRail(game, rows) {
  let rail = document.querySelector('.quantity-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'quantity-rail';
    rail.setAttribute('aria-hidden', 'true');
    const wires = document.createElement('canvas');
    wires.className = 'quantity-wires';
    rail.append(wires);
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  rail.hidden = width > 640 || height > 360 || frame.width < 160 || game.state !== 'play';
  if (rail.hidden) return;

  const wires = rail.firstElementChild;
  if (wires.width !== width || wires.height !== height) {
    wires.width = width;
    wires.height = height;
  }
  const context = wires.getContext('2d');
  context.clearRect(0, 0, width, height);
  context.strokeStyle = '#42564d';
  const alive = new Set();
  const cardWidth = 59, cardHeight = 34, gap = 5;
  for (const [row, cards] of rows.entries()) {
    const first = Math.round(frame.left + (frame.width - cards.length*cardWidth - (cards.length-1)*gap)/2);
    const top = row === 0 ? 2 : height-cardHeight-3;
    for (const [index, card] of cards.entries()) {
      const id = 'quantity-rail-' + card.key;
      alive.add(id);
      let diagram = document.getElementById(id);
      if (!diagram) {
        diagram = document.createElement('canvas');
        diagram.id = id;
        diagram.width = cardWidth;
        diagram.height = cardHeight;
        rail.append(diagram);
      }
      const left = first+index*(cardWidth+gap);
      Object.assign(diagram.style, {left:left+'px',top:top+'px'});
      const art = diagram.getContext('2d');
      art.clearRect(0,0,cardWidth,cardHeight);
      art.beginPath(); art.roundRect(.5,.5,58,33,6);
      art.fillStyle='#fff7df'; art.strokeStyle='#746b4f'; art.fill(); art.stroke();
      art.fillStyle='#274c43';
      function dots(count, offset, columns) {
        for (let i=0; i<count; i++) {
          art.beginPath();
          art.arc(offset+9*(i%columns), 11+11*Math.floor(i/columns), 3.5, 0, Math.PI*2);
          art.fill();
        }
      }
      if (card.groups.length === 1) {
        dots(card.groups[0], 11, 5);
      } else {
        art.strokeStyle='#b6ad88';
        art.beginPath(); art.moveTo(29.5,6); art.lineTo(29.5,28); art.stroke();
        dots(card.groups[0], 10, 2);
        dots(card.groups[1], 39, 2);
      }
      const x = frame.left + card.x*frame.width/1280;
      const y = frame.top + card.y*frame.height/720;
      context.beginPath();
      context.moveTo(left+cardWidth/2, row===0 ? top+cardHeight : top);
      context.lineTo(x,y);
      context.stroke();
    }
  }
  for (const card of rail.querySelectorAll('canvas:not(.quantity-wires)')) {
    if (!alive.has(card.id)) card.remove();
  }
}

const baseDraw = activity.draw;
activity.draw = (game, canvas) => {
  baseDraw(game, canvas);
  const {w:world, level} = game.data;
  if (!world || !level) return;
  const rail = world.targets.filter(target => !target.used).map(target => ({
    key:target.value, groups:[Number(target.value.split('-')[1])],
    x:target.x + Math.sin(world.time*2.4 + target.x*.019)*level.drift, y:229
  })).sort((a,b) => a.x-b.x);
  const token=level.queue[world.i];
  const player=token && world.delay<=0 ? [{
    key:'current',groups:token.split('-').slice(1).map(Number), x:world.x,y:world.y
  }] : [];
  showQuantityRail(game, [rail,player]);
};
K.game(activity);
