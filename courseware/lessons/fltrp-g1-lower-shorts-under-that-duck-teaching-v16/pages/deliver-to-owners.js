K.ready({"title": "听两句，帮衣服找主人", "sub": "先听取什么，再听送给谁。"});

const shoreOptions=K.gameTemplates.listenDelivery({
  "art": {
    "backdrop": "__IMG:shore-stage__",
    "sticker": "__IMG:shore-sticker__",
    "frames": [
      "__IMG:shore-van__",
      "__IMG:shore-van-run__",
      "__IMG:shore-traffic__"
    ],
    "icons": {
      "under": "__IMG:shore-pick-under__",
      "beside": "__IMG:shore-pick-beside__",
      "navy": "__IMG:shore-navy-pair__",
      "socks": "__IMG:shore-socks__",
      "leo": "__IMG:shore-leo__",
      "nina": "__IMG:shore-nina__"
    }
  },
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "衣物都送回来了！",
  "cues": [
    {
      "goal": "under",
      "steps": [
        "under",
        "her-shorts"
      ],
      "hint": "route-hint",
      "hint2": "route-help",
      "praise": "route-good"
    },
    {
      "goal": "navy",
      "steps": [
        "navy",
        "her-shoes",
        "socks",
        "his-socks"
      ],
      "hint": "route-hint",
      "hint2": "route-help",
      "praise": "route-good"
    },
    {
      "goal": "under",
      "steps": [
        "under",
        "her-shorts",
        "socks",
        "his-socks",
        "navy",
        "her-shoes"
      ],
      "hint": "route-hint",
      "hint2": "route-help",
      "praise": "route-good"
    }
  ],
  "levels": [
    {
      "pickup": [
        [
          "under",
          3
        ],
        [
          "beside",
          4
        ],
        [
          "navy",
          7
        ]
      ],
      "drop": [
        [
          "leo",
          2
        ],
        [
          "nina",
          6
        ]
      ],
      "orders": [
        [
          "under",
          "nina"
        ]
      ],
      "step": 0.33,
      "lanes": [
        {
          "row": 2,
          "speed": 0.87,
          "spacing": 5.8,
          "phase": 0
        }
      ],
      "hints": [
        "先听清衣物。要是说了鸭子，再核对位置。",
        "停一停重听，再看发亮的图。"
      ]
    },
    {
      "pickup": [
        [
          "navy",
          2
        ],
        [
          "socks",
          5
        ],
        [
          "beside",
          7
        ]
      ],
      "drop": [
        [
          "leo",
          2
        ],
        [
          "nina",
          6
        ]
      ],
      "orders": [
        [
          "navy",
          "nina"
        ],
        [
          "socks",
          "leo"
        ]
      ],
      "step": 0.28,
      "lanes": [
        {
          "row": 1,
          "speed": -1.12,
          "spacing": 5,
          "phase": 2
        },
        {
          "row": 3,
          "speed": 1.22,
          "spacing": 4.8,
          "phase": 1
        }
      ],
      "hints": [
        "先听清衣物。要是说了鸭子，再核对位置。",
        "停一停重听，再看发亮的图。"
      ]
    },
    {
      "pickup": [
        [
          "beside",
          1
        ],
        [
          "under",
          3
        ],
        [
          "navy",
          5
        ],
        [
          "socks",
          8
        ]
      ],
      "drop": [
        [
          "leo",
          2
        ],
        [
          "nina",
          6
        ]
      ],
      "orders": [
        [
          "under",
          "nina"
        ],
        [
          "socks",
          "leo"
        ],
        [
          "navy",
          "nina"
        ]
      ],
      "step": 0.23,
      "lanes": [
        {
          "row": 1,
          "speed": 1.2,
          "spacing": 4.8,
          "phase": 0
        },
        {
          "row": 2,
          "speed": -1.42,
          "spacing": 4.7,
          "phase": 1
        },
        {
          "row": 3,
          "speed": 1.51,
          "spacing": 4.8,
          "phase": 4
        }
      ],
      "hints": [
        "先听清衣物。要是说了鸭子，再核对位置。",
        "停一停重听，再看发亮的图。"
      ]
    }
  ]
});

// These course pictures expose only actual public game state. The approved
// template still owns input, collision, scoring, hints, pilot and reset.
function shoreOverlaps(a,b){return Math.min(a.left+a.width,b.left+b.width)>Math.max(a.left,b.left)&&Math.min(a.top+a.height,b.top+b.height)>Math.max(a.top,b.top);}
function shoreLayout(kind,board,width,height,controls,protectedBoxes=[]){
  if(!['catch','delivery'].includes(kind)||!board||!Number.isFinite(board.left)||!Number.isFinite(board.width)||board.width<=0)return null;
  const count=kind==='catch'?5:7,w=kind==='catch'?64:96;
  if(controls.length!==count||width<420||height<188||controls.some(r=>!['left','top','right','bottom','width','height'].every(k=>Number.isFinite(r[k]))||r.width<44||r.height<44))return null;
  const utilities=controls.filter(r=>r.right<board.left);
  if(utilities.length!==2)return null;
  const left=Math.max(...utilities.map(r=>r.right))+4;
  const inkLeft=board.left+(kind==='catch'?44:253)*board.width/1280;
  const clear=(boxes,obstacles)=>boxes.every(b=>b.left>=0&&b.top>=0&&b.left+b.width<=Math.min(width,inkLeft)&&b.top+b.height<=height&&obstacles.every(c=>!shoreOverlaps(b,c)))&&!shoreOverlaps(boxes[0],boxes[1]);
  const boxes=[{left,top:4,width:w,height:86},{left,top:102,width:w,height:86}];
  // Preserve the accepted vertical rail layout exactly when it still fits.
  if(clear(boxes,controls))return {left,width:w,boxes};
  // Native may legally put the two utilities beside each other. The original
  // pictures then use the free band above them, without moving a control or
  // covering the game objects/landing area or the visible HUD foreground.
  if(Math.abs(utilities[0].top-utilities[1].top)>1)return null;
  const upper=Math.min(...utilities.map(r=>r.top));
  const horizontal=[{left:4,top:4,width:w,height:86,insetHighlight:true},{left:4+w+8,top:Math.max(4,upper-86),width:w,height:86,insetHighlight:true}];
  if(!clear(horizontal,[...controls,...protectedBoxes]))return null;
  return {left:4,width:w,boxes:horizontal};
}
async function shoreDecode(images){
  await Promise.all(images.map(async image=>{await image.decode();if(!image.complete||!image.naturalWidth||!image.naturalHeight)throw new Error('衣物图片未能解码');}));return true;
}
function shoreOpaquePixels(data){let count=0;for(let i=3;i<data.length;i+=4)if(data[i]>=32)count++;return count;}
function shoreImageInk(el,x,y,w,h){return shoreOpaquePixels(el.getContext('2d').getImageData(x*2,y*2,w*2,h*2).data);}
function shorePictures(sources){return Object.fromEntries(Object.entries(sources).map(([key,src])=>{const image=new Image();image.src=src;return [key,image];}));}
function shoreFit(c,image,x,y,width,height,mirror=false){
  if(!image?.complete||!image.naturalWidth)return false;
  const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  c.save();if(mirror){c.translate(2*x+width,0);c.scale(-1,1);}
  c.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);c.restore();return true;
}
function shoreWorldBox(board,box){
  if(!box)return null;
  return {left:board.left+box.left*board.width/1280,top:board.top+box.top*board.height/720,width:box.width*board.width/1280,height:box.height*board.height/720};
}
function shoreTeacherBox(rect,viewport,active){
  if(!active||!rect||!['left','top','width','height'].every(k=>Number.isFinite(rect[k]))||rect.width<=0||rect.height<=0||rect.left<0||rect.top<0||rect.left+rect.width>viewport.width+.5||rect.top+rect.height>viewport.height+.5)return null;
  return {left:rect.left,top:rect.top,width:rect.width,height:rect.height};
}
function shoreTeacherPhase(game){
  if(!game.auto||game.autoLoop!==true||game.level!==0)return null;
  return game.state==='play'?'prepare':game.state==='between'?'result':null;
}
function shoreCargoPlan(carried,heading){
  const name=carried==='under'||carried==='beside'?'shorts':carried;
  const crops={shorts:[16,66,351,274],navy:[13,70,335,130],socks:[13,40,335,190]};
  if(!crops[name])return null;
  return {name,mirror:heading==='left',vehicleCrop:[34,96,309,233],
    vehicle:{left:3,top:8,width:90,height:68},
    bay:{left:7,top:11,width:46,height:34},
    goods:{left:8.5,top:12.5,width:43,height:31},crop:crops[name]};
}
function shoreFitCrop(c,image,crop,rect){
  if(!image?.complete||!image.naturalWidth||!image.naturalHeight||
    crop[0]<0||crop[1]<0||crop[0]+crop[2]>image.naturalWidth||crop[1]+crop[3]>image.naturalHeight)return false;
  const scale=Math.min(rect.width/crop[2],rect.height/crop[3]);
  const width=crop[2]*scale,height=crop[3]*scale;
  c.drawImage(image,...crop,rect.left+(rect.width-width)/2,rect.top+(rect.height-height)/2,width,height);return true;
}
function shorePaintCargo(c,images,plan){
  if(!plan)return false;
  c.save();if(plan.mirror){c.translate(96,0);c.scale(-1,1);}
  const vehicle=shoreFitCrop(c,images.van,plan.vehicleCrop,plan.vehicle);
  c.save();c.beginPath();c.rect(plan.bay.left,plan.bay.top,plan.bay.width,plan.bay.height);c.clip();
  const goods=shoreFitCrop(c,images[plan.name],plan.crop,plan.goods);c.restore();
  c.strokeStyle='#315c49';c.lineWidth=1.5;c.strokeRect(plan.bay.left,plan.bay.top,plan.bay.width,plan.bay.height);
  c.restore();return vehicle&&goods;
}
function shoreCargoPlacement(board,viewport,controls){
  const box={left:board.left+1140*board.width/1280-48,top:board.top+277*board.height/720-43,width:96,height:86};
  if(!shoreTeacherBox(box,viewport,true)||controls.length!==7||controls.some(r=>shoreOverlaps(box,r)))return null;
  return box;
}
function shoreOwnerWorldBox(game){
  const columns=[...(game.data?.w?.recipients?.values?.()||[])];
  if(!columns.length||!columns.every(Number.isInteger))return null;
  const left=253+(Math.min(...columns)+.5)*86-38;
  return {left,top:149+.5*86-39,width:(Math.max(...columns)-Math.min(...columns))*86+76,height:78};
}
function shoreOwnerPortraitBox(box){return {left:box.left+49,top:box.top+5,width:43,height:50,insetHighlight:box.insetHighlight};}
function shoreForeground(kind,options,setup){
  if(typeof document==='undefined'||!document.body)return;
  const style=document.createElement('style');style.textContent='body > .shore-picture{position:fixed;z-index:6;box-sizing:border-box;pointer-events:none;background:#fff3d8;border:2px solid #315c49;border-radius:7px}body > .shore-picture[hidden]{display:none!important}body > .shore-anchor{position:fixed;z-index:7;pointer-events:none;opacity:1!important;background:transparent!important}body > .shore-anchor[hidden]{display:none!important}.shore-picture.teach-hl,.shore-anchor.teach-hl{animation:none!important;outline:3px solid #ff6b35!important;outline-offset:0!important;border-radius:6px}body > .shore-picture[data-shore-inset-highlight].teach-hl,body > .shore-anchor[data-shore-inset-highlight].teach-hl{outline-offset:-3px!important}';document.head.append(style);
  const w=kind==='catch'?64:96;
  function canvas(id,label){const el=K.$('#'+id)||document.createElement('canvas');el.id=id;el.className='shore-picture';el.width=w*2;el.height=172;el.hidden=true;el.setAttribute('role','img');el.setAttribute('aria-label',label);el.setAttribute('data-registered-picture-view','shore-clothes');Object.assign(el.style,{width:w+'px',height:'86px'});document.body.append(el);return el;}
  function anchor(id){const el=K.$('#'+id)||document.createElement('span');el.id=id;el.className='shore-anchor';el.setAttribute('aria-hidden','true');document.body.append(el);return el;}
  function place(el,r){Object.assign(el.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',transform:'none'});if(r.insetHighlight)el.setAttribute('data-shore-inset-highlight','');else el.removeAttribute('data-shore-inset-highlight');}
  function teacherAnchor(id){const el=anchor(id);el.hidden=true;el.setAttribute('data-shore-teacher-anchor','');return el;}
  function pointTeacher(el,picture,entity,active,{compact,board}){
    let rect=null;
    const pictureSpace=compact||picture?.hasAttribute('data-shore-wide-picture');
    if(pictureSpace){if(picture&&!picture.hidden)rect=picture.getBoundingClientRect();}
    else if(typeof entity==='string')rect=K.$(entity)?.getBoundingClientRect();
    else rect=shoreWorldBox(board,entity);
    const box=shoreTeacherBox(rect,{width:innerWidth,height:innerHeight},active);
    el.hidden=!box;
    el.dataset.shoreAnchorFor=pictureSpace?'#'+picture.id:typeof entity==='string'?entity:'actual-game-canvas-entity';
    if(box)place(el,{...box,insetHighlight:compact&&picture?.hasAttribute('data-shore-inset-highlight')});
    return !!box;
  }
  function paint(el,draw){const c=el.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,el.width,el.height);c.setTransform(2,0,0,2,0,0);return draw(c,w,86);}
  function complete(el){const r=el.getBoundingClientRect();return !el.hidden&&r.width===w&&r.height===86&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;}
  const api=setup({canvas,anchor,teacherAnchor,pointTeacher,place,paint,complete,width:w});
  let decoded=false,decodeError=null,ready=false,lastControls=[],world=null;
  shoreDecode(api.images).then(()=>{decoded=true;}).catch(error=>{decodeError=error;});
  const update=options.update,drawTop=options.drawTop;
  options.update=function(game,dt){if(decodeError)throw decodeError;if(!decoded||!ready)return;return update?.call(this,game,dt);};
  options.drawTop=function(game,c){
    const board=K.stage().getBoundingClientRect(),scale=board.width/1280;
    const controls=[...document.querySelectorAll('.arc-key')].map(el=>el.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0).map(({left,top,right,bottom,width,height})=>({left,top,right,bottom,width,height}));
    if(controls.length===(kind==='catch'?5:7))lastControls=controls;
    const compact=innerWidth>=420&&innerHeight>=188&&scale<.36;
    const hud=[...document.querySelectorAll('#hud > .chip,#hud > #dots > i,#hud > #stars')].filter(el=>getComputedStyle(el).visibility==='visible'&&Number(getComputedStyle(el).opacity)>0).map(el=>el.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
    const layout=compact?shoreLayout(kind,board,innerWidth,innerHeight,lastControls,hud):null;
    ready=!compact||!!layout;
    const clear=['#ready','#finish','#gcard'].every(id=>{const n=K.$(id);return !n||n.classList.contains('gone');});
    const visible=compact&&!!layout&&decoded&&clear&&['play','between'].includes(game.state);
    if(world!==game.data.w){world=game.data.w;api.reset();}
    if(!compact)drawTop?.call(this,game,c);
    api.draw(game,c,{visible,sceneVisible:decoded&&clear&&ready&&['play','between'].includes(game.state),layout,board,scale,compact,teacherVisible:decoded&&clear&&ready&&!!shoreTeacherPhase(game),controls:lastControls});
  };
}

function shoreDeliveryView(game,ownerTeaching=false,stationTeaching=false){
  const {w,level}=game.data||{};if(!w||!level)return {station:null,carried:null,owners:false};
  const teacher=game.auto&&game.level===0;
  const order=level.orders[w.order];
  const publicGoods=[...w.goods.entries()].sort((a,b)=>Math.abs(a[1]-w.col)-Math.abs(b[1]-w.col)||a[1]-b[1]);
  const teacherGood=teacher&&order?{key:order[0],col:w.goods.get(order[0])}:null;
  return {station:w.carried?null:(teacherGood||(w.row===4&&publicGoods[0]?{key:publicGoods[0][0],col:publicGoods[0][1]}:null)),carried:w.carried,owners:true,heading:w.heading};
}
shoreForeground('delivery',shoreOptions,({canvas,anchor,teacherAnchor,pointTeacher,place,paint,complete})=>{
  const images=shorePictures({under:'__IMG:shore-pick-under__',beside:'__IMG:shore-pick-beside__',navy:'__IMG:shore-navy-pair__',socks:'__IMG:shore-socks__',shorts:'__IMG:shore-teal-shorts__',leo:'__IMG:shore-leo__',nina:'__IMG:shore-nina__',van:'__IMG:shore-van__'});
  const station=canvas('shore-delivery-station-view','当前车旁公开取货点的衣物和参照位置'),owners=canvas('shore-delivery-owners-view','两位公开收件人的照片'),carried=canvas('shore-delivery-carried-view','车上实际已经取到的衣物');
  carried.setAttribute('data-shore-wide-picture','');
  const stationPoint=teacherAnchor('shore-delivery-station'),ownersPoint=teacherAnchor('shore-delivery-owners'),carriedPoint=teacherAnchor('shore-delivery-carried');
  const nina=anchor('shore-nina-public'),pad=anchor('demo-deliver-pad');
  let stationKey=null,carriedKey=null,ownerPainted=false,pointed=null;
  return {images:Object.values(images),reset(){stationKey=null;carriedKey=null;ownerPainted=false;pointed=null;for(const el of [station,owners,carried,nina,stationPoint,ownersPoint,carriedPoint])el.classList.remove('teach-hl');},
    draw(game,c,{visible,sceneVisible,layout,board,scale,compact,teacherVisible,controls}){
      const view=shoreDeliveryView(game,nina.classList.contains('teach-hl'),station.classList.contains('teach-hl'));
      if(layout){const ownerBox=layout.boxes[view.carried?0:1];place(station,layout.boxes[0]);place(owners,ownerBox);place(carried,layout.boxes[1]);place(nina,shoreOwnerPortraitBox(ownerBox));}
      if(view.station&&stationKey!==view.station.key&&paint(station,c=>shoreFit(c,images[view.station.key],4,4,88,78)))stationKey=view.station.key;
      if(!ownerPainted)ownerPainted=paint(owners,c=>shoreFit(c,images.leo,4,4,42,50)&&shoreFit(c,images.nina,49,4,42,50)&&shoreFit(c,images.van,29,59,38,22));
      const key=view.carried?view.carried+':'+(view.heading==='left'):null,plan=shoreCargoPlan(view.carried,view.heading);
      const cargoBox=compact?layout?.boxes[1]:shoreCargoPlacement(board,{width:innerWidth,height:innerHeight},controls);
      if(cargoBox)place(carried,cargoBox);
      if(key&&carriedKey!==key&&paint(carried,c=>shorePaintCargo(c,images,plan)))carriedKey=key;
      station.hidden=!visible||!!view.carried||!view.station;owners.hidden=!visible||!ownerPainted;
      carried.hidden=!sceneVisible||!cargoBox||!key||carriedKey!==key;
      nina.hidden=owners.hidden;
      pointTeacher(stationPoint,station,'#game-target',teacherVisible&&!!view.station&&!view.carried,{compact,board});
      pointTeacher(ownersPoint,owners,shoreOwnerWorldBox(game),teacherVisible,{compact,board});
      // This is the complete van and its occupied cargo bay, drawn only from
      // the approved template's actual world.carried after a real pickup.
      const carriedPointVisible=pointTeacher(carriedPoint,carried,{left:1140-69/2,top:277-69/2,width:69,height:69},teacherVisible&&!!view.carried,{compact,board});
      const buttons=controls.slice(2);if(buttons.length){const l=Math.min(...buttons.map(r=>r.left)),t=Math.min(...buttons.map(r=>r.top)),r=Math.max(...buttons.map(r=>r.right)),b=Math.max(...buttons.map(r=>r.bottom));place(pad,{left:l,top:t,width:r-l,height:b-t});}
      if(visible&&view.station){c.save();c.strokeStyle='#2c7085';c.lineWidth=2/scale;c.strokeRect(253+(view.station.col+.5)*86-38,149+4.5*86-39,76,78);c.restore();}
      if(teacherVisible&&game.state==='between'){
        const bayLeft=plan?.mirror?96-53:7;
        if(!view.carried||!carriedPointVisible||carriedKey!==key||!complete(carried)||
          shoreImageInk(carried,bayLeft+2,14,42,28)<256||shoreImageInk(carried,8,53,80,22)<128)throw new Error('真实载物图尚未完整绘出');
        if(pointed!==game.data.w){K.highlight('#shore-delivery-carried');pointed=game.data.w;}
      }
    }};
});

K.game(shoreOptions);
const shoreSetState=K.onState;
K.onState=(state,content)=>{shoreSetState(state,content);if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');};
