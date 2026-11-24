const hints = ["再数一次，是一只还是多只？", "看发亮的图架，从卡片后面推。"];
const makeCues = (steps) => ({goal: steps[0], steps, hint: "sort-hint", hint2: "sort-help", praise: "sort-praise"});

K.ready({title: "一只、多只，送对图架", sub: "用箭头从图卡后面推。看图架是一只的标记，还是多只的标记。"});

const levels = [
  {
    map: ["########","#......#","#S.....#","#......#","########"], step: .34, hints,
    items: [{x:2,y:2,token:"one-monkey",group:"one"},{x:5,y:3,token:"two-white-horses",group:"many"}],
    docks: [{x:3,y:2,sample:"marker-one",group:"one"},{x:2,y:3,sample:"marker-many",group:"many"}]
  },
  {
    map: ["#########","#.......#","#..#....#","#.S.....#","#.......#","#########"], step: .28, hints,
    items: [{x:4,y:2,token:"one-green-bird",group:"one"},
      {x:4,y:4,token:"three-green-birds",group:"many"},{x:3,y:3,token:"one-tiger",group:"one"}],
    docks: [{x:6,y:2,sample:"marker-one",group:"one"},{x:7,y:4,sample:"marker-many",group:"many"},
      {x:6,y:3,sample:"marker-one",group:"one"}]
  },
  {
    map: ["##########","#........#","#..#.....#","#.S......#","#....#...#","#........#","##########"], step: .23, hints,
    items: [{x:4,y:3,token:"one-elephant",group:"one"},{x:7,y:4,token:"three-elephants",group:"many"},
      {x:4,y:2,token:"three-tigers",group:"many"},{x:4,y:5,token:"one-yellow-bird",group:"one"}],
    docks: [{x:7,y:3,sample:"marker-one",group:"one"},{x:8,y:4,sample:"marker-many",group:"many"},
      {x:8,y:2,sample:"marker-many",group:"many"},{x:7,y:5,sample:"marker-one",group:"one"}]
  }
];

const options = K.gameTemplates.sortingDepot({
  voiceLead: true, stepVoiceLead: true,
  cues: [
    makeCues(["sort-start", "sort-next"]),
    makeCues(["sort-same-colour", "sort-next", "sort-next"]),
    makeCues(["sort-more-pictures", "sort-next", "sort-next", "sort-next"])
  ],
  art: {
    backdrop: "__IMG:printing-workshop__", sticker: "__IMG:monkey-badge__",
    frames: ["__IMG:print-cart__", "__IMG:print-cart__"],
    icons: {
      "marker-one": "__IMG:marker-one__", "marker-many": "__IMG:marker-many__",
      "one-monkey": "__IMG:one-monkey__", "two-white-horses": "__IMG:two-white-horses__",
      "one-green-bird": "__IMG:one-green-bird__", "three-green-birds": "__IMG:three-green-birds__",
      "one-tiger": "__IMG:one-tiger__", "one-elephant": "__IMG:one-elephant__",
      "three-elephants": "__IMG:three-elephants__", "three-tigers": "__IMG:three-tigers__",
      "one-yellow-bird": "__IMG:one-yellow-bird__"
    }
  },
  doneText: "一只和多只的图都分好了！",
  levels
});
options.bubbleAt = () => ({x: 640, y: 98});
options.onState = (_frame, state) => {
  if (state.demo === false) K.$$(".teach-hl").forEach((anchor) => anchor.classList.remove("teach-hl"));
};

installSortingPictureViews(options);
const game = K.game(options);
function firstCell(frame, point) {
  const board = frame.data.w;
  if (!board || frame.level !== 0) return null;
  const half = board.s * .45;
  return {
    x: board.ox + (point.x + .5) * board.s - half,
    y: board.oy + (point.y + .5) * board.s - half,
    w: half * 2, h: half * 2
  };
}
game.follow("#first-picture-to-sort", (frame) => firstCell(frame,levels[0].items[0]));
game.follow("#first-sorting-slot", (frame) => firstCell(frame,levels[0].docks[0]));

function sortingPictureView(frame) {
  const {w,level}=frame.data||{};
  if(!w||!level)return {token:null,parked:false};
  const cols=level.map[0].length,px=w.state.p%cols,py=Math.floor(w.state.p/cols);
  let index=w.state.items.findIndex((pos,i)=>pos<0&&w.old.items[i]>=0);
  if(index<0){
    const pending=w.state.items.map((pos,i)=>({pos,i})).filter(item=>item.pos>=0);
    pending.sort((a,b)=>Math.abs(a.pos%cols-px)+Math.abs(Math.floor(a.pos/cols)-py)
      -Math.abs(b.pos%cols-px)-Math.abs(Math.floor(b.pos/cols)-py)||a.i-b.i);
    index=pending[0]?.i??-1;
  }
  return index<0?{token:null,parked:false}:{token:level.items[index].token,parked:w.state.items[index]<0,
    group:w.state.items[index]<0?level.items[index].group:null};
}
function sortingPictureLayout(left,mapLeft,width,height,controls) {
  const boxes=[{left,top:4,width:96,height:88},{left,top:100,width:96,height:88}];
  const overlaps=(a,b)=>Math.min(a.left+a.width,b.left+b.width)>Math.max(a.left,b.left)
    &&Math.min(a.top+a.height,b.top+b.height)>Math.max(a.top,b.top);
  const painted=boxes.map(box=>({left:box.left-3,top:box.top-3,width:box.width+6,height:box.height+6}));
  return width>=420&&height>=188&&left>=4&&left+99<=mapLeft&&controls.length===7
    &&painted.every(box=>box.left>=0&&box.top>=0&&box.top+box.height<=height)
    &&!painted.some(box=>controls.some(control=>overlaps(box,control)))?boxes:null;
}
function installSortingPictureViews(options) {
  if(typeof document==='undefined')return;
  const sources={
    'marker-one':'__IMG:marker-one__','marker-many':'__IMG:marker-many__',
    'one-monkey':'__IMG:one-monkey__','two-white-horses':'__IMG:two-white-horses__',
    'one-green-bird':'__IMG:one-green-bird__','three-green-birds':'__IMG:three-green-birds__',
    'one-tiger':'__IMG:one-tiger__','one-elephant':'__IMG:one-elephant__',
    'three-elephants':'__IMG:three-elephants__','three-tigers':'__IMG:three-tigers__','one-yellow-bird':'__IMG:one-yellow-bird__'
  };
  const images=Object.fromEntries(Object.entries(sources).map(([key,src])=>{const image=new Image();image.src=src;return [key,image];}));
  const style=document.createElement('style');
  style.textContent='.monkeys-picture{position:fixed;z-index:6;pointer-events:none;box-sizing:border-box;'+
    'border:2px solid #365f4b;border-radius:7px;background:#fff4d8;width:96px;height:88px}'+
    '.monkeys-picture[hidden]{display:none!important}.monkeys-picture-anchor{position:fixed;z-index:7;pointer-events:none}'+
    '.monkeys-picture.teach-hl,.monkeys-picture-anchor.teach-hl{animation:none!important;transition:none!important;'+
    'outline:3px solid #FF6B35!important;outline-offset:0!important;box-shadow:none!important}';
  document.head.append(style);
  function canvas(id,label){
    const c=document.createElement('canvas');c.width=192;c.height=176;c.id=id;c.className='monkeys-picture';
    c.setAttribute('role','img');c.setAttribute('aria-label',label);c.setAttribute('data-registered-picture-view','animal-card');
    c.hidden=true;document.body.append(c);return c;
  }
  const item=canvas('sorting-inspected-card','车旁动物图卡的放大图'),docks=canvas('sorting-public-docks','单点图架和一组点图架');
  let decoded=false,decodeError,displayReady=false,world=null,painted={};
  Promise.all(Object.values(images).map(async image=>{await image.decode();if(!image.complete||!image.naturalWidth)throw new Error('分架图卡未能解码');}))
    .then(()=>{decoded=true;}).catch(error=>{decodeError=error;});
  const update=options.update;
  options.update=function(frame,dt){if(decodeError)throw decodeError;if(decoded&&displayReady)return update?.call(this,frame,dt);};
  function fit(c,image,x,y,w,h){
    const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight),iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;
    c.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
  }
  function paint(view){
    if(painted.item!==view.token){
      const c=item.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,192,176);c.setTransform(2,0,0,2,0,0);
      fit(c,images[view.token],3,3,90,82);item.dataset.cardToken=view.token;painted.item=view.token;
    }
    item.dataset.parked=String(view.parked);
    if(painted.docks!==view.group){
      const c=docks.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,192,176);c.setTransform(2,0,0,2,0,0);
      for(const [i,group] of ['one','many'].entries()){
        if(view.parked&&view.group===group){c.fillStyle='#d2e6ca';c.fillRect(i*48+2,4,44,80);}
        fit(c,images['marker-'+group],i*48+3,20,42,48);
      }
      painted.docks=view.group;
    }
  }
  const anchors=['#first-picture-to-sort','#first-sorting-slot'].map(selector=>{
    const node=K.$(selector);return {node,home:node.parentElement,style:node.getAttribute('style')};
  });
  function point(anchor,canvas,dock=false){
    const {node,home,style}=anchor;
    if(canvas&&!canvas.hidden){
      if(node.parentElement!==document.body)document.body.append(node);
      const r=canvas.getBoundingClientRect();node.classList.add('monkeys-picture-anchor');
      Object.assign(node.style,{left:(r.left+(dock?2:0))+'px',top:(r.top+(dock?18:0))+'px',
        width:(dock?44:r.width)+'px',height:(dock?52:r.height)+'px',transform:'none'});
    }else if(node.parentElement!==home){home.append(node);node.classList.remove('monkeys-picture-anchor');node.setAttribute('style',style||'');}
  }
  let left=58,lastControls=[];
  const drawTop=options.drawTop;
  options.drawTop=function(frame,c){
    drawTop?.call(this,frame,c);
    const board=K.stage().getBoundingClientRect(),scale=board.width/1280;
    const controls=[...document.querySelectorAll('.arc-key')].map(button=>button.getBoundingClientRect()).filter(r=>r.width&&r.height);
    if(controls.length===7)lastControls=controls;
    const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(b=>b.getBoundingClientRect()).filter(r=>r.width&&r.right<board.left);
    if(utilities.length)left=Math.max(...utilities.map(r=>r.right))+4;
    const compact=scale<.36,w=frame.data.w;
    const layout=compact&&w?sortingPictureLayout(left,board.left+w.ox*scale,innerWidth,innerHeight,lastControls):null;
    displayReady=!compact||!!layout;
    if(world!==w){world=w;painted={};}
    const clear=['#ready','#finish','#gcard'].every(id=>{const n=K.$(id);return !n||n.classList.contains('gone');});
    const visible=compact&&!!layout&&decoded&&clear&&['play','between'].includes(frame.state);
    const view=sortingPictureView(frame);
    item.hidden=docks.hidden=!visible||!view.token;
    for(const [node,top] of [[item,4],[docks,100]])Object.assign(node.style,{left:left+'px',top:top+'px'});
    if(visible&&view.token)paint(view);
    point(anchors[0],item.hidden?null:item);point(anchors[1],docks.hidden?null:docks,true);
    if(compact&&frame.auto&&frame.level===0&&frame.state==='between'&&view.parked){
      const r=item.getBoundingClientRect();
      if(item.hidden||painted.item!==view.token||r.width!==96||r.height!==88||r.left<0||r.right>innerWidth||r.bottom>innerHeight)
        throw new Error('已进图架的动物图卡尚未完整绘出');
    }
  };
}
