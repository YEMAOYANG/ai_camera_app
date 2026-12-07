K.ready({"title":"雪团弹珠找印记","sub":"先看当前小画家，再瞄准它的雪印。","img":"__IMG:winter-yard__"});
const SNOW_NAMES={chick:'小鸡',dog:'小狗',duck:'小鸭',horse:'小马','track-chick':'细尖的雪印','track-dog':'圆圆的雪印','track-duck':'宽宽的雪印','track-horse':'弯弧雪印','bamboo-leaf':'竹叶','plum-blossom':'梅花','maple-leaf':'枫叶',crescent:'月牙'};
const SNOW_FILES={chick:'__IMG:chick__',dog:'__IMG:dog__',duck:'__IMG:duck__',horse:'__IMG:horse__','track-chick':'__IMG:track-chick__','track-dog':'__IMG:track-dog__','track-duck':'__IMG:track-duck__','track-horse':'__IMG:track-horse__','bamboo-leaf':'__IMG:bamboo-leaf__','plum-blossom':'__IMG:plum-blossom__','maple-leaf':'__IMG:maple-leaf__',crescent:'__IMG:crescent__','firefly-folded':'__IMG:firefly-folded__','firefly-open':'__IMG:firefly-open__'};
function snowGoalBox(viewport,board,utilities){
 if(viewport.width<=800&&board.width<400){
  const left=Math.max(6,...utilities.map(r=>r.right+6));
  const width=Math.min(68,board.left-left-6);
  if(width>=44)return {left,top:Math.max(4,Math.min(viewport.height-88,board.top+(board.height-84)/2)),width,height:84};
 }
 const scale=board.width/1280;
 return {left:board.left+565*scale,top:board.top+76*scale,width:150*scale,height:86*scale};
}
function snowImage(c,image,x,y,width,height){
 if(!image?.complete||!image.naturalWidth)return false;
 const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight);
 const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
 c.drawImage(image,x-w/2,y-h/2,w,h);return true;
}
function snowFrame(c,x,y,width,height,accepted=false,help=false){
 c.fillStyle=accepted?'#d3e7c7':'#fff7e6';c.strokeStyle=accepted?'#2c7951':help?'#d99a29':'#426651';c.lineWidth=accepted||help?9:5;
 c.beginPath();c.roundRect(x-width/2,y-height/2,width,height,18);c.fill();c.stroke();
}
function snowVisualIndex(g){
 const w=g.data?.w;
 return w&&g.autoLoop&&g.state==='between'&&w.i>0?w.i-1:w?.i;
}
function snowTargetBox(kind,g,matching=true){
 const w=g.data?.w,l=g.data?.level;if(!w||!l)return null;
 const index=snowVisualIndex(g),held=index!==w.i;
 if(kind==='marbles'){
  const target=w.targets.find(t=>(held||!t.used)&&l.pairs.some(([a,b])=>a===l.queue[index]&&b===t.value)===matching);
  return target?{x:target.x+Math.sin(w.time*2.4+target.x*.019)*l.drift-175,y:119,w:350,h:220}:null;
 }
 const leg=l.legs[index],target=leg?.targets.find(t=>(t.value===leg.goal)===matching);
 return target?{x:target.x-135,y:target.y-112,w:270,h:224}:null;
}
function snowPlayerBox(kind,g){
 const w=g.data?.w;if(!w)return null;
 if(kind==='marbles')return {x:w.x-102.5,y:w.y-92.5,w:205,h:185};
 const velocity=w.air?[w.vx,w.vy]:[-Math.sin(w.angle)*w.dir,Math.cos(w.angle)*w.dir];
 const angle=Math.atan2(velocity[1],velocity[0]),x=w.air?w.x:w.anchor.x+Math.cos(w.angle)*69,y=w.air?w.y:w.anchor.y+Math.sin(w.angle)*69;
 const width=Math.abs(Math.cos(angle))*126+Math.abs(Math.sin(angle))*106,height=Math.abs(Math.sin(angle))*126+Math.abs(Math.cos(angle))*106;
 return {x:x-width/2,y:y-height/2,w:width,h:height};
}
function currentSnowGoal(kind,g){
 const w=g.data?.w,l=g.data?.level;if(!w||!l)return null;
 const index=snowVisualIndex(g);
 if(kind==='marbles')return l.queue[index]??null;
 const goal=l.legs[index]?.goal;
 return {'bamboo-leaf':'track-chick','plum-blossom':'track-dog','maple-leaf':'track-duck',crescent:'track-horse'}[goal]??null;
}
function lastSnowPair(kind,g){
 const w=g.data?.w,l=g.data?.level;if(!w||!l||w.i<1)return null;
 if(kind==='marbles'){
  const animal=l.queue[w.i-1];
  const target=w.targets.find(t=>t.used&&l.pairs.some(([a,b])=>a===animal&&b===t.value));
  return target?[animal,target.value]:null;
 }
 const accepted=w.collected.at(-1),goal=l.legs[w.i-1]?.goal;
 if(!accepted||accepted.value!==goal)return null;
 const print={'bamboo-leaf':'track-chick','plum-blossom':'track-dog','maple-leaf':'track-duck',crescent:'track-horse'}[goal];
 return print?[print,accepted.value]:null;
}
async function installSnowView(activity,kind){
 const pictures={};
 const needed=kind==='marbles'?['chick','dog','duck','horse','track-chick','track-dog','track-duck','track-horse']:['track-chick','track-dog','track-duck','track-horse','bamboo-leaf','plum-blossom','maple-leaf','crescent','firefly-folded','firefly-open'];
 await Promise.all(Object.entries(SNOW_FILES).filter(([key])=>needed.includes(key)).map(async([key,url])=>{
  const im=new Image();im.src=url;await im.decode();pictures[key]=im;
 }));
 const panel=K.$('#snow-goal');if(panel.parentElement!==document.body)document.body.appendChild(panel);
 const setup=activity.setup,draw=activity.draw;let previousGoal=null,previousBox=null;
 activity.setup=function(g){
  setup(g);
  for(const [input,id] of [['left','snow-left'],['right','snow-right'],['action','snow-action']]){
   const button=K.$('.arc-key[data-arc-input="'+input+'"]');if(button)button.id=id;
  }
  const replay=K.$('.arc-voice');if(replay)replay.id='snow-replay';
  g.follow('#game-target',()=>snowTargetBox(kind,g));
  g.follow('#game-player',()=>snowPlayerBox(kind,g));
  g.follow('#snow-other',()=>snowTargetBox(kind,g,false));
 };
 activity.draw=function(g,c){
  const w=g.data?.w,l=g.data?.level,index=snowVisualIndex(g);
  // Only the drawing receives the held result index. The real world, score,
  // progress and next-step rules remain untouched for handoff and play.
  const view=kind==='swing'&&w&&index!==w.i?{...g,data:{...g.data,w:{...w,i:index}}}:g;
  draw(view,c);
  const active=['play','between'].includes(g.state);
  panel.hidden=!active||!w;
  if(!active||!w||!l)return;
  const goal=currentSnowGoal(kind,g);
  // The factory badge names its own token. This lesson asks for a footprint
  // comparison, so cover that answer badge with the actual footprint task.
  snowFrame(c,640,124,154,94);snowImage(c,pictures[goal],640,124,124,82);
  if(goal&&goal!==previousGoal){
   const im=pictures[goal];im.alt=SNOW_NAMES[goal];panel.replaceChildren(im);panel.dataset.goal=goal;panel.setAttribute('aria-label','当前任务图：'+SNOW_NAMES[goal]);previousGoal=goal;
  }
  const board=K.stage().getBoundingClientRect();
  const utilities=Array.from(document.querySelectorAll('.arc-music,.arc-voice')).map(n=>n.getBoundingClientRect()).filter(r=>r.width&&r.height);
  const box=snowGoalBox({width:innerWidth,height:innerHeight},board,utilities),key=JSON.stringify(box);
  if(key!==previousBox){Object.assign(panel.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});previousBox=key;}
  if(kind==='marbles'){
   for(const t of w.targets){
    const x=t.x+Math.sin(w.time*2.4+t.x*.019)*l.drift;
    const help=w.help&&l.pairs.some(([a,b])=>a===l.queue[w.i]&&b===t.value);
    snowFrame(c,x,229,350,220,t.used,help);snowImage(c,pictures[t.value],x,229,326,196);
   }
   if(w.i<l.queue.length&&w.delay<=0)snowImage(c,pictures[l.queue[w.i]],w.x,w.y,205,185);
  }else{
   for(const t of w.collected){snowFrame(c,t.x,t.y,210,172,true);snowImage(c,pictures[t.value],t.x,t.y,188,150);}
   const leg=l.legs[index];
   if(leg)for(const t of leg.targets){
    const accepted=w.collected.some(old=>old.x===t.x&&old.y===t.y&&old.value===t.value);
    snowFrame(c,t.x,t.y,270,224,accepted,w.help&&t.value===leg.goal);snowImage(c,pictures[t.value],t.x,t.y,246,200);
   }
   const velocity=w.air?[w.vx,w.vy]:[-Math.sin(w.angle)*w.dir,Math.cos(w.angle)*w.dir];
   const x=w.air?w.x:w.anchor.x+Math.cos(w.angle)*69,y=w.air?w.y:w.anchor.y+Math.sin(w.angle)*69;
   c.save();c.translate(x,y);c.rotate(Math.atan2(velocity[1],velocity[0]));
   snowImage(c,pictures[Math.floor(w.time*12)%2?'firefly-open':'firefly-folded'],0,0,126,106);c.restore();
  }
  const pair=lastSnowPair(kind,g);
  // A large, truthful first-result pair is shown only while the real demo is
  // held after success. It cannot cover a player's next active target.
  if(pair&&g.autoLoop&&g.state==='between'){
   snowFrame(c,704,469,700,250,true);snowImage(c,pictures[pair[0]],542,469,280,224);snowImage(c,pictures[pair[1]],866,469,280,224);
  }
  const acceptedPair=pair?pair.join('|'):'';if(panel.dataset.acceptedPair!==acceptedPair)panel.dataset.acceptedPair=acceptedPair;
 };
 K.game(activity);
}

const activity=K.gameTemplates.magnetMarbles({
 "art": {
  "backdrop": "__IMG:winter-yard__",
  "sticker": "__IMG:snow-sticker__",
  "frames": [
   "__IMG:snowball__"
  ],
  "icons": {
   "chick": "__IMG:chick__",
   "dog": "__IMG:dog__",
   "duck": "__IMG:duck__",
   "horse": "__IMG:horse__",
   "track-chick": "__IMG:track-chick__",
   "track-dog": "__IMG:track-dog__",
   "track-duck": "__IMG:track-duck__",
   "track-horse": "__IMG:track-horse__"
  }
 },
 "levels": [
  {
   "speed": 340,
   "drift": 0,
   "targetWidth": 200,
   "targetHeight": 128,
   "queue": [
    "chick",
    "dog"
   ],
   "targets": [
    {
     "x": 430,
     "value": "track-dog"
    },
    {
     "x": 850,
     "value": "track-chick"
    }
   ],
   "pairs": [
    [
     "chick",
     "track-chick"
    ],
    [
     "dog",
     "track-dog"
    ],
    [
     "duck",
     "track-duck"
    ],
    [
     "horse",
     "track-horse"
    ]
   ],
   "hints": [
    "先比较细尖和圆圆的轮廓。",
    "看亮起的雪印，再和当前小画家比。"
   ]
  },
  {
   "speed": 386,
   "drift": 4,
   "targetWidth": 200,
   "targetHeight": 128,
   "queue": [
    "duck",
    "horse"
   ],
   "targets": [
    {
     "x": 430,
     "value": "track-horse"
    },
    {
     "x": 850,
     "value": "track-duck"
    }
   ],
   "pairs": [
    [
     "chick",
     "track-chick"
    ],
    [
     "dog",
     "track-dog"
    ],
    [
     "duck",
     "track-duck"
    ],
    [
     "horse",
     "track-horse"
    ]
   ],
   "hints": [
    "先看宽宽的一片，还是细细的弯弧。",
    "看亮起的雪印，再比较外形。"
   ]
  },
  {
   "speed": 440,
   "drift": 9,
   "targetWidth": 200,
   "targetHeight": 128,
   "queue": [
    "horse",
    "chick"
   ],
   "targets": [
    {
     "x": 430,
     "value": "track-chick"
    },
    {
     "x": 850,
     "value": "track-horse"
    }
   ],
   "pairs": [
    [
     "chick",
     "track-chick"
    ],
    [
     "dog",
     "track-dog"
    ],
    [
     "duck",
     "track-duck"
    ],
    [
     "horse",
     "track-horse"
    ]
   ],
   "hints": [
    "轮到新小画家了，先看当前任务图。",
    "等瞄准线对着亮图，再发射。"
   ]
  }
 ],
 "cues": [
  {
   "goal": "m-chick",
   "steps": [
    "m-chick",
    "m-dog"
   ],
   "hint": "m-hint",
   "hint2": "m-hint2",
   "praise": "m-praise"
  },
  {
   "goal": "m-duck",
   "steps": [
    "m-duck",
    "m-horse"
   ],
   "hint": "m-hint",
   "hint2": "m-hint2",
   "praise": "m-praise"
  },
  {
   "goal": "m-horse",
   "steps": [
    "m-horse",
    "m-chick"
   ],
   "hint": "m-hint",
   "hint2": "m-hint2",
   "praise": "m-praise"
  }
 ],
 "voiceLead": true,
 "stepVoiceLead": true,
 "doneText": "四位小画家和雪印的联系，回到书里再说一说。"
});
installSnowView(activity,"marbles").catch(error=>{K.errs.push('snow image readiness: '+String(error?.message||error));});
