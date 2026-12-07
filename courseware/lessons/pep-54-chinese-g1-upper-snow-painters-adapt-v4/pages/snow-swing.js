K.ready({"title":"雪夜摆荡点灯","sub":"先比雪印轮廓，再朝相像的图松手。","img":"__IMG:winter-yard__"});
const SNOW_NAMES={chick:'小鸡',dog:'小狗',duck:'小鸭',horse:'小马','track-chick':'细尖的雪印','track-dog':'圆圆的雪印','track-duck':'宽宽的雪印','track-horse':'弯弧雪印','bamboo-leaf':'竹叶','plum-blossom':'梅花','maple-leaf':'枫叶',crescent:'月牙'};
const SNOW_FILES={chick:'__IMG:chick__',dog:'__IMG:dog__',duck:'__IMG:duck__',horse:'__IMG:horse__','track-chick':'__IMG:track-chick__','track-dog':'__IMG:track-dog__','track-duck':'__IMG:track-duck__','track-horse':'__IMG:track-horse__','bamboo-leaf':'__IMG:bamboo-leaf__','plum-blossom':'__IMG:plum-blossom__','maple-leaf':'__IMG:maple-leaf__',crescent:'__IMG:crescent__',snowball:'__IMG:snowball__','firefly-folded':'__IMG:firefly-folded__','firefly-open':'__IMG:firefly-open__'};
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
 if(kind==='marbles')return {x:w.x-110,y:w.y-110,w:220,h:220};
 const velocity=w.air?[w.vx,w.vy]:[-Math.sin(w.angle)*w.dir,Math.cos(w.angle)*w.dir];
 const angle=Math.atan2(velocity[1],velocity[0]),x=w.air?w.x:w.anchor.x+Math.cos(w.angle)*69,y=w.air?w.y:w.anchor.y+Math.sin(w.angle)*69;
 const width=Math.abs(Math.cos(angle))*126+Math.abs(Math.sin(angle))*106,height=Math.abs(Math.sin(angle))*126+Math.abs(Math.cos(angle))*106;
 return {x:x-width/2,y:y-height/2,w:width,h:height};
}
function currentSnowGoal(kind,g){
 const w=g.data?.w,l=g.data?.level;if(!w||!l)return null;
 const index=snowVisualIndex(g);
 if(kind==='marbles')return snowConfig.taskPictures[l.queue[index]]??null;
 const goal=l.legs[index]?.goal;
 return snowConfig.taskPictures[goal]??null;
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
 const print=snowConfig.taskPictures[goal];
 return print?[print,accepted.value]:null;
}
async function installSnowView(activity,kind){
 const pictures={};
 const needed=kind==='marbles'?['chick','dog','duck','horse','track-chick','track-dog','track-duck','track-horse','snowball']:['track-chick','track-dog','track-duck','track-horse','bamboo-leaf','plum-blossom','maple-leaf','crescent','firefly-folded','firefly-open'];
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
  let view=g;
  if(kind==='swing'&&w&&index!==w.i){
   view={...g};
   view.data={...g.data,w:{...w,i:index}};
  }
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
   if(w.i<l.queue.length&&w.delay<=0){snowImage(c,pictures.snowball,w.x,w.y,220,220);snowImage(c,pictures[l.queue[w.i]],w.x,w.y,124,112);}
  }else{
   for(const t of w.collected){snowFrame(c,t.x,t.y,210,172,true);snowImage(c,pictures[t.value],t.x,t.y,188,150);}
   const leg=l.legs[index];
   if(leg)for(const t of leg.targets){
    const accepted=w.collected.some(old=>old.x===t.x&&old.y===t.y&&old.value===t.value);
    snowFrame(c,t.x,t.y,270,224,accepted,w.help&&t.value===leg.goal);snowImage(c,pictures[t.value],t.x,t.y,246,200);
   }
   const velocity=w.air?[w.vx,w.vy]:[-Math.sin(w.angle)*w.dir,Math.cos(w.angle)*w.dir];
   const x=w.air?w.x:w.anchor.x+Math.cos(w.angle)*69,y=w.air?w.y:w.anchor.y+Math.sin(w.angle)*69;
   if(!w.air&&g.state==='play'){
    // Use the same tangent as the approved launch rule. The guide stays
    // visible over the snow and never selects a matching target for the child.
    const [dx,dy]=velocity,start=69,end=207,tipX=x+dx*end,tipY=y+dy*end;
    c.save();c.strokeStyle='#225440';c.lineWidth=12;c.lineCap='round';c.setLineDash([20,13]);
    c.beginPath();c.moveTo(x+dx*start,y+dy*start);c.lineTo(tipX,tipY);c.stroke();
    c.setLineDash([]);c.beginPath();c.moveTo(tipX-dx*28-dy*17,tipY-dy*28+dx*17);
    c.lineTo(tipX,tipY);c.lineTo(tipX-dx*28+dy*17,tipY-dy*28-dx*17);c.stroke();c.restore();
   }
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

const snowConfig={
 "art": {
  "backdrop": "__IMG:winter-yard__",
  "sticker": "__IMG:snow-sticker__",
  "frames": [
   "__IMG:firefly-folded__",
   "__IMG:firefly-open__"
  ],
  "icons": {
   "bamboo-leaf": "__IMG:bamboo-leaf__",
   "plum-blossom": "__IMG:plum-blossom__",
   "maple-leaf": "__IMG:maple-leaf__",
   "crescent": "__IMG:crescent__"
  }
 },
 "levels": [
  {
   "omega": 1.6,
   "legs": [
    {
     "goal": "crescent",
     "targets": [
      {
       "x": 409,
       "y": 210,
       "value": "crescent"
      },
      {
       "x": 409,
       "y": 490,
       "value": "maple-leaf"
      }
     ]
    },
    {
     "goal": "bamboo-leaf",
     "targets": [
      {
       "x": 678,
       "y": 210,
       "value": "plum-blossom"
      },
      {
       "x": 678,
       "y": 490,
       "value": "bamboo-leaf"
      }
     ]
    }
   ],
   "hints": [
    "先看雪印是一条弯弧，还是分开的细尖。",
    "看亮起的图，绿箭头朝它时再松手。"
   ]
  },
  {
   "omega": 2.05,
   "legs": [
    {
     "goal": "plum-blossom",
     "targets": [
      {
       "x": 409,
       "y": 210,
       "value": "bamboo-leaf"
      },
      {
       "x": 409,
       "y": 490,
       "value": "plum-blossom"
      }
     ]
    },
    {
     "goal": "maple-leaf",
     "targets": [
      {
       "x": 678,
       "y": 210,
       "value": "maple-leaf"
      },
      {
       "x": 678,
       "y": 490,
       "value": "crescent"
      }
     ]
    }
   ],
   "hints": [
    "圆印像小圆瓣，宽印向两边张开。",
    "先比外形，再等绿箭头朝亮起的图。"
   ]
  },
  {
   "omega": 2.55,
   "legs": [
    {
     "goal": "bamboo-leaf",
     "targets": [
      {
       "x": 371,
       "y": 210,
       "value": "bamboo-leaf"
      },
      {
       "x": 371,
       "y": 490,
       "value": "maple-leaf"
      }
     ]
    },
    {
     "goal": "crescent",
     "targets": [
      {
       "x": 640,
       "y": 210,
       "value": "plum-blossom"
      },
      {
       "x": 640,
       "y": 490,
       "value": "crescent"
      }
     ]
    },
    {
     "goal": "maple-leaf",
     "targets": [
      {
       "x": 909,
       "y": 210,
       "value": "maple-leaf"
      },
      {
       "x": 909,
       "y": 490,
       "value": "bamboo-leaf"
      }
     ]
    }
   ],
   "hints": [
    "每到下一站，雪印会换，先看新的任务图。",
    "看亮起的图，绿箭头对准以后再松手。"
   ]
  }
 ],
 "cues": [
  {
   "goal": "s-horse",
   "steps": [
    "s-horse",
    "s-chick"
   ],
   "hint": "s-hint",
   "hint2": "s-hint2",
   "praise": "s-praise"
  },
  {
   "goal": "s-dog",
   "steps": [
    "s-dog",
    "s-duck"
   ],
   "hint": "s-hint",
   "hint2": "s-hint2",
   "praise": "s-praise"
  },
  {
   "goal": "s-chick",
   "steps": [
    "s-chick",
    "s-horse",
    "s-duck"
   ],
   "hint": "s-hint",
   "hint2": "s-hint2",
   "praise": "s-praise"
  }
 ],
 "voiceLead": true,
 "stepVoiceLead": true,
 "doneText": "雪印和画的联系留在脑海里，回原书读一读。",
 "taskPictures": {
  "bamboo-leaf": "track-chick",
  "plum-blossom": "track-dog",
  "maple-leaf": "track-duck",
  "crescent": "track-horse"
 },
 "authoringReferences": [
  {
   "purpose": "current-task-cue",
   "evidenceKind": "authored_not_observed",
   "sourcePath": "courseware/kit/game_templates/classic.js",
   "sourceSha256": "10edb323a27a8a58563209e69fba67578db31a0508fdfbd88a08268ba149e589",
   "excerptSha256": "8fefc53222335b9a018c51b549d3fbe61bbb560de82fca86d7ca18ca34d4a0f0",
   "excerpt": "    function activeCue(g){\n      const levelCues=o.cues?.[g.level];\n      const step=m.cueIndex?.(g.data.w,g.data.level)??g.data.progress;\n      return levelCues?.steps?.[step]??levelCues?.goal;\n    }\n",
   "establishesActualAudioPlayback": false
  },
  {
   "purpose": "replay-public-button",
   "evidenceKind": "authored_not_observed",
   "sourcePath": "courseware/kit/game_templates/classic.js",
   "sourceSha256": "10edb323a27a8a58563209e69fba67578db31a0508fdfbd88a08268ba149e589",
   "excerptSha256": "9e717c0cab8ba269497fbc2def4474efca2b8287ea0b79392c335f1088ce1dd7",
   "excerpt": "    function cue(id,wait=false){\n      if(!id||g.auto||typeof W.miraNarrate!=='function')return;\n      if(wait&&lead){state.clear();lead.start(id);}\n      else W.miraNarrate(id);\n    }\n    const waiting=dt=>lead?.waiting(dt);\n    replay.addEventListener('click',()=>{if(!g.data.end)cue(activeCue(g),true);});\n",
   "establishesActualAudioPlayback": false
  },
  {
   "purpose": "current-footprint-mapping",
   "evidenceKind": "authored_not_observed",
   "sourcePath": "pages/snow-swing.js",
   "sourceBinding": "enclosing current authored script is SHA-bound by the stock v3 context",
   "excerptSha256": "d5fad00bf2a6a59b8d43ca59393d84498cb5beddfbdf252c96e66bf77befc5f9",
   "excerpt": "function currentSnowGoal(kind,g){\n const w=g.data?.w,l=g.data?.level;if(!w||!l)return null;\n const index=snowVisualIndex(g);\n if(kind==='marbles')return snowConfig.taskPictures[l.queue[index]]??null;\n const goal=l.legs[index]?.goal;\n return snowConfig.taskPictures[goal]??null;\n}\n",
   "establishesActualAudioPlayback": false
  },
  {
   "purpose": "current-picture-presentation",
   "evidenceKind": "authored_not_observed",
   "sourcePath": "pages/snow-swing.js",
   "sourceBinding": "enclosing current authored script is SHA-bound by the stock v3 context",
   "excerptSha256": "83668b9ac8e915223d33c929fe50eb2c433ecb1cca1a8d434415219bc15f0530",
   "excerpt": "  const goal=currentSnowGoal(kind,g);\n  // The factory badge names its own token. This lesson asks for a footprint\n  // comparison, so cover that answer badge with the actual footprint task.\n  snowFrame(c,640,124,154,94);snowImage(c,pictures[goal],640,124,124,82);\n  if(goal&&goal!==previousGoal){\n   const im=pictures[goal];im.alt=SNOW_NAMES[goal];panel.replaceChildren(im);panel.dataset.goal=goal;panel.setAttribute('aria-label','当前任务图：'+SNOW_NAMES[goal]);previousGoal=goal;\n  }\n",
   "establishesActualAudioPlayback": false
  }
 ]
};
const activity=K.gameTemplates.fireflySwing(snowConfig);
installSnowView(activity,"swing").catch(error=>{K.errs.push('snow image readiness: '+String(error?.message||error));});
