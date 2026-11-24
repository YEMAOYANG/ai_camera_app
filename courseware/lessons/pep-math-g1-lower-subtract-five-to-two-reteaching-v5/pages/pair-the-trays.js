K.ready({title:'把余量相同的两盘配对',sub:'看两张卡各剩多少，横移落块，贴着余量一样的底卡落下。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:twelve-before__';},{once:true});

const cards={
  '11-2':'__IMG:clip-card-11-2__','11-3':'__IMG:clip-card-11-3__','11-4':'__IMG:clip-card-11-4__',
  '12-3':'__IMG:clip-card-12-3__','12-4':'__IMG:clip-card-12-4__','12-5':'__IMG:clip-card-12-5__',
  '13-4':'__IMG:clip-card-13-4__','13-5':'__IMG:clip-card-13-5__',
};
const amounts={7:'__IMG:clip-amount-7__',8:'__IMG:clip-amount-8__',9:'__IMG:clip-amount-9__'};
function pictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const image=new Image();image.src=src;return [key,image];
  }));
}
const views=pictures(cards),results=pictures(amounts);
const diff=key=>{const [n,k]=key.split('-').map(Number);return n-k;};
const all=Object.keys(cards);
const pairs=all.flatMap(a=>all.filter(b=>a!==b&&diff(a)===diff(b)).map(b=>[a,b]));
const hints=['先算每盘还剩几个。','看看原有和取走是不是一起变，或者直接数留下的。'];
const cue={hint:'pair-hint',hint2:'pair-help',praise:'pair-praise'};
const options=K.gameTemplates.fallingTiles({
  art:{backdrop:'__IMG:sort-desk__',sticker:'__IMG:paper-star__',icons:cards},voiceLead:true,stepVoiceLead:true,
  cues:[{...cue,goal:'pair-first',steps:['pair-first','pair-first']},
    {...cue,goal:'pair-second',steps:['pair-second','pair-second','pair-second']},
    {...cue,goal:'pair-third',steps:['pair-third','pair-third','pair-third']}],
  levels:[
    {bottom:['11-2',null,null,'11-3',null,null],pieces:['12-3','12-4'],interval:2.45,pairs,hints,symbol:'='},
    {bottom:[null,'11-4',null,'11-2',null,'11-3'],pieces:['12-5','12-3','12-4'],interval:2.15,pairs,hints,symbol:'='},
    {bottom:['12-5',null,'12-3',null,'12-4',null],pieces:['13-5','13-4','11-4'],interval:1.78,pairs,hints,symbol:'='},
  ],doneText:'不同算式的余量相同，都归档好了！',
});
function panel(context,image,x,y,width,height){
  if(!image?.complete||!image.naturalWidth)return;
  context.fillStyle='#2c5140';
  K.draw.rr(context,x,y,width,height,14);context.fill();
  const scale=Math.min((width-12)/image.naturalWidth,(height-12)/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}
options.drawTop=(game,context)=>{
  const {level,progress}=game.data;
  if(!level)return;
  if(!game.auto||game.state==='play')panel(context,views[level.pieces[progress]],46,220,165,165);
  if(progress)panel(context,results[diff(level.pieces[progress-1])],1078,419,157,142);
};

// Exact quantity diagrams are a second view of public game state, never an answer selector.
function paintQuantityDiagram(canvas, panel) {
  const c = canvas.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 200, 168);
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.fillStyle = '#fff2d2'; c.fillRect(0, 0, 100, 84);
  c.strokeStyle = '#2d685b'; c.lineWidth = 2; c.strokeRect(1, 1, 98, 82);
  let header = String(panel.n);
  if (panel.mode === 'whole' || panel.mode === 'subtraction') header = panel.n + '−' + panel.k;
  if (panel.mode === 'subtraction' && panel.result !== undefined) header += '=' + panel.result;
  if (panel.mode === 'joined') header = panel.k + '+' + panel.r + '=' + panel.n;
  c.fillStyle = '#244d41'; c.font = '700 18px sans-serif'; c.textAlign = 'center';
  c.textBaseline = 'alphabetic'; c.fillText(header, 50, 18);
  function dot(x, y, crossed, color = '#d78937') {
    c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fillStyle = color; c.fill();
    c.lineWidth = 1; c.strokeStyle = '#9e642b'; c.stroke();
    if (crossed) { c.beginPath(); c.moveTo(x - 6, y + 6); c.lineTo(x + 6, y - 6);
      c.lineWidth = 2; c.strokeStyle = '#a54231'; c.stroke(); }
  }
  if (panel.mode === 'joined') {
    for (let i = 0; i < panel.k; i++) dot(14 + i * 16, 32, false, '#df9a50');
    for (let i = 0; i < panel.r; i++) dot(14 + (i % 5) * 16, 53 + Math.floor(i / 5) * 16, false, '#62a18b');
  } else if (panel.mode === 'quantity') {
    for (let i = 0; i < panel.n; i++) dot(14 + (i % 5) * 16, 37 + Math.floor(i / 5) * 20, false);
  } else {
    if (panel.n >= 10) { c.strokeStyle = '#426d5a'; c.lineWidth = 1.2; c.strokeRect(5, 23, 88, 34); }
    for (let i = 0; i < panel.n; i++) {
      const y = i < 10 ? 31 + Math.floor(i / 5) * 16 : 68;
      const x = 14 + (i < 10 ? i % 5 : i - 10) * 16;
      dot(x, y, panel.mode === 'subtraction' && i >= panel.n - panel.k);
    }
  }
}
function mountMathQuantityViews(options, project, kind) {
  if (typeof document === 'undefined' || !document.body) return;
  const shift = 160;
  const style = document.createElement('style');
  style.textContent = 'body.math-quantity-view #cv #gm{object-fit:contain;object-position:160px 0}' +
    'body.math-quantity-view #cv .g-anchor{transform:translateX(160px)}' +
    'body > canvas.math-quantity-detail{position:fixed;width:100px;height:84px;z-index:6;pointer-events:none;border-radius:7px}' +
    'body > canvas.math-quantity-detail[hidden]{display:none!important}';
  document.head.append(style);
  const panels = [0, 1].map(i => {
    const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 168;
    canvas.className = 'math-quantity-detail'; canvas.id = 'math-' + kind + '-quantity-' + i;
    canvas.setAttribute('role', 'img'); canvas.setAttribute('data-semantic-diagram', 'quantity-count');
    canvas.hidden = true; document.body.append(canvas); return canvas;
  });
  const ids = kind === 'marble' ? ['whole-tray', 'borrowed-clips', 'put-back-proof']
    : ['falling-clip-card', 'demo-bottom-card', 'same-remainder-card'];
  const anchors = ids.map(id => {
    const element = document.getElementById(id);
    return {id, element, parent:element?.parentElement, css:element?.getAttribute('style')};
  });
  let history = null, lastLeft = null, active = false;
  const draw = options.draw, drawTop = options.drawTop;
  options.drawTop = function(g, c) { if (!active) drawTop?.call(this, g, c); };
  options.draw = function(g, c) {
    const board = K.stage().getBoundingClientRect(), scale = board.width / 1280;
    const utilities = [...document.querySelectorAll('.arc-music,.arc-voice')]
      .map(b => b.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
    if (utilities.length) lastLeft = Math.max(...utilities.map(r => r.right)) + 4;
    const left = lastLeft ?? Math.max(4, board.left - 60);
    active = innerHeight >= 188 && left >= 0 && left + 100 <= innerWidth;
    document.body.classList.toggle('math-quantity-view', active);
    const teacher = kind === 'marble' ? document.getElementById('game-target') : document.getElementById('demo-bottom-card');
    const marker = teacher?.getBoundingClientRect();
    const hint = {teacher: !!(g.auto && teacher?.classList.contains('teach-hl')),
      teacherX: marker && scale > 0 ? (marker.x + marker.width / 2 - board.left) / scale - shift : null};
    const view = project(g, history, hint); history = view.history;
    draw.call(this, g, c);
    const card = ['#ready', '#finish', '#gcard'].some(selector => {
      const node = document.querySelector(selector); return node && !node.classList.contains('gone');
    });
    const visible = active && !card && ['play', 'between'].includes(g.state);
    panels.forEach((canvas, i) => {
      const panel = view.panels[i]; canvas.hidden = !visible || !panel;
      canvas.style.left = left + 'px'; canvas.style.top = (4 + i * 96) + 'px';
      if (panel) { canvas.setAttribute('aria-label', panel.label); paintQuantityDiagram(canvas, panel); }
    });
    if (visible && view.outline && scale > 0) {
      const r = view.outline; c.save(); c.lineWidth = 2 / scale; c.strokeStyle = '#276b84';
      c.strokeRect(r.x, r.y, r.width, r.height); c.restore();
    }
    for (const anchor of anchors) {
      const binding = view.anchors[anchor.id], canvas = binding && panels[binding.panel];
      if (visible && binding && canvas && !canvas.hidden) {
        const r = canvas.getBoundingClientRect(), part = binding.part || {x:0,y:0,width:100,height:84};
        if (anchor.element.parentElement !== document.body) document.body.append(anchor.element);
        Object.assign(anchor.element.style, {position:'fixed',left:(r.left + part.x)+'px',top:(r.top + part.y)+'px',
          width:part.width+'px',height:part.height+'px',transform:'none'});
      } else if (anchor.element?.parentElement === document.body && anchor.parent) {
        anchor.parent.append(anchor.element);
        if (anchor.css === null) anchor.element.removeAttribute('style'); else anchor.element.setAttribute('style', anchor.css);
      }
    }
  };
}


function pairQuantityView(g, previous, hint = {}) {
  const {level,w,progress=0} = g.data || {};
  if (!level || !w) return {panels:[],anchors:{},history:null};
  const board = w.board.flatMap((row,y) => row.flatMap((value,x) => value == null ? [] : [{value,x,y}]));
  let pair = previous?.world === w ? previous.pair : null;
  let teacherBottom = g.auto && previous?.world === w ? previous.teacherBottom : null;
  if (g.auto && hint.teacher) teacherBottom = board[0]?.value ?? null;
  if (previous?.world === w && progress > previous.progress && w.i >= progress) {
    const counts = values => values.reduce((map,value) => (map.set(value,(map.get(value)||0)+1),map),new Map());
    const before=counts(previous.board.map(c=>c.value)), after=counts(board.map(c=>c.value));
    const removed=[...before].flatMap(([v,n])=>Array(Math.max(0,n-(after.get(v)||0))).fill(v));
    if (removed.length === 1) pair=[level.pieces[progress-1],removed[0]];
  }
  const parse = key => {const [n,k]=key.split('-').map(Number);return {mode:'subtraction',n,k,label:'当前公开算式数量，划掉的是取走部分'};};
  const proof = !!pair && progress > 0 && ((g.auto && g.state==='between') || w.delay>0);
  let candidate;
  if (g.auto && teacherBottom) candidate=board.find(c=>c.value===teacherBottom);
  else {
    let landing=0;while(landing+1<w.board.length&&w.board[landing+1][w.x]==null)landing++;
    candidate=board.filter(c=>c.y===landing&&Math.abs(c.x-w.x)===1)[0]
      ||board.slice().sort((a,b)=>Math.abs(a.x-w.x)-Math.abs(b.x-w.x)||b.y-a.y)[0];
  }
  let panels;
  if (proof) panels=pair.map(key=>({...parse(key),result:diff(key),label:'真实配对后该张卡留下的数量'}));
  else panels=[...(level.pieces[w.i] ? [parse(level.pieces[w.i])] : []),...(candidate ? [parse(candidate.value)] : [])];
  return {panels,history:{world:w,progress,board,pair,teacherBottom},anchors:proof
    ? {'same-remainder-card':{panel:1}}
    : {'falling-clip-card':{panel:0},'demo-bottom-card':{panel:1}},
    outline:candidate ? {x:430+candidate.x*70,y:106+candidate.y*70,width:70,height:70} : null};
}

mountMathQuantityViews(options, pairQuantityView, 'pair');
K.game(options);
K.$('[data-arc-input=action]').id='drop-comparison-card';
const setState=K.onState;
K.onState=(state,content)=>{
  setState(state,content);
  if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');
};
