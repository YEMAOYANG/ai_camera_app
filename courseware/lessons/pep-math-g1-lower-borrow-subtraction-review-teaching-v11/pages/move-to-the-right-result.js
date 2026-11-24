K.ready({title:'把题图推到答案格',sub:'先找相关的量，算出结果，再推入同样数量的格。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:bookmark-missing__';},{once:true});

const problems={
  'part-5':'__IMG:crate-part-5__','part-7':'__IMG:crate-part-7__','plus-6':'__IMG:crate-plus-6__',
  'minus-14':'__IMG:crate-minus-14__','needed-9':'__IMG:crate-needed-9__','compare-7':'__IMG:crate-compare-7__',
  'steps-5':'__IMG:crate-steps-5__',
};
const amounts={5:'__IMG:depot-amount-5__',6:'__IMG:depot-amount-6__',7:'__IMG:depot-amount-7__',
  9:'__IMG:depot-amount-9__',14:'__IMG:depot-amount-14__'};
function pictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const image=new Image();image.src=src;return [key,image];
  }));
}
const cards=pictures(problems),results=pictures(amounts);
const hints=['遇到连拿两次的箱子，先算拿第一份之后还剩多少，再拿第二份。','把题里有用的数量在图上找出来，再算一遍，然后找对应的格。'];
const cue={hint:'push-hint',hint2:'push-help',praise:'push-praise'};
function item(x,y,token,group){return {x,y,token,group};}
function dock(x,y,group){return {x,y,group,sample:group};}
const options=K.gameTemplates.sortingDepot({
  art:{backdrop:'__IMG:depot-desk__',frames:['__IMG:trolley-idle__','__IMG:trolley-push__'],sticker:'__IMG:exhibit-rosette__',
    icons:{...problems,...amounts}},voiceLead:true,
  cues:[{...cue,goal:'push-part'},{...cue,goal:'push-hidden'},{...cue,goal:'push-relevant'}],
  levels:[
    {map:['########','#......#','#.S....#','#......#','#......#','########'],step:.34,hints,
      items:[item(3,2,'part-5',5),item(5,3,'part-7',7)],docks:[dock(3,4,5),dock(4,2,7)]},
    {map:['#########','#.......#','#..#....#','#.S.....#','#.......#','#########'],step:.29,hints,
      items:[item(4,2,'minus-14',14),item(3,3,'plus-6',6)],docks:[dock(6,2,14),dock(6,3,6)]},
    {map:['##########','#........#','#..#.....#','#.S......#','#....#...#','#........#','##########'],step:.25,hints,
      items:[item(4,3,'needed-9',9),item(7,4,'compare-7',7),item(4,5,'steps-5',5)],
      docks:[dock(7,3,9),dock(8,4,7),dock(7,5,5)]},
  ],doneText:'每张图的所求量都找对了！',
});
function panel(context,image,x,y,width,height){
  if(!image?.complete||!image.naturalWidth)return;
  context.fillStyle='#2c5140';
  K.draw.rr(context,x,y,width,height,14);context.fill();
  const scale=Math.min((width-12)/image.naturalWidth,(height-12)/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}

function compactAnchor(id) {
  const marker = document.getElementById(id);
  const parent = marker.parentElement;
  const style = marker.getAttribute('style');
  return card => {
    if (card && !card.hidden) {
      const box = card.getBoundingClientRect();
      if (marker.parentElement !== document.body) document.body.append(marker);
      marker.classList.add('borrow-math-anchor');
      Object.assign(marker.style, {left: box.left + 'px', top: box.top + 'px',
        width: box.width + 'px', height: box.height + 'px'});
    } else if (marker.parentElement !== parent) {
      parent.append(marker);
      marker.classList.remove('borrow-math-anchor');
      marker.setAttribute('style', style);
    }
  };
}
function compactProofImage() {
  const image = document.createElement('img');
  image.className = 'borrow-math-card';
  image.setAttribute('data-semantic-diagram', 'bookmark-count');
  image.hidden = true;
  document.body.append(image);
  return image;
}
function compactUtilityEdge(board) {
  const buttons = [...document.querySelectorAll('.arc-music, .arc-voice')];
  const visible = buttons.map(button => button.getBoundingClientRect())
    .filter(box => box.width > 0 && box.height > 0 && box.right < board.left);
  return visible.length ? Math.max(...visible.map(box => box.right)) + 4 : 62;
}
function showingGame() {
  return ['#ready', '#finish', '#gcard'].every(id => {
    const card = document.querySelector(id);
    return !card || card.classList.contains('gone');
  });
}

// Public operands only. A result is displayed only after its own box is parked.
const known = {
  'part-5':   {label:'11−6',      rows:[[6,'plain']]},
  'part-7':   {label:'13−6',      rows:[[6,'plain']]},
  'plus-6':   {label:'9+?=15',    rows:[[9,'plain']]},
  'minus-14': {label:'?−8=6',     rows:[[8,'taken'],[6,'plain']]},
  'needed-9': {label:'16−7',      rows:[[7,'plain'],[3,'scissors']]},
  'compare-7':{label:'15−8',      rows:[[15,'plain'],[8,'plain']]},
  'steps-5':  {label:'15−8−2',    rows:[[15,'plain'],[8,'taken'],[2,'taken']]},
};
const depotStyle = document.createElement('style');
depotStyle.textContent = [
  'body > .borrow-math-example{width:110px;min-height:61px;padding:4px 3px}',
  '.borrow-math-example .proof-token-line{display:grid;justify-content:center;grid-template-columns:repeat(8,11px);gap:1px;',
  'border-top:1px solid #d9be96;margin-top:2px;padding:2px 0 0}',
  '.borrow-math-example .proof-token-line img{width:11px;height:15px;object-fit:contain;display:block}',
  '.borrow-math-example .proof-token-line.taken img{opacity:.45;border-bottom:2px solid #a7472b;box-sizing:border-box}',
  'body > .borrow-math-dock{min-width:12px;padding:0 1px;font-size:11px;line-height:14px;text-align:center}',
  'body > .borrow-math-active-crate{position:fixed;border:1.5px solid #b4671b;border-radius:3px;box-sizing:border-box;z-index:4;pointer-events:none}',
  'body > .borrow-math-active-crate[hidden]{display:none!important}',
].join('');
document.head.append(depotStyle);
const problemView = document.createElement('div');
problemView.className = 'borrow-math-card borrow-math-example';
problemView.id = 'borrow-math-active-task';
problemView.setAttribute('role','img');
problemView.setAttribute('data-semantic-diagram', 'known-operands');
problemView.hidden = true;
document.body.append(problemView);
const depotProof = compactProofImage();
depotProof.id = 'borrow-math-parked-proof';
const dockLabels = Array.from({length:3}, () => {
  const node = document.createElement('span');
  node.className = 'borrow-math-label borrow-math-dock';
  node.hidden = true;
  document.body.append(node);
  return node;
});
const activeBorder = document.createElement('div');
activeBorder.className = 'borrow-math-active-crate';
activeBorder.hidden = true;
document.body.append(activeBorder);
const moveProblemAnchor = compactAnchor('large-task-card');
const moveParkedAnchor = compactAnchor('parked-amount');
const movePushAnchor = compactAnchor('push-down-to-result');
const teacherRoute = K.$('#teacher-first-route');
document.body.append(teacherRoute);
let depotTextKey = '';
let depotLeft = 62;

function putProblem(token) {
  const part = known[token];
  const symbol = document.createElement('div');
  symbol.textContent = part.label;
  const groups = part.rows.map(([count, kind], rowIndex) => {
    const row = document.createElement('div');
    row.className = 'proof-token-line ' + kind;
    for(let i=0; i<count; i++){
      const image = document.createElement('img');
      image.id = 'borrow-math-known-' + rowIndex + '-' + i;
      image.alt = '';
      image.src = kind === 'scissors' ? '__IMG:one-scissors__' : '__IMG:single-bookmark__';
      row.append(image);
    }
    return row;
  });
  problemView.replaceChildren(symbol,...groups);
  problemView.setAttribute('aria-label',part.label);
}
options.drawTop = (game, context) => {
  const {w,level}=game.data;
  if(!w)return;
  const {p,items}=w.state;
  const cols=level.map[0].length;
  const distance=index=>Math.abs(items[index]%cols-p%cols)+Math.abs(Math.floor(items[index]/cols)-Math.floor(p/cols));
  const unparked=items.flatMap((cell,i)=>cell>=0?[i]:[]).sort((a,b)=>distance(a)-distance(b));
  const parked=items.findLastIndex(cell=>cell<0);
  const question = (!game.auto || game.state==='play') && unparked.length ? level.items[unparked[0]].token : null;
  const result = parked>=0 ? level.items[parked].group : null;
  const board=K.stage().getBoundingClientRect(), scale=board.width/1280;
  const compact=innerWidth>=420&&innerHeight>=182&&scale<0.36;
  const visible=compact&&showingGame();
  if(!compact){
    if(question)panel(context,cards[question],40,163,190,150);
    if(result!==null)panel(context,results[result],1054,355,176,151);
  }
  const key=[question,result,game.level,visible].join(':');
  if(depotTextKey!==key){
    depotTextKey=key;
    if(visible&&question)putProblem(question);
    if(visible&&result!==null){
      depotProof.src=amounts[result];
      depotProof.alt=result+'张书签';
    }
  }
  problemView.hidden=!visible||!question;
  depotProof.hidden=!visible||result===null;
  teacherRoute.hidden=!visible||!game.auto||game.level!==0||!question;
  activeBorder.hidden=!visible||!question;
  dockLabels.forEach((tag,i)=>{tag.hidden=!visible||!level.docks[i]});
  if(visible){
    depotLeft=compactUtilityEdge(board);
    problemView.style.left=depotLeft+'px';
    problemView.style.top='4px';
    teacherRoute.style.left=depotLeft+'px';
    if(!depotProof.hidden){
      if(game.auto&&game.state==='between'){
        depotProof.style.left='auto'; depotProof.style.right='8px'; depotProof.style.top='4px';
      }else{
        depotProof.style.left=depotLeft+'px'; depotProof.style.right='auto';
        depotProof.style.top=(innerHeight-depotProof.getBoundingClientRect().height-4)+'px';
      }
    }
    if(question){
      const cell=items[unparked[0]];
      Object.assign(activeBorder.style,{
        left:(board.left+(w.ox+(cell%cols)*w.s)*scale)+'px',
        top:(board.top+(w.oy+Math.floor(cell/cols)*w.s)*scale)+'px',
        width:(w.s*scale)+'px',height:(w.s*scale)+'px',
      });
    }
    for(const [i,dock] of level.docks.entries()){
      const tag=dockLabels[i];
      tag.textContent=dock.sample;
      tag.style.left=(board.left+(w.ox+(dock.x+.5)*w.s)*scale)+'px';
      tag.style.top=(board.top+(w.oy+(dock.y+.63)*w.s)*scale)+'px';
    }
  }
  moveProblemAnchor(visible ? problemView : null);
  moveParkedAnchor(visible ? depotProof : null);
  movePushAnchor(K.$('[data-arc-input=down]'));
};
K.game(options);
K.game.current.follow(K.$('#first-answer-dock'), game => {
  const dock = game.data.level?.docks[0];
  const world = game.data.w;
  if (!dock || !world) return null;
  return {x:world.ox+dock.x*world.s,y:world.oy+dock.y*world.s,w:world.s,h:world.s};
});
const setState=K.onState;
K.onState=(state,content)=>{
  setState(state,content);
  if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');
};
