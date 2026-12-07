// Lesson presentation only. The approved templates still own movement, collisions,
// scoring, hints and the first-demo acknowledgement. No state is written here.
function boatViewModel(kind, game) {
  const w = game.data?.w, level = game.data?.level;
  if (!w || !level || !['play', 'between'].includes(game.state)) return null;
  if (kind === 'snake') {
    const round = w.model.rounds[w.round];
    return {top: game.state === 'play' && round
      ? [...round.foods].sort((a,b)=>a[0]%10-b[0]%10).map(([,id])=>id) : [],
      reference:w.ref, bottom:[], held:null};
  }
  return {top:[...w.recipients].sort((a,b)=>a[1]-b[1]).map(([id])=>id),
    bottom:[...w.goods].sort((a,b)=>a[1]-b[1]).map(([id])=>id),
    reference:null, held:w.carried};
}

function boatViewLayout(board, viewport, topCount, bottomCount, controls) {
  const overlaps = (a,b) => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
  if (board.w>340 || viewport.h>300 || board.y<30 || viewport.h-board.y-board.h<30) return null;
  const size=Math.min(32,board.y-4,viewport.h-board.y-board.h-4);
  const row=(n,y)=>Array.from({length:n},(_,i)=>({x:board.x+(i+.5)*board.w/n-size/2,y,w:size,h:size}));
  const top=row(topCount,2),bottom=row(bottomCount,viewport.h-size-2);
  const leftEdge=Math.max(0,...controls.filter(r=>r.x+r.w<=board.x).map(r=>r.x+r.w));
  const width=Math.min(48,board.x-leftEdge-12);
  if (width<38) return null;
  const actor={x:board.x-width-6,y:(viewport.h-width)/2-14,w:width,h:width};
  const held={x:actor.x+(width-size)/2,y:actor.y+width+4,w:size,h:size};
  const rectangles=[...top,...bottom,actor,held];
  if(rectangles.some(a=>a.x<0||a.y<0||a.x+a.w>viewport.w||a.y+a.h>viewport.h||controls.some(b=>overlaps(a,b)))) return null;
  return {top,bottom,actor,held};
}

function boatActorRegion(kind, game, board, player) {
  if (kind === 'snake') {
    const positions=[...game.data.w.body,...game.data.w.previous];
    const xs=positions.map(n=>194+(n%10+.5)*80),ys=positions.map(n=>96+(Math.floor(n/10)+.5)*80);
    const left=Math.min(...xs)-48,top=Math.min(...ys)-48;
    return {x:Math.max(0,left),y:Math.max(0,top),
      w:Math.min(1280,Math.max(...xs)+48)-Math.max(0,left),
      h:Math.min(720,Math.max(...ys)+48)-Math.max(0,top)};
  }
  if (!player) return null;
  const x=(player.x-board.x)/board.w*1280-8,y=(player.y-board.y)/board.h*720-8;
  return {x:Math.max(0,x),y:Math.max(0,y),w:player.w/board.w*1280+16,h:player.h/board.h*720+16};
}

// This view shows the actual body's length, not its position or direction.
// A fixed unit keeps two parts visibly shorter than three; no score is read.
function boatBodyLengthView(kind, game, board, viewport, controls) {
  const body=game.data?.w?.body,unit=32;
  if(kind!=='snake'||!Array.isArray(body)||body.length<2||body.length*unit>board.w)return null;
  const bounds={x:board.x,y:viewport.h-unit-2,w:board.w,h:unit};
  const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  if(bounds.x<0||bounds.y<board.y+board.h+2||bounds.x+bounds.w>viewport.w||
    bounds.y+bounds.h>viewport.h||controls.some(r=>overlaps(bounds,r)))return null;
  const roles=['tail',...body.slice(2).map(()=> 'body'),'head'];
  return {bounds,unit,roles,length:body.length};
}

function boatLengthFocus(kind, game, board, viewport, controls) {
  if(kind!=='snake'||!Array.isArray(game.data?.w?.body))return null;
  const model=boatViewModel(kind,game);
  const shown=model&&boatViewLayout(board,viewport,model.top.length+(model.reference?1:0),model.bottom.length,controls);
  const view=shown&&boatBodyLengthView(kind,game,board,viewport,controls);
  if(view)return {mode:'fixed-unit-body-view',bounds:{...view.bounds,w:view.length*view.unit}};
  // At compact sizes a blocked length view must not silently become the tiny board.
  if(board.w<=340&&viewport.h<=300)return null;
  const region=boatActorRegion(kind,game,board,null);
  if(!region)return null;
  const bounds={x:board.x+region.x/1280*board.w,y:board.y+region.y/720*board.h,
    w:region.w/1280*board.w,h:region.h/720*board.h};
  if(bounds.x<0||bounds.y<0||bounds.x+bounds.w>viewport.w||bounds.y+bounds.h>viewport.h||
    controls.some(r=>bounds.x<r.x+r.w&&bounds.x+bounds.w>r.x&&bounds.y<r.y+r.h&&bounds.y+bounds.h>r.y))return null;
  return {mode:'actual-world-body',bounds};
}

function boatSnakeTeachingTargets(model,layout,focus) {
  const first=model.top.indexOf('shape-boat');
  return {'boat-shape-reference':layout.top.at(-1),
    'boat-shape-first':first<0?null:layout.top[first],
    'boat-shape-player':layout.actor,'boat-body-length-view':focus?.bounds??null};
}

function installBoatViews(kind, icons, actorPictures=[]) {
  const doc=document, cards=new Map();
  const make=(role,id)=>{
    const node=doc.createElement('div'),img=doc.createElement('img');
    node.dataset.boatView=role;node.dataset.sourceKey=id;
    node.style.cssText='position:fixed;pointer-events:none;z-index:4;background:#fff4d8;border:1px solid #45604b;border-radius:6px;box-sizing:border-box;';
    img.src=icons[id];img.alt=id;img.style.cssText='width:100%;height:100%;object-fit:contain;';
    node.append(img);node.hidden=true;doc.body.append(node);cards.set(role+':'+id,node);return node;
  };
  for(const id of Object.keys(icons))for(const role of ['top','bottom','reference','held'])make(role,id);
  const actor=doc.createElement('canvas');actor.dataset.boatView='actual-canvas-magnifier';
  actor.style.cssText='position:fixed;pointer-events:none;z-index:4;background:#fff4d8;border:1px solid #45604b;border-radius:6px;box-sizing:border-box;';
  actor.hidden=true;doc.body.append(actor);
  const lengthStrip=doc.createElement('div');
  lengthStrip.dataset.boatView='actual-body-length-strip';
  lengthStrip.dataset.source='w.body.length';
  lengthStrip.setAttribute('aria-label','当前小蛇的身体长度');
  lengthStrip.style.cssText='position:fixed;pointer-events:none;z-index:4;background:#fff4d8;border-radius:6px;';
  const join=doc.createElement('div');
  join.style.cssText='position:absolute;left:16px;top:13px;height:6px;background:#376b43;border-radius:3px;';
  lengthStrip.append(join);
  const lengthParts={head:[],body:[],tail:[]};
  if(kind==='snake'){
    for(const [role,count,index]of [['head',1,0],['body',4,1],['tail',1,2]]){
      for(let i=0;i<count;i++){
        const img=doc.createElement('img');img.src=actorPictures[index];
        img.alt=role==='head'?'小蛇头':role==='tail'?'小蛇尾':'小蛇身体';
        img.dataset.bodyPart=role;img.hidden=true;
        img.style.cssText='position:absolute;top:0;width:32px;height:32px;object-fit:contain;';
        lengthStrip.append(img);lengthParts[role].push(img);
      }
    }
  }
  lengthStrip.hidden=true;doc.body.append(lengthStrip);
  const rect=node=>{const r=node.getBoundingClientRect();return{x:r.left,y:r.top,w:r.width,h:r.height};};
  const place=(node,r)=>{node.hidden=false;Object.assign(node.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'});};
  const anchor=(id,r)=>{const node=doc.getElementById(id);if(!node)return;doc.body.append(node);
    node.hidden=!r;if(r){node.style.position='fixed';node.style.pointerEvents='none';place(node,r);}};
  return game=>{
    for(const node of cards.values())node.hidden=true;
    actor.hidden=true;
    lengthStrip.hidden=true;
    for(const parts of Object.values(lengthParts))for(const img of parts)img.hidden=true;
    anchor('boat-body-length-view',null);
    const model=boatViewModel(kind,game);
    if(!model)return;
    const board=rect(game.canvas),viewport={w:innerWidth,h:innerHeight};
    const controls=[...doc.querySelectorAll('button')].filter(n=>!n.hidden&&getComputedStyle(n).visibility!=='hidden')
      .map(rect).filter(r=>r.w>0&&r.h>0);
    const top=[...model.top,...(model.reference?[model.reference]:[])];
    const layout=boatViewLayout(board,viewport,top.length,model.bottom.length,controls);
    const lengthFocus=boatLengthFocus(kind,game,board,viewport,controls);
    anchor('boat-body-length-view',lengthFocus?.bounds??null);
    const lengthAnchor=doc.getElementById('boat-body-length-view');
    if(lengthAnchor&&lengthFocus)lengthAnchor.dataset.viewBinding=lengthFocus.mode;
    if(!layout)return;
    const lengthView=boatBodyLengthView(kind,game,board,viewport,controls);
    if(lengthView){
      place(lengthStrip,lengthView.bounds);lengthStrip.dataset.bodyLength=String(lengthView.length);
      join.style.width=(lengthView.length-1)*lengthView.unit+'px';
      const used={head:0,body:0,tail:0};
      lengthView.roles.forEach((role,index)=>{
        const img=lengthParts[role][used[role]++];
        if(!img)throw new Error('Actual snake body exceeds the approved picture pool');
        img.hidden=false;img.style.left=index*lengthView.unit+'px';
      });
    }
    const show=(role,id,r)=>{const node=cards.get(role+':'+id);if(!node)throw new Error('Unknown current picture '+id);
      place(node,r);return node;};
    top.forEach((id,i)=>show(i===model.top.length?'reference':'top',id,layout.top[i]));
    model.bottom.forEach((id,i)=>show('bottom',id,layout.bottom[i]));
    if(model.held)show('held',model.held,layout.held);
    const player=doc.getElementById('game-player');
    const region=boatActorRegion(kind,game,board,player?rect(player):null);
    if(region){
      place(actor,layout.actor);const ratio=devicePixelRatio||1;
      const width=Math.round(layout.actor.w*ratio),height=Math.round(layout.actor.h*ratio);
      if(actor.width!==width)actor.width=width;if(actor.height!==height)actor.height=height;
      const c=actor.getContext('2d');c.clearRect(0,0,width,height);
      const scale=Math.min(width/region.w,height/region.h),w=region.w*scale,h=region.h*scale;
      c.drawImage(game.canvas,region.x*game.canvas.width/1280,region.y*game.canvas.height/720,
        region.w*game.canvas.width/1280,region.h*game.canvas.height/720,(width-w)/2,(height-h)/2,w,h);
    }
    if(kind==='snake'){
      for(const [id,bounds]of Object.entries(boatSnakeTeachingTargets(model,layout,lengthFocus)))anchor(id,bounds);
    }else{
      const first=model.bottom.indexOf('parcel-yellow-leaf');
      anchor('boat-parcel-first',first<0?null:layout.bottom[first]);
      anchor('boat-parcel-player',layout.actor);
      anchor('boat-parcel-destination',{x:board.x,y:2,w:board.w,h:32});
      const action=[...doc.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='拿取或交付');
      if(action)anchor('boat-parcel-action',rect(action));
    }
  };
}

if(typeof module!=='undefined')module.exports={boatViewModel,boatViewLayout,boatActorRegion,boatBodyLengthView,boatLengthFocus,boatSnakeTeachingTargets};

K.ready({"title": "弯和尖都对，小蛇才长长", "sub": "沿弯弯的边看过去，两个端头都要尖。"});


const boatSpec=K.gameTemplates.compareSnake({
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:snake-backdrop__",
    "frames": [
      "__IMG:snake-head__",
      "__IMG:snake-body__",
      "__IMG:snake-tail__"
    ],
    "icons": {
      "shape-moon": "__IMG:shape-moon__",
      "shape-boat": "__IMG:shape-boat__",
      "moon-tilted": "__IMG:shape-crescent-side__",
      "shape-boat-side": "__IMG:shape-boat-side__",
      "shape-disc": "__IMG:shape-disc__",
      "shape-rounded": "__IMG:shape-rounded__",
      "shape-straight": "__IMG:shape-straight__"
    },
    "sticker": "__IMG:boat-reward__"
  },
  "doneText": "你抓住了弯边和两个尖端！",
  "cues": [
    {
      "goal": "shape-goal",
      "hint": "shape-hint",
      "hint2": "shape-help",
      "praise": "shape-praise"
    },
    {
      "goal": "shape-goal",
      "hint": "shape-hint",
      "hint2": "shape-help",
      "praise": "shape-praise"
    },
    {
      "goal": "shape-goal",
      "hint": "shape-hint",
      "hint2": "shape-help",
      "praise": "shape-praise"
    }
  ],
  "levels": [
    {
      "start": "shape-moon",
      "seconds": 0.82,
      "walls": [],
      "groups": {
        "shape-moon": "curved-two-points",
        "shape-boat": "curved-two-points",
        "moon-tilted": "curved-two-points",
        "shape-boat-side": "curved-two-points"
      },
      "rounds": [
        {
          "relation": "match",
          "foods": [
            [
              6,
              3,
              "shape-boat"
            ],
            [
              7,
              4,
              "shape-disc"
            ]
          ]
        }
      ],
      "hints": [
        "先沿边比一比，再回头找它的两个端头。",
        "边线要弯，两个端头都要尖。再看哪张两个条件都够。"
      ],
      "labels": {
        "shape-moon": "弯月",
        "shape-boat": "尖头小船",
        "moon-tilted": "转过的弯月",
        "shape-boat-side": "转过的尖船",
        "shape-disc": "圆盘",
        "shape-rounded": "圆头弯片",
        "shape-straight": "直纸梭"
      }
    },
    {
      "start": "shape-moon",
      "seconds": 0.67,
      "walls": [
        [
          4,
          2
        ]
      ],
      "groups": {
        "shape-moon": "curved-two-points",
        "shape-boat": "curved-two-points",
        "moon-tilted": "curved-two-points",
        "shape-boat-side": "curved-two-points"
      },
      "rounds": [
        {
          "relation": "match",
          "foods": [
            [
              5,
              3,
              "moon-tilted"
            ],
            [
              7,
              4,
              "shape-rounded"
            ]
          ]
        },
        {
          "relation": "match",
          "foods": [
            [
              3,
              2,
              "shape-boat"
            ],
            [
              7,
              2,
              "shape-disc"
            ],
            [
              6,
              4,
              "shape-rounded"
            ]
          ]
        }
      ],
      "hints": [
        "先沿边比一比，再回头找它的两个端头。",
        "边线要弯，两个端头都要尖。再看哪张两个条件都够。"
      ],
      "labels": {
        "shape-moon": "弯月",
        "shape-boat": "尖头小船",
        "moon-tilted": "转过的弯月",
        "shape-boat-side": "转过的尖船",
        "shape-disc": "圆盘",
        "shape-rounded": "圆头弯片",
        "shape-straight": "直纸梭"
      }
    },
    {
      "start": "shape-moon",
      "seconds": 0.55,
      "walls": [
        [
          4,
          2
        ],
        [
          6,
          3
        ]
      ],
      "groups": {
        "shape-moon": "curved-two-points",
        "shape-boat": "curved-two-points",
        "moon-tilted": "curved-two-points",
        "shape-boat-side": "curved-two-points"
      },
      "rounds": [
        {
          "relation": "match",
          "foods": [
            [
              5,
              3,
              "shape-boat-side"
            ],
            [
              7,
              4,
              "shape-straight"
            ],
            [
              3,
              4,
              "shape-rounded"
            ]
          ]
        },
        {
          "relation": "match",
          "foods": [
            [
              3,
              2,
              "shape-boat"
            ],
            [
              7,
              2,
              "shape-rounded"
            ],
            [
              8,
              4,
              "shape-straight"
            ]
          ]
        },
        {
          "relation": "match",
          "foods": [
            [
              7,
              1,
              "moon-tilted"
            ],
            [
              2,
              4,
              "shape-straight"
            ],
            [
              2,
              2,
              "shape-disc"
            ]
          ]
        }
      ],
      "hints": [
        "先沿边比一比，再回头找它的两个端头。",
        "边线要弯，两个端头都要尖。再看哪张两个条件都够。"
      ],
      "labels": {
        "shape-moon": "弯月",
        "shape-boat": "尖头小船",
        "moon-tilted": "转过的弯月",
        "shape-boat-side": "转过的尖船",
        "shape-disc": "圆盘",
        "shape-rounded": "圆头弯片",
        "shape-straight": "直纸梭"
      }
    }
  ]
});
const boatPresent=installBoatViews("snake",{"shape-moon": "__IMG:shape-moon__", "shape-boat": "__IMG:shape-boat__", "moon-tilted": "__IMG:shape-crescent-side__", "shape-boat-side": "__IMG:shape-boat-side__", "shape-disc": "__IMG:shape-disc__", "shape-rounded": "__IMG:shape-rounded__", "shape-straight": "__IMG:shape-straight__"},["__IMG:snake-head__","__IMG:snake-body__","__IMG:snake-tail__"]);
const boatOriginalTop=boatSpec.drawTop;
boatSpec.drawTop=(g,c)=>{if(boatOriginalTop)boatOriginalTop(g,c);boatPresent(g);};
K.game(boatSpec);
