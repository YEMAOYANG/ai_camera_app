K.ready({title:'送补灯，验总数',sub:'看总量，选能与九合起来的那包灯，再过车道送到对应货台。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:join-fourteen__';},{once:true});

const goods={
  'r-2':'__IMG:tile-left-2__','r-3':'__IMG:tile-left-3__','r-4':'__IMG:tile-left-4__',
  'r-5':'__IMG:tile-left-5__','r-6':'__IMG:tile-left-6__',
};
const totals={
  't-11':'__IMG:delivery-total-11__','t-12':'__IMG:delivery-total-12__','t-13':'__IMG:delivery-total-13__',
  't-14':'__IMG:delivery-total-14__','t-15':'__IMG:delivery-total-15__',
};
const jobSources={
  't-11':'__IMG:delivery-job-11__','t-12':'__IMG:delivery-job-12__','t-13':'__IMG:delivery-job-13__',
  't-14':'__IMG:delivery-job-14__','t-15':'__IMG:delivery-job-15__',
};
const proofSources={
  't-11':'__IMG:delivery-proof-11__','t-12':'__IMG:delivery-proof-12__','t-13':'__IMG:delivery-proof-13__',
  't-14':'__IMG:delivery-proof-14__','t-15':'__IMG:delivery-proof-15__',
};
function pictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const image=new Image();image.src=src;return [key,image];
  }));
}
const jobs=pictures(jobSources),proof=pictures(proofSources);
const hints=['先认左边这单，别只盯着最近的货物。','左图九盏已在灯站，数清空位才知道缺几盏。'];
const cue={hint:'cart-hint',hint2:'cart-help',praise:'cart-praise'};
function level(step,pickup,drop,orderTotals,lanes){
  return {step,pickup,drop,lanes,hints,orders:orderTotals.map(total=>['r-'+(total-9),'t-'+total])};
}
const options=K.gameTemplates.listenDelivery({
  art:{backdrop:'__IMG:delivery-lane__',frames:['__IMG:delivery-empty__','__IMG:delivery-loaded__','__IMG:passing-cart__'],
    sticker:'__IMG:festival-rosette__',icons:{...goods,...totals}},
  voiceLead:true,cues:[{...cue,goal:'cart-first'},{...cue,goal:'cart-second'},{...cue,goal:'cart-third'}],
  levels:[
    level(.34,[['r-2',5],['r-3',4],['r-4',2]],[['t-11',5],['t-12',3],['t-13',7]],[11],
      [{row:2,speed:.85,phase:1.8,spacing:5.2}]),
    level(.30,[['r-5',2],['r-3',6],['r-4',4]],[['t-14',6],['t-12',2],['t-13',4]],[14,12],
      [{row:2,speed:1.1,phase:1.1,spacing:4.8},{row:3,speed:-.78,phase:2.8,spacing:5.5}]),
    level(.27,[['r-4',3],['r-6',6],['r-2',2],['r-5',4]],
      [['t-13',7],['t-15',3],['t-11',1],['t-14',5]],[13,15,11],
      [{row:1,speed:1.14,phase:2.1,spacing:5.1},{row:3,speed:-1.22,phase:3.3,spacing:5.4}]),
  ],doneText:'补上的灯和九盏合回目标总量！',
});
function panel(context,image,x,y,width,height){
  if(!image?.complete||!image.naturalWidth)return;
  context.fillStyle='#2e5343';
  K.draw.rr(context,x,y,width,height,14);context.fill();
  const scale=Math.min((width-12)/image.naturalWidth,(height-12)/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}
options.drawTop=(game,context)=>{
  const {w,level}=game.data;
  if(!w)return;
  const order=level.orders[w.order];
  const delivered=level.orders[w.order-1];
  if(order)panel(context,jobs[order[1]],43,218,169,164);
  if(delivered&&w.delivered.get(delivered[1])===delivered[0])panel(context,proof[delivered[1]],1058,372,167,149);
};
// The foreground copies only public station pictures and the car's actual
// carried state. It cannot manufacture a pickup or choose the child's answer.
function deliveryLampView(game,teacherTarget=false){
  const {w,level}=game.data||{};
  if(!w||!level)return {job:null,station:null,carried:null,delivered:null};
  const order=level.orders[w.order];
  const stations=[...w.goods.entries()].map(([key,col])=>({key,col}));
  const teacherCol=game.auto&&teacherTarget&&order?w.goods.get(order[0]):null;
  const col=Number.isInteger(teacherCol)?teacherCol:w.col;
  stations.sort((a,b)=>Math.abs(a.col-col)-Math.abs(b.col-col)||a.col-b.col);
  const besideGoods=w.row===4||(game.auto&&teacherTarget);
  const station=w.carried===null&&besideGoods?stations[0]||null:null;
  const delivered=level.orders.slice(0,w.order).findLast(([good,total])=>w.delivered.get(total)===good);
  return {job:order?.[1]||null,station,carried:w.carried,
    delivered:delivered?.[1]||null,heading:w.heading};
}
async function decodeDeliveryPictures(images){
  await Promise.all(images.map(async image=>{
    await image.decode();
    if(!image.complete||!image.naturalWidth||!image.naturalHeight)throw new Error('灯图未能解码');
  }));
  return true;
}
function deliveryForegroundLayout(left,mapLeft,width,height,controls){
  const job={left,top:4,width:96,height:96},parcel={left,top:102,width:96,height:86};
  const overlap=(a,b)=>Math.min(a.left+a.width,b.left+b.width)>Math.max(a.left,b.left)
    &&Math.min(a.top+a.height,b.top+b.height)>Math.max(a.top,b.top);
  if(width<420||height<188||left<4||left+96>mapLeft||parcel.top+parcel.height>height
    ||controls.length!==7||[job,parcel].some(box=>controls.some(control=>overlap(box,control))))return null;
  return {job,parcel};
}
function installDeliveryLampForeground(options){
  if(typeof document==='undefined'||!document.body)return;
  const style=document.createElement('style');
  style.textContent='body > .lamp-picture-view{position:fixed;box-sizing:border-box;z-index:6;pointer-events:none;'+
    'background:#fff2d5;border:2px solid #365f4b;border-radius:7px}'+
    'body > .lamp-picture-view[hidden]{display:none!important}'+
    'body > .lamp-picture-anchor{position:fixed;z-index:7;pointer-events:none}'+
    '#lamp-carried-public.teach-hl{animation:none!important;outline:3px solid #FF6B35!important;outline-offset:0!important;border-radius:7px}';
  document.head.append(style);
  function make(id,height){
    const canvas=document.createElement('canvas');canvas.width=192;canvas.height=height*2;
    canvas.id=id;canvas.className='lamp-picture-view';canvas.setAttribute('role','img');
    canvas.setAttribute('data-registered-picture-view','lamp-quantity');canvas.hidden=true;
    Object.assign(canvas.style,{width:'96px',height:height+'px'});document.body.append(canvas);return canvas;
  }
  const task=make('lamp-delivery-public-job',96),station=make('lamp-delivery-public-station',86),carried=make('lamp-carried-public',86);
  station.style.borderColor='#2c7085';
  const goodsPictures=pictures(goods),carrierPicture=new Image();carrierPicture.src='__IMG:delivery-loaded__';
  let decoded=false,decodeError=null,displayReady=false;
  decodeDeliveryPictures([...Object.values(jobs),...Object.values(proof),...Object.values(goodsPictures),carrierPicture])
    .then(()=>{decoded=true;}).catch(error=>{decodeError=error;});
  const update=options.update;
  options.update=function(game,dt){
    if(decodeError)throw decodeError;
    if(!decoded||!displayReady)return;
    return update?.call(this,game,dt);
  };
  const marker=K.$('#delivery-job'),markerParent=marker.parentElement,markerCss=marker.getAttribute('style');
  function moveMarker(canvas){
    if(canvas&&!canvas.hidden){
      const r=canvas.getBoundingClientRect();if(marker.parentElement!==document.body)document.body.append(marker);
      marker.classList.add('lamp-picture-anchor');Object.assign(marker.style,{left:r.left+'px',top:r.top+'px',
        width:r.width+'px',height:r.height+'px',transform:'none'});
    }else if(marker.parentElement!==markerParent){
      markerParent.append(marker);marker.classList.remove('lamp-picture-anchor');marker.setAttribute('style',markerCss);
    }
  }
  function fit(c,image,x,y,width,height){
    if(!image?.complete||!image.naturalWidth)return false;
    const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    c.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);return true;
  }
  function paint(canvas,image,label){
    const h=canvas.height/2,c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,192,canvas.height);c.setTransform(2,0,0,2,0,0);
    canvas.setAttribute('aria-label',label);return fit(c,image,4,4,88,h-8);
  }
  function paintCar(view){
    const c=carried.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,192,172);c.setTransform(2,0,0,2,0,0);
    if(!view.carried)return paint(carried,proof[view.delivered],'已经送到货台的灯和目标总量');
    const image=goodsPictures[view.carried];if(!image?.complete||!carrierPicture.complete)return false;
    c.strokeStyle='#2c7085';c.lineWidth=1.5;c.beginPath();c.moveTo(51,39);c.lineTo(55,39);c.lineTo(55,62);c.lineTo(68,62);c.stroke();
    const good=fit(c,image,3,5,48,70);
    c.save();if(view.heading==='left'){c.translate(148,0);c.scale(-1,1);}
    const car=fit(c,carrierPicture,54,5,40,76);c.restore();
    carried.setAttribute('aria-label','车上这包灯的放大图');return good&&car;
  }
  let lastLeft=null,lastControls=[],world=null,pointedWorld=null;
  let painted={job:null,station:null,carried:null};
  function once(slot,key,draw){
    if(painted[slot]===key)return true;
    if(!draw())return false;
    painted[slot]=key;return true;
  }
  const drawTop=options.drawTop;
  options.drawTop=function(game,c){
    const board=K.stage().getBoundingClientRect(),scale=board.width/1280;
    const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(b=>b.getBoundingClientRect())
      .filter(r=>r.width>0&&r.height>0&&r.right<board.left);
    if(utilities.length)lastLeft=Math.max(...utilities.map(r=>r.right))+4;
    const controls=[...document.querySelectorAll('.arc-key')].map(button=>button.getBoundingClientRect())
      .filter(rect=>rect.width>0&&rect.height>0).map(({left,top,width,height})=>({left,top,width,height}));
    if(controls.length===7)lastControls=controls;
    const left=lastLeft??Math.max(4,board.left-60);
    const compact=innerWidth>=420&&innerHeight>=188&&scale<.36;
    const layout=compact?deliveryForegroundLayout(left,board.left+253*scale,innerWidth,innerHeight,lastControls):null;
    displayReady=!compact||!!layout;
    const clear=['#ready','#finish','#gcard'].every(id=>{const node=K.$(id);return !node||node.classList.contains('gone');});
    const visible=compact&&!!layout&&decoded&&clear&&['play','between'].includes(game.state);
    const target=K.$('#game-target');
    const view=deliveryLampView(game,game.auto&&target?.classList.contains('teach-hl'));
    if(world!==game.data.w){
      world=game.data.w;painted={job:null,station:null,carried:null};pointedWorld=null;
      carried.classList.remove('teach-hl');
      for(const canvas of [task,station,carried])canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    }
    if(!compact)drawTop?.call(this,game,c);
    Object.assign(task.style,{left:left+'px',top:'4px'});
    Object.assign(station.style,{left:left+'px',top:'102px'});
    Object.assign(carried.style,{left:left+'px',top:'102px'});
    task.hidden=!visible||!view.job||!once('job',view.job,()=>paint(task,jobs[view.job],'灯站需要的总量和已经在站里的九盏灯'));
    station.hidden=!visible||!view.station||!once('station',view.station.key,()=>paint(station,goodsPictures[view.station.key],'蓝框货物里的灯数'));
    const carriedKey=view.carried?'carried:'+view.carried+':'+(view.heading==='left'):view.delivered?'delivered:'+view.delivered:null;
    carried.hidden=!visible||!!view.station||!carriedKey||!once('carried',carriedKey,()=>paintCar(view));
    if(compact&&game.auto&&game.level===0&&game.state==='between'&&view.carried){
      // K.game acknowledges a successful draw cycle only after this callback.
      // Do not let that cycle confirm a missing or clipped carried picture.
      const r=carried.getBoundingClientRect();
      if(carried.hidden||painted.carried!==carriedKey||r.width!==96||r.height!==86
        ||r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)throw new Error('载灯图尚未完整绘出');
      if(pointedWorld!==world){K.highlight('#lamp-carried-public');pointedWorld=world;}
    }
    if(visible&&view.station&&scale>0){
      c.save();c.lineWidth=2/scale;c.strokeStyle='#2c7085';c.strokeRect(253+(view.station.col+.5)*86-38,149+4.5*86-39,76,78);c.restore();
    }
    if(visible&&view.carried&&scale>0){
      const {w}=game.data,x=253+(w.vx+.5)*86,y=149+(w.vy+.5)*86+22*Math.max(0,1-Math.min(w.vy,4-w.vy));
      c.save();c.lineWidth=2/scale;c.strokeStyle='#2c7085';c.strokeRect(x-28,y-28,56,56);c.restore();
    }
    moveMarker(task.hidden?null:task);
  };
}
installDeliveryLampForeground(options);
K.game(options);
K.$('[data-arc-input=action]').id='load-lamps';
const setState=K.onState;
K.onState=(state,content)=>{
  setState(state,content);
  if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');
};
