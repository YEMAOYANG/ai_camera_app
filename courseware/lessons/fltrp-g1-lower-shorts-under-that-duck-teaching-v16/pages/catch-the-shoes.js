K.ready({"title": "接鞋配成双", "sub": "用小车接鞋，给单只鞋配伙伴。"});

const shoreOptions=K.gameTemplates.orchardCatch({
  "art": {
    "backdrop": "__IMG:shore-stage__",
    "sticker": "__IMG:shore-sticker__",
    "frames": [
      "__IMG:shore-cart__"
    ],
    "icons": {
      "fruit": "__IMG:shore-shoe__"
    }
  },
  "voiceLead": true,
  "doneText": "鞋子配成双了！",
  "cues": [
    {
      "goal": "round-one",
      "hint": "pair-hint",
      "hint2": "pair-help",
      "praise": "pair-good"
    },
    {
      "goal": "round-two",
      "hint": "pair-hint",
      "hint2": "pair-help",
      "praise": "pair-good"
    },
    {
      "goal": "round-three",
      "hint": "pair-hint",
      "hint2": "pair-help",
      "praise": "pair-good"
    }
  ],
  "levels": [
    {
      "capacity": [
        2,
        1
      ],
      "batches": [
        [
          2,
          0
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 4.0,
      "catchRadius": 129,
      "wind": 0,
      "hints": [
        "数一数空格，再接住整组。",
        "落得慢些了。给单只鞋找伙伴。"
      ]
    },
    {
      "capacity": [
        2,
        2
      ],
      "batches": [
        [
          1,
          2
        ],
        [
          2,
          0
        ],
        [
          1,
          1
        ]
      ],
      "seconds": 3.55,
      "catchRadius": 112,
      "wind": 29,
      "hints": [
        "数一数空格，再接住整组。",
        "落得慢些了。给单只鞋找伙伴。"
      ]
    },
    {
      "capacity": [
        2,
        2
      ],
      "batches": [
        [
          1,
          1
        ],
        [
          2,
          2
        ],
        [
          1,
          0
        ]
      ],
      "seconds": 2.95,
      "catchRadius": 98,
      "wind": 65,
      "hints": [
        "数一数空格，再接住整组。",
        "落得慢些了。给单只鞋找伙伴。"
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
function shoreOwnerWorldBox(game){
  const columns=[...(game.data?.w?.recipients?.values?.()||[])];
  if(!columns.length||!columns.every(Number.isInteger))return null;
  const left=253+(Math.min(...columns)+.5)*86-38;
  return {left,top:149+.5*86-39,width:(Math.max(...columns)-Math.min(...columns))*86+76,height:78};
}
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
    if(compact){if(picture&&!picture.hidden)rect=picture.getBoundingClientRect();}
    else if(typeof entity==='string')rect=K.$(entity)?.getBoundingClientRect();
    else rect=shoreWorldBox(board,entity);
    const box=shoreTeacherBox(rect,{width:innerWidth,height:innerHeight},active);
    el.hidden=!box;
    el.dataset.shoreAnchorFor=compact?'#'+picture.id:typeof entity==='string'?entity:'actual-game-canvas-entity';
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
    api.draw(game,c,{visible,layout,board,scale,compact,teacherVisible:decoded&&clear&&ready&&!!shoreTeacherPhase(game),controls:lastControls});
  };
}

function shoreCatchView(game,previous){
  const {w,level,progress=0}=game.data||{};
  if(!w||!level)return {quantity:0,fill:[],capacity:[],side:0,history:null};
  const same=previous?.world===w;let result=same?previous.result:null;
  if(same&&(progress<previous.progress||w.index<previous.index||w.fill.some((n,i)=>n<previous.fill[i])))result=null;
  if(same&&w.index===previous.index+1&&progress===previous.progress+1){
    const side=w.fill.findIndex((n,i)=>n-previous.fill[i]===level.batches[previous.index][0]);
    if(side>=0)result={quantity:level.batches[previous.index][0],side,index:w.index};
  }
  const showing=!!result&&((game.auto&&game.state==='between')||w.delay>0);
  return {quantity:showing?result.quantity:(level.batches[w.index]?.[0]||0),fill:[...w.fill],capacity:[...level.capacity],side:showing?result.side:w.side,result:showing?result:null,
    sourceIndex:showing?result.index-1:w.index,
    landing:[350,640,930][level.batches[showing?result.index-1:w.index]?.[1]??0],history:{world:w,index:w.index,progress,fill:[...w.fill],result}};
}
function shoreLandingMark(board,landing){
  if(![350,640,930].includes(landing)||!board||board.width<=0||board.height<=0)return null;
  const width=108*board.width/1280,height=Math.max(6,9*board.height/720);
  // Keep the approved landing line's exact centre and horizontal span. The
  // physical thickness makes the same line readable; it is not a hit region.
  return {left:board.left+landing*board.width/1280-width/2,
    top:board.top+494.5*board.height/720-height/2,width,height};
}
function shoreLandingGuide(game,view,board,target){
  const phase=shoreTeacherPhase(game);
  if(!phase||view.quantity<1||!view.history||
    (phase==='prepare'&&view.sourceIndex!==0)||
    (phase==='result'&&(!view.result||view.sourceIndex!==0||game.data.progress!==1)))return null;
  const mark=shoreLandingMark(board,view.landing);if(!mark)return null;
  if(phase==='result'||!game.paused)return {phase,sourceIndex:view.sourceIndex,landing:view.landing,mark,arrow:null};
  const box=shoreTeacherBox(target,{width:innerWidth,height:innerHeight},true);
  if(!box)return null;
  const from={x:box.left+box.width/2,y:box.top+box.height+3};
  const to={x:mark.left+mark.width/2,y:mark.top-3};
  if(to.y-from.y<8)return null;
  return {phase,sourceIndex:view.sourceIndex,landing:view.landing,mark,arrow:{from,to}};
}
function shorePaintLanding(c,board,rect,player){
  if(!rect)return false;
  const sx=board.width/1280,sy=board.height/720;
  const x=(rect.left-board.left)/sx,y=(rect.top-board.top)/sy;
  c.save();
  // A cart actually covering its landing mark remains in front of it. The
  // teacher annotation must not paint over the real player or its basket.
  if(player&&player.width>0&&player.height>0){c.beginPath();c.rect(0,0,1280,720);c.rect((player.left-board.left)/sx,(player.top-board.top)/sy,player.width/sx,player.height/sy);c.clip('evenodd');}
  c.fillStyle='#fff8e9';c.fillRect(x-1.5/sx,y-1.5/sy,rect.width/sx+3/sx,rect.height/sy+3/sy);
  c.fillStyle='#ff6b35';c.fillRect(x,y,rect.width/sx,rect.height/sy);c.restore();return true;
}
function shorePaintLandingGuide(c,board,guide){
  if(!guide?.arrow)return false;
  const sx=board.width/1280,sy=board.height/720,{from,to}=guide.arrow;
  const point=p=>[(p.x-board.left)/sx,(p.y-board.top)/sy];
  const [x1,y1]=point(from),[x2,y2]=point(to);
  c.save();c.lineCap='round';c.lineJoin='round';
  function path(){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.moveTo(x2-4/sx,y2-5/sy);c.lineTo(x2,y2);c.lineTo(x2+4/sx,y2-5/sy);}
  path();c.strokeStyle='#fff8e9';c.lineWidth=4/sx;c.stroke();
  path();c.strokeStyle='#c84e20';c.lineWidth=2/sx;c.stroke();c.restore();return true;
}
shoreForeground('catch',shoreOptions,({canvas,anchor,teacherAnchor,pointTeacher,place,paint,complete})=>{
  const images=shorePictures({shoe:'__IMG:shore-shoe__'}),falling=canvas('shore-catch-falling-view','当前实际落下的鞋'),basket=canvas('shore-catch-basket-view','当前选中篮子的真实空格和鞋');
  const fallingPoint=teacherAnchor('shore-catch-falling'),basketPoint=teacherAnchor('shore-catch-basket');
  const controlsAnchor=anchor('demo-catch-pad'),landingAnchor=anchor('shore-catch-landing');
  let history=null,fallingKey=null,basketKey=null,pointed=null;
  function shoes(c,count){for(let i=0;i<count;i++)if(!shoreFit(c,images.shoe,4+i*28,20,28,40,i===1))return false;return true;}
  return {images:Object.values(images),reset(){history=null;fallingKey=null;basketKey=null;pointed=null;for(const el of [falling,basket,fallingPoint,basketPoint])el.classList.remove('teach-hl');},
    draw(game,c,{visible,layout,board,scale,compact,teacherVisible,controls}){
      const view=shoreCatchView(game,history);history=view.history;
      if(layout){place(falling,layout.boxes[0]);place(basket,layout.boxes[1]);}
      if(fallingKey!==view.quantity){if(paint(falling,c=>shoes(c,view.quantity)))fallingKey=view.quantity;}
      const key=JSON.stringify([view.side,view.fill,view.capacity,!!view.result]);
      if(basketKey!==key&&paint(basket,c=>{
        const capacity=view.capacity[view.side]||0,fill=view.fill[view.side]||0;
        c.strokeStyle=view.side===0?'#a64d2f':'#286352';c.lineWidth=3;c.strokeRect(3,6,54,72);
        for(let i=0;i<capacity;i++){c.strokeStyle='#9b8c70';c.lineWidth=1;c.strokeRect(4+i*28,22,26,36);if(i<fill&&!shoreFit(c,images.shoe,4+i*28,22,26,36,i===1))return false;}return true;
      }))basketKey=key;
      falling.hidden=!visible||view.quantity<1||!!view.result;basket.hidden=!visible||!view.capacity.length;
      pointTeacher(fallingPoint,falling,'#game-target',teacherVisible&&game.state==='play',{compact,board});
      const basketPointVisible=pointTeacher(basketPoint,basket,'#game-goal',teacherVisible,{compact,board});
      const pad=controls.slice(2);if(pad.length){const l=Math.min(...pad.map(r=>r.left)),t=Math.min(...pad.map(r=>r.top)),r=Math.max(...pad.map(r=>r.right)),b=Math.max(...pad.map(r=>r.bottom));place(controlsAnchor,{left:l,top:t,width:r-l,height:b-t});}
      const target=K.$('#game-target')?.getBoundingClientRect(),player=K.$('#game-player')?.getBoundingClientRect();
      const guide=teacherVisible?shoreLandingGuide(game,view,board,target):null;
      landingAnchor.hidden=!guide;
      if(guide){place(landingAnchor,guide.mark);landingAnchor.dataset.shoreLanding=String(guide.landing);landingAnchor.dataset.shoreSourceBatch=String(guide.sourceIndex);shorePaintLanding(c,board,guide.mark,player);shorePaintLandingGuide(c,board,guide);}
      if(teacherVisible&&game.state==='play'&&game.paused&&fallingPoint.classList.contains('teach-hl')&&!guide)throw new Error('原落鞋与实际落点尚未同时显示');
      if(teacherVisible&&game.state==='between'){
        if(!view.result||!basketPointVisible||(compact&&(basketKey!==key||!complete(basket)||view.fill[view.side]<1||Array.from({length:view.fill[view.side]},(_,i)=>shoreImageInk(basket,6+i*28,25,22,30)).some(n=>n<128))))throw new Error('真实接鞋结果尚未完整绘出');
        if(pointed!==game.data.w){K.highlight('#shore-catch-basket');pointed=game.data.w;}
      }
    }};
});

function shoreTeacherHighlightHold(kit,clock=globalThis){
  const original=kit.highlight;
  let marked=[],held=false,timer=null;
  function release(){
    if(timer!==null){clock.clearTimeout(timer);timer=null;}
    const previous=marked;marked=[];held=false;
    for(const element of previous)element.classList.remove('teach-hl');
  }
  function highlight(selector){
    if(held||selector==='#shore-catch-falling')release();
    if(selector!=='#shore-catch-falling')return original.call(kit,selector);
    marked=[...kit.$$(selector),...kit.$$('#shore-catch-landing')];
    for(const element of marked){element.classList.remove('teach-hl');void element.offsetWidth;element.classList.add('teach-hl');}
    const game=kit.game.current;
    held=!!(game&&game.auto&&game.autoLoop&&game.level===0&&game.state==='play'&&game.paused);
    // The original next highlight is queued only after this recording ends.
    // Child play and the G6 autopilot retain the kit's ordinary expiry.
    if(!held)timer=clock.setTimeout(release,3600);
  }
  return {highlight,release};
}

K.game(shoreOptions);
const shoreHeldHighlight=shoreTeacherHighlightHold(K);
K.highlight=shoreHeldHighlight.highlight;
globalThis.addEventListener?.('pagehide',shoreHeldHighlight.release);
globalThis.document?.addEventListener('visibilitychange',()=>{if(document.hidden)shoreHeldHighlight.release();});
const shoreSetState=K.onState;
K.onState=(state,content)=>{shoreHeldHighlight.release();shoreSetState(state,content);if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');};
