K.ready({title:'瞄准能合回原盘的余量',sub:'听原有和借出多少，看图选能合回总数的一盘。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:twelve-before__';},{once:true});

const icons={2:'__IMG:clip-amount-2__',3:'__IMG:clip-amount-3__',4:'__IMG:clip-amount-4__',5:'__IMG:clip-amount-5__',
  7:'__IMG:clip-amount-7__',8:'__IMG:clip-amount-8__',9:'__IMG:clip-amount-9__',10:'__IMG:clip-amount-10__'};
const originals={11:'__IMG:marble-total-11__',12:'__IMG:marble-total-12__',13:'__IMG:marble-total-13__'};
const completed={
  '11-2':'__IMG:joined-11-2__','11-3':'__IMG:joined-11-3__','11-4':'__IMG:joined-11-4__',
  '12-3':'__IMG:joined-12-3__','12-4':'__IMG:joined-12-4__','12-5':'__IMG:joined-12-5__',
  '13-4':'__IMG:joined-13-4__','13-5':'__IMG:joined-13-5__',
};
function pictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const image=new Image();image.src=src;return [key,image];
  }));
}
const groups=pictures(icons),trays=pictures(originals),joins=pictures(completed);
const hints=['先看原来有几个，再看借出了几个。','想一想两份合起来，能不能回到原来的数量。'];
const cue={hint:'aim-hint',hint2:'aim-help',praise:'aim-praise'};
function level(total,queue,values,targetWidth,speed,drift){
  const targets=values.map((value,i)=>({x:[422,640,858][i],value}));
  return {total,queue,targets,targetWidth,targetHeight:124,speed,drift,hints};
}
const options=K.gameTemplates.magnetMarbles({
  art:{backdrop:'__IMG:marble-felt__',sticker:'__IMG:craft-rosette__',icons},
  voiceLead:true,stepVoiceLead:true,
  cues:[{...cue,goal:'aim-first',steps:['eleven-two','eleven-three','eleven-four']},
    {...cue,goal:'aim-second',steps:['twelve-three','twelve-four','twelve-five']},
    {...cue,goal:'aim-third',steps:['thirteen-four','thirteen-five']}],
  levels:[level(11,[2,3,4],[9,8,7],166,496,8),level(12,[3,4,5],[8,9,7],162,482,18),
    level(13,[4,5],[8,10,9],152,458,27)],
  doneText:'借出的和留下的合回每盘原来的数量！',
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
  panel(context,trays[level.total],44,197,166,165);
  if(!game.auto||game.state==='play')panel(context,groups[level.queue[progress]],56,401,155,128);
  if(progress)panel(context,joins[level.total+'-'+level.queue[progress-1]],1072,401,162,135);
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


function marbleQuantityView(g, previous, hint = {}) {
  const {level, w, progress = 0} = g.data || {};
  if (!level || !w) return {panels:[], anchors:{}, history:null};
  const targets = w.targets.filter(t => !t.used);
  const position = t => t.x + Math.sin(w.time * 2.4 + t.x * .019) * level.drift;
  let teacherX = g.auto && previous?.world === w ? previous.teacherX : null;
  if (g.auto && hint.teacher && Number.isFinite(hint.teacherX)) teacherX = hint.teacherX;
  const aim = Number.isFinite(teacherX) ? teacherX
    : w.air ? w.x : 640 + Math.tan(w.angle) * (534 - 229);
  let target = targets.slice().sort((a,b) => Math.abs(position(a)-aim)-Math.abs(position(b)-aim))[0];
  const accepted = progress > 0 && w.i >= progress && w.locked?.used === true;
  const proof = accepted && ((g.auto && g.state === 'between') || w.delay > 0);
  if (proof) target = w.locked;
  const panels = proof
    ? [{mode:'joined',n:level.total,k:level.queue[progress-1],r:w.locked.value,label:'真实命中后借出与余量合回原数'},
       {mode:'quantity',n:w.locked.value,label:'刚刚真实命中的余量'}]
    : [{mode:'whole',n:level.total,k:level.queue[w.i],label:'当前原数的十个一组与散数，顶部为本次借数'},
       ...(target ? [{mode:'quantity',n:target.value,label:'当前瞄准对象的公开数量，不按正确性选择'}] : [])];
  return {panels,history:{world:w,teacherX},anchors:proof ? {'put-back-proof':{panel:0}}
    : {'whole-tray':{panel:0},'borrowed-clips':{panel:0,part:{x:56,y:0,width:32,height:23}}},
    outline:target ? {x:position(target)-(level.targetWidth||92)/2,y:229-(level.targetHeight||82)/2,
      width:level.targetWidth||92,height:level.targetHeight||82} : null};
}

mountMathQuantityViews(options, marbleQuantityView, 'marble');
K.game(options);
K.$('[data-arc-input=action]').id='release-the-marble';
const setState=K.onState;
K.onState=(state,content)=>{
  setState(state,content);
  if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');
};
