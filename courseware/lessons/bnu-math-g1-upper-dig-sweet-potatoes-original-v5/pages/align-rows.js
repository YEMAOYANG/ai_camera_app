K.ready({title: '找能配对的数量圆片', sub: '听方向要求，数参照点阵，再转向符合要求的食物。'});
const cue = {goal:'goal', hint:'hint', hint2:'retry', praise:'praise'};
const hints = ['从左往右数参照点阵。', '回到安全起点，再数一遍食物点阵。'];
const levels = [
  {start:3, relation:'eq', foods:[[5,3,3],[2,2,2],[7,2,5]], seconds:.88},
  {start:4, relation:'gt', foods:[[5,3,6],[3,2,3],[7,1,4]], seconds:.83},
  {start:6, relation:'lt', foods:[[5,3,5],[2,2,6],[7,1,7]], seconds:.78}
].map(({start, relation, foods, seconds}) => ({
  start, display:'dots', seconds, hints, rounds:[{relation,foods}]
}));
const activity = K.gameTemplates.compareSnake({
  voiceLead:true,  art:{backdrop:'__IMG:compare-background__'},
  cues:[cue, {...cue, goal:'goal-more'}, {...cue, goal:'goal-fewer'}],
  levels,
  doneText:'先听清关系，再拿数出来的数量跟参照比。'
});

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
  const {w:world} = game.data;
  if (!world) return;
  const activeRound = world.model.rounds[world.round];
  const rail = [...(activeRound?.foods ?? [])].map(([cell, count]) => ({
    key:'cell-'+cell, groups:[count], x:194+(cell%10+.5)*80,
    y:96+(Math.floor(cell/10)+.5)*80
  })).sort((a,b) => a.x-b.x);
  showQuantityRail(game, [rail, [{key:'reference', groups:[world.ref], x:1127, y:277}]]);
};
K.game(activity);
