K.ready({title:'比较卡找泊位', sub:'先看参照和方向，再看差得近还是远。'});

const icons = {
  'badge-25-27':'__IMG:badge-25-27__', 'badge-25-71':'__IMG:badge-25-71__',
  'badge-50-46':'__IMG:badge-50-46__', 'badge-50-13':'__IMG:badge-50-13__',
  'badge-50-54':'__IMG:badge-50-54__', 'badge-52-55':'__IMG:badge-52-55__',
  'badge-52-97':'__IMG:badge-52-97__', 'badge-52-48':'__IMG:badge-52-48__',
  'badge-52-11':'__IMG:badge-52-11__',
  moreNear:'__IMG:dock-morenear__', moreFar:'__IMG:dock-morefar__',
  lessNear:'__IMG:dock-lessnear__', lessFar:'__IMG:dock-lessfar__',
};
const badge = (ref,value,span,x,y) => ({
  x,y,ref,value, token:'badge-'+ref+'-'+value,
  group:(value>ref?'more':'less')+span,
});
const dock = (group,x,y) => ({x,y,sample:group,group});
const hints = ['先从菱形参照看向圆形。往左还是往右？','再比箭头。哪一个方向和长短都对？'];
const cues = {hint:'depot-hint', hint2:'depot-help', praise:'depot-praise'};
const depot = K.game(K.gameTemplates.sortingDepot({
  voiceLead:true,
  doneText:'从参照出发，方向和远近都对，卡才进泊位。',
  art:{
    backdrop:'__IMG:depot-backdrop__',
    frames:['__IMG:cart-ready__','__IMG:cart-push__'],
    sticker:'__IMG:ticket-sticker__',
    icons,
  },
  cues:[
    {...cues,goal:'depot-right'},
    {...cues,goal:'depot-left'},
    {...cues,goal:'depot-all'},
  ],
  levels:[
    {
      map:['#########','#.......#','#.S.....#','#.......#','#.......#','#########'],
      step:.31,hints,
      items:[badge(25,27,'Near',3,2),badge(25,71,'Far',3,4)],
      docks:[dock('moreNear',6,2),dock('moreFar',6,4)],
    },
    {
      map:['#########','#.......#','#..#....#','#.S.....#','#.......#','#########'],
      step:.27,hints,
      items:[badge(50,46,'Near',4,2),badge(50,13,'Far',4,4),badge(50,54,'Near',3,3)],
      docks:[dock('lessNear',6,2),dock('lessFar',7,4),dock('moreNear',6,3)],
    },
    {
      map:['##########','#........#','#..#.....#','#.S......#','#....#...#','#........#','##########'],
      step:.23,hints,
      items:[badge(52,97,'Far',4,3),badge(52,11,'Far',7,4),badge(52,55,'Near',4,2),badge(52,48,'Near',4,5)],
      docks:[dock('moreFar',7,3),dock('lessFar',8,4),dock('moreNear',8,2),dock('lessNear',7,5)],
    },
  ],
}));

depot.follow('#first-comparison-dock', () => ({x:761,y:268,w:70,h:70}));

const compared = K.$('#first-compared-card');
const rules = K.$('#badge-rules');
const marker = K.$('#compared-token');
document.body.append(compared,rules);

function arrow(x1,x2,y) {
  const tail=x2-Math.sign(x2-x1)*5;
  return `<path d="M${x1} ${y}H${x2}M${tail} ${y-4}L${x2} ${y}L${tail} ${y+4}" fill="none" stroke="#995139" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
}

rules.innerHTML=`<svg viewBox="0 0 54 66" aria-hidden="true">${arrow(21,34,10)}${arrow(9,47,25)}${arrow(34,21,41)}${arrow(47,9,56)}</svg>`;

function setPanelPosition(panel,left,top,width,height) {
  const bounds=`${left},${top},${width},${height}`;
  if (panel.dataset.bounds===bounds) return;
  panel.dataset.bounds=bounds;
  Object.assign(panel.style,{left:`${left}px`,top:`${top}px`,width:`${width}px`,height:`${height}px`});
}

function showComparison(game,card,placed) {
  const board=game.canvas.getBoundingClientRect();
  const above=board.top>=34;
  const width=Math.round(Math.min(214,board.width-(above?4:64)));
  setPanelPosition(compared,Math.round(board.left+(board.width-width)/2),Math.round(board.top+(above?-32:3)),width,29);
  const ruleWidth=board.left>=112?52:Math.round(Math.min(62,board.width*.18));
  const ruleLeft=board.left>=112?board.left-ruleWidth-5:board.left+4;
  const ruleTop=!above&&board.left>=112 ? board.top+24 : board.top+(board.height-67)/2;
  setPanelPosition(rules,Math.round(ruleLeft),Math.round(ruleTop),ruleWidth,67);
  const key=`${card.ref}:${card.value}:${placed}`;
  if (compared.dataset.key===key) return;
  compared.dataset.key=key;
  compared.dataset.reference=card.ref;
  compared.dataset.quantity=card.value;
  compared.dataset.placed=placed;
  compared.setAttribute('aria-label',`${card.ref}和${card.value}${placed?'，已送进泊位':''}`);
  const gap=Math.min(76,Math.max(18,Math.abs(card.value-card.ref)*1.6));
  const lo=Math.round((138-gap)/2)+4,hi=lo+gap+42;
  const towardMore=card.value>card.ref;
  const ref=towardMore?lo:hi, val=towardMore?hi:lo;
  const from=towardMore?ref+11:ref-36, to=towardMore?val-34:val+11;
  compared.innerHTML=`<svg viewBox="0 0 174 27" aria-hidden="true">
    <path d="M${ref-24} 9l5 4-5 4-5-4Z" fill="#2b624d"/>
    <circle cx="${val-24}" cy="13" r="4" fill="#a95538"/>
    <g font-family="system-ui,sans-serif" font-size="18" font-weight="750" fill="#203f34" text-anchor="middle"><text x="${ref-8}" y="19">${card.ref}</text><text x="${val-8}" y="19">${card.value}</text></g>
    ${arrow(from,to,13)}
    ${placed?'<path d="M154 13l4 5 9-10" fill="none" stroke="#306c4d" stroke-width="3" stroke-linecap="round"/>':''}
  </svg>`;
}

depot.follow(marker, game => {
  const {w,level}=game.data;
  const visible=w && ['play','between'].includes(game.state);
  compared.hidden=rules.hidden=marker.hidden=!visible;
  if (!visible) return null;
  const cols=level.map[0].length;
  const items=w.state.items, player=w.state.p;
  const distance=pos=>Math.abs(pos%cols-player%cols)+Math.abs(Math.floor(pos/cols)-Math.floor(player/cols));
  const landed=items.findIndex((pos,index)=>pos<0&&w.old.items[index]>=0);
  const nearest=items.reduce((best,pos,index)=>pos>=0&&(best<0||distance(pos)<distance(items[best]))?index:best,-1);
  const index=landed>=0?landed:Math.max(0,nearest);
  const pos=items[index], placed=pos<0, cell=placed?-1-pos:pos;
  marker.dataset.placed=placed;
  showComparison(game,level.items[index],placed);
  return {x:w.ox+(cell%cols+.14)*w.s,y:w.oy+(Math.floor(cell/cols)+.14)*w.s,w:w.s*.72,h:w.s*.72};
});
