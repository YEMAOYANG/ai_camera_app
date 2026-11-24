const icons = {
  white2: "__IMG:two-white-horses__", white3: "__IMG:three-white-horses__", brown2: "__IMG:two-brown-horses__",
  monkey4: "__IMG:four-monkeys__", monkey3: "__IMG:three-monkeys__", yellow4: "__IMG:four-yellow-birds__",
  brown4: "__IMG:four-brown-horses__", green5: "__IMG:five-green-birds__", green6: "__IMG:six-green-birds__",
  yellow5: "__IMG:five-yellow-birds__", snake5: "__IMG:five-green-snakes__",
  sun: "__IMG:marker-sun__", leaf: "__IMG:marker-leaf__", cloud: "__IMG:marker-cloud__"
};
const goods = {
  white2: [2, "#f8e7c5", "horse"], white3: [3, "#f8e7c5", "horse"], brown2: [2, "#a75b3b", "horse"],
  monkey4: [4, "#a75b3b", "monkey"], monkey3: [3, "#a75b3b", "monkey"], yellow4: [4, "#e4b93e", "bird"],
  brown4: [4, "#a75b3b", "horse"], green5: [5, "#669b4c", "bird"], green6: [6, "#669b4c", "bird"],
  yellow5: [5, "#e4b93e", "bird"], snake5: [5, "#669b4c", "snake"]
};
const pictures = Object.fromEntries(Object.keys(goods).map((id) => {
  const image = new Image();
  image.src = icons[id];
  return [id, image];
}));
const hints = ["再听，再核对三条线索。", "图卡亮了，开到它那儿。"];
const makeCues = (steps) => ({goal: steps[0], steps, hint: "delivery-hint", hint2: "delivery-help", praise: "delivery-praise"});

K.ready({title: "听完整口令再送图", sub: "先找相符的图卡，再用方向箭头开车。停稳后点方键拿取或交付。"});

const options = K.gameTemplates.listenDelivery({
  voiceLead: true, stepVoiceLead: true,
  cues: [
    makeCues(["pick-white-two", "to-sun", "pick-white-three", "to-leaf"]),
    makeCues(["pick-monkey-four", "to-leaf", "pick-yellow-four", "to-cloud", "pick-brown-four", "to-sun"]),
    makeCues(["pick-green-five", "to-cloud", "pick-green-six", "to-sun", "pick-yellow-five", "to-leaf"])
  ],
  art: {
    backdrop: "__IMG:delivery-court__", sticker: "__IMG:monkey-badge__",
    frames: ["__IMG:zoo-rover__", "__IMG:zoo-rover__", "__IMG:obstacle-rover__"], icons
  },
  doneText: "三条线索都找对，动物图卡送到了！",
  levels: [
    {pickup: [["white2",4],["brown2",2],["white3",6]],
      drop: [["sun",4],["leaf",2]], orders: [["white2","sun"],["white3","leaf"]],
      lanes: [{row:2,speed:.72,spacing:5.7,phase:1.3}], step:.35, hints},
    {pickup: [["monkey4",2],["yellow4",4],["monkey3",6],["brown4",8]],
      drop: [["sun",1],["leaf",4],["cloud",7]], orders: [["monkey4","leaf"],["yellow4","cloud"],["brown4","sun"]],
      lanes: [{row:1,speed:.88,spacing:5.1,phase:1.6},{row:3,speed:-1.14,spacing:4.9,phase:2.2}], step:.30, hints},
    {pickup: [["green5",2],["yellow5",4],["green6",6],["snake5",8]],
      drop: [["cloud",1],["sun",4],["leaf",7]], orders: [["green5","cloud"],["green6","sun"],["yellow5","leaf"]],
      lanes: [{row:1,speed:1.2,spacing:4.9,phase:2.2},{row:2,speed:-1.35,spacing:4.6,phase:.4},{row:3,speed:1.47,spacing:4.9,phase:1.5}], step:.26, hints}
  ]
});

const paint = (context, x, y, width, height, radius, fill) => {
  context.fillStyle = fill;
  K.draw.rr(context, x, y, width, height, radius);
  context.fill();
};
const cardTop = (i) => 94 + i * 122;

function fallbackCard(context, id, left, top) {
  const [n,color,animal] = goods[id];
  const rows = n > 3 ? 2 : 1;
  const cols = Math.ceil(n / rows);
  for (let i = 0; i < n; i += 1) {
    const x = left + 106 + (i % cols - (cols - 1) / 2) * 45;
    const y = top + 54 + (Math.floor(i / cols) - (rows - 1) / 2) * 38;
    context.fillStyle = color;
    if (animal === "snake") {
      context.strokeStyle = color;
      context.lineWidth = 7;
      context.beginPath();
      context.moveTo(x - 14,y + 7);
      context.bezierCurveTo(x - 7,y - 17,x + 1,y + 17,x + 14,y - 6);
      context.stroke();
    } else {
      K.draw.circle(context,x,y,11);
      if (animal === "monkey") {
        K.draw.circle(context,x - 10,y - 7,5);
        K.draw.circle(context,x + 10,y - 7,5);
      }
      if (animal === "horse") paint(context,x + 4,y - 13,12,14,3,color);
      if (animal === "bird") paint(context,x + 7,y - 5,10,5,2,"#8b5c3b");
    }
  }
}

const draw = options.draw;
options.draw = (frame, context) => {
  draw(frame,context);
  const {w: world, level} = frame.data;
  if (!world) return;
  level.pickup.forEach(([id], i) => {
    const y = cardTop(i);
    const selected = world.help && world.carried === null && id === level.orders[world.order]?.[0];
    paint(context, 19, y, 212, 110, 17, selected ? "#ffd474" : "#517761");
    paint(context, 25, y + 6, 200, 98, 12, "#f7edcf");
    const pic = pictures[id];
    if (pic.naturalWidth) context.drawImage(pic, 30, y + 9, 190, 92);
    else fallbackCard(context,id,19,y);
  });
};
options.onState = (_frame, state) => {
  if (state.demo === false) K.$$(".teach-hl").forEach((anchor) => anchor.classList.remove("teach-hl"));
};

installDeliveryPictureViews(options);
const game = K.game(options);
game.follow("#first-listening-card", () => ({x: 19, y: cardTop(0), w: 212, h: 110}));
game.follow("#first-loading-bay", () => ({x: 602, y: 497, w: 76, h: 78}));
game.follow("#delivery-replay-anchor", () => {
  const button = K.$(".arc-voice");
  return button && button.offsetWidth ? K.pos(button) : null;
});

// The large pictures inspect the public bay beside the car, never the answer
// in orders. A carried picture requires the actual successful pickup state.
function deliveryPictureView(frame) {
  const {w,level}=frame.data||{};
  if(!w||!level)return {station:null,alternate:null,carried:null};
  const stations=[...w.goods.entries()].map(([id,col])=>({id,col}));
  stations.sort((a,b)=>Math.abs(a.col-w.col)-Math.abs(b.col-w.col)||a.col-b.col);
  const inspecting=w.carried===null&&w.row===4;
  return {station:inspecting?stations[0]:null,alternate:inspecting?stations[1]:null,carried:w.carried};
}
function deliveryPictureLayout(left,mapLeft,width,height,controls) {
  const boxes=[{left,top:4,width:96,height:88},{left,top:100,width:96,height:88}];
  const overlaps=(a,b)=>Math.min(a.left+a.width,b.left+b.width)>Math.max(a.left,b.left)
    &&Math.min(a.top+a.height,b.top+b.height)>Math.max(a.top,b.top);
  const painted=boxes.map(box=>({left:box.left-3,top:box.top-3,width:box.width+6,height:box.height+6}));
  return width>=420&&height>=188&&left>=4&&left+99<=mapLeft&&controls.length===7
    &&painted.every(box=>box.left>=0&&box.top>=0&&box.top+box.height<=height)
    &&!painted.some(box=>controls.some(control=>overlaps(box,control)))?boxes:null;
}
function installDeliveryPictureViews(options) {
  if(typeof document==='undefined')return;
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
  const station=canvas('delivery-inspected-card','车旁取货点的动物图卡放大图');
  const alternate=canvas('delivery-neighbor-card','相邻取货点的动物图卡放大图');
  const carried=canvas('delivery-carried-card','实际放在车上的动物图卡');
  const rover=new Image();rover.src='__IMG:zoo-rover__';
  let decoded=false,decodeError,displayReady=false,world=null,painted={};
  Promise.all([...Object.values(pictures),rover].map(async image=>{
    await image.decode();if(!image.complete||!image.naturalWidth)throw new Error('动物图卡未能解码');
  })).then(()=>{decoded=true;}).catch(error=>{decodeError=error;});
  const update=options.update;
  options.update=function(frame,dt){if(decodeError)throw decodeError;if(decoded&&displayReady)return update?.call(this,frame,dt);};
  function fit(c,image,x,y,w,h){
    const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight),iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;
    c.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
  }
  function paint(node,id,onCar=false){
    const key=id+':'+onCar;if(painted[node.id]===key)return;
    const c=node.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,192,176);c.setTransform(2,0,0,2,0,0);
    if(onCar){fit(c,pictures[id],3,3,90,48);fit(c,rover,22,43,52,40);}
    else fit(c,pictures[id],3,3,90,82);
    node.dataset.cardToken=id;painted[node.id]=key;
  }
  const anchor=K.$('#first-listening-card'),home=anchor.parentElement,oldStyle=anchor.getAttribute('style');
  function point(node){
    if(node&&!node.hidden){
      if(anchor.parentElement!==document.body)document.body.append(anchor);
      const r=node.getBoundingClientRect();anchor.classList.add('monkeys-picture-anchor');
      Object.assign(anchor.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',transform:'none'});
    }else if(anchor.parentElement!==home){home.append(anchor);anchor.classList.remove('monkeys-picture-anchor');anchor.setAttribute('style',oldStyle||'');}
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
    const compact=scale<.36;
    const layout=compact?deliveryPictureLayout(left,board.left+239*scale,innerWidth,innerHeight,lastControls):null;
    displayReady=!compact||!!layout;
    if(world!==frame.data.w){world=frame.data.w;painted={};carried.classList.remove('teach-hl');}
    const clear=['#ready','#finish','#gcard'].every(id=>{const n=K.$(id);return !n||n.classList.contains('gone');});
    const visible=compact&&!!layout&&decoded&&clear&&['play','between'].includes(frame.state);
    const view=deliveryPictureView(frame);
    for(const [node,index] of [[station,0],[alternate,1],[carried,1]])Object.assign(node.style,{left:left+'px',top:(index?100:4)+'px'});
    station.hidden=!visible||!view.station;alternate.hidden=!visible||!view.alternate;carried.hidden=!visible||!view.carried;
    if(!station.hidden)paint(station,view.station.id);
    if(!alternate.hidden)paint(alternate,view.alternate.id);
    if(!carried.hidden)paint(carried,view.carried,true);
    point(station.hidden?null:station);
    if(compact&&frame.auto&&frame.level===0&&frame.state==='between'&&view.carried){
      const r=carried.getBoundingClientRect();
      if(carried.hidden||painted[carried.id]!==view.carried+':true'||r.width!==96||r.height!==88
        ||r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)throw new Error('车上动物图卡尚未完整绘出');
      if(!carried.classList.contains('teach-hl'))K.highlight('#delivery-carried-card');
    }
    if(visible&&view.station){
      c.save();c.lineWidth=2/scale;c.strokeStyle='#2c7085';
      c.strokeRect(253+(view.station.col+.5)*86-38,149+4.5*86-39,76,78);c.restore();
    }
  };
}
