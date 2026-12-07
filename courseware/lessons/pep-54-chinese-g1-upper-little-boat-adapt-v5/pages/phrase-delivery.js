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

function installBoatViews(kind, icons) {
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
  const rect=node=>{const r=node.getBoundingClientRect();return{x:r.left,y:r.top,w:r.width,h:r.height};};
  const place=(node,r)=>{node.hidden=false;Object.assign(node.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'});};
  const anchor=(id,r)=>{const node=doc.getElementById(id);if(!node)return;doc.body.append(node);
    node.hidden=!r;if(r){node.style.position='fixed';node.style.pointerEvents='none';place(node,r);}};
  return game=>{
    for(const node of cards.values())node.hidden=true;
    actor.hidden=true;
    const model=boatViewModel(kind,game);
    if(!model)return;
    const board=rect(game.canvas),viewport={w:innerWidth,h:innerHeight};
    const controls=[...doc.querySelectorAll('button')].filter(n=>!n.hidden&&getComputedStyle(n).visibility!=='hidden')
      .map(rect).filter(r=>r.w>0&&r.h>0);
    const top=[...model.top,...(model.reference?[model.reference]:[])];
    const layout=boatViewLayout(board,viewport,top.length,model.bottom.length,controls);
    if(!layout)return;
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
      anchor('boat-shape-reference',layout.top.at(-1));
      anchor('boat-shape-first',model.top.length?layout.top[model.top.indexOf('shape-boat')]:null);
      anchor('boat-shape-player',layout.actor);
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

if(typeof module!=='undefined')module.exports={boatViewModel,boatViewLayout,boatActorRegion};

K.ready({"title": "听清样子，邮车送对包裹", "sub": "近处拿，远处送。每一步听完再开车。"});


const boatSpec=K.gameTemplates.listenDelivery({
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:delivery-backdrop__",
    "frames": [
      "__IMG:delivery-cart__",
      "__IMG:delivery-cart-load__",
      "__IMG:delivery-glider__"
    ],
    "icons": {
      "parcel-yellow-leaf": "__IMG:parcel-yellow-leaf__",
      "parcel-green-leaf": "__IMG:parcel-green-leaf__",
      "parcel-red-scarf": "__IMG:parcel-red-scarf__",
      "parcel-blue-scarf": "__IMG:parcel-blue-scarf__",
      "parcel-blue-cap": "__IMG:parcel-blue-cap__",
      "recipient-rabbit": "__IMG:recipient-rabbit__",
      "recipient-turtle": "__IMG:recipient-turtle__",
      "recipient-cat": "__IMG:recipient-cat__"
    },
    "sticker": "__IMG:boat-reward__"
  },
  "doneText": "每份东西都送对了！",
  "cues": [
    {
      "goal": "take-yellow",
      "hint": "parcel-hint",
      "hint2": "parcel-help",
      "praise": "parcel-praise",
      "steps": [
        "take-yellow",
        "give-rabbit"
      ]
    },
    {
      "goal": "take-red",
      "hint": "parcel-hint",
      "hint2": "parcel-help",
      "praise": "parcel-praise",
      "steps": [
        "take-red",
        "give-turtle",
        "take-yellow",
        "give-cat"
      ]
    },
    {
      "goal": "take-blue",
      "hint": "parcel-hint",
      "hint2": "parcel-help",
      "praise": "parcel-praise",
      "steps": [
        "take-blue",
        "give-cat",
        "take-cap",
        "give-turtle",
        "take-red",
        "give-rabbit"
      ]
    }
  ],
  "levels": [
    {
      "pickup": [
        [
          "parcel-yellow-leaf",
          5
        ],
        [
          "parcel-green-leaf",
          2
        ]
      ],
      "drop": [
        [
          "recipient-rabbit",
          5
        ],
        [
          "recipient-turtle",
          2
        ]
      ],
      "orders": [
        [
          "parcel-yellow-leaf",
          "recipient-rabbit"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.88,
          "spacing": 5.7,
          "phase": 0
        }
      ],
      "step": 0.34,
      "hints": [
        "重听一遍，听清样子和名字。",
        "看亮起来的地方，再慢慢靠近。"
      ],
      "labels": {
        "parcel-yellow-leaf": "黄叶",
        "parcel-green-leaf": "绿叶",
        "parcel-red-scarf": "红围巾",
        "parcel-blue-scarf": "蓝围巾",
        "parcel-blue-cap": "蓝圆帽",
        "recipient-rabbit": "小兔",
        "recipient-turtle": "乌龟",
        "recipient-cat": "小猫"
      }
    },
    {
      "pickup": [
        [
          "parcel-red-scarf",
          2
        ],
        [
          "parcel-blue-scarf",
          6
        ],
        [
          "parcel-yellow-leaf",
          8
        ]
      ],
      "drop": [
        [
          "recipient-turtle",
          1
        ],
        [
          "recipient-cat",
          5
        ],
        [
          "recipient-rabbit",
          7
        ]
      ],
      "orders": [
        [
          "parcel-red-scarf",
          "recipient-turtle"
        ],
        [
          "parcel-yellow-leaf",
          "recipient-cat"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.25,
          "spacing": 4.6,
          "phase": 2
        },
        {
          "row": 3,
          "speed": 1.36,
          "spacing": 4.6,
          "phase": 1
        }
      ],
      "step": 0.28,
      "hints": [
        "重听一遍，听清样子和名字。",
        "看亮起来的地方，再慢慢靠近。"
      ],
      "labels": {
        "parcel-yellow-leaf": "黄叶",
        "parcel-green-leaf": "绿叶",
        "parcel-red-scarf": "红围巾",
        "parcel-blue-scarf": "蓝围巾",
        "parcel-blue-cap": "蓝圆帽",
        "recipient-rabbit": "小兔",
        "recipient-turtle": "乌龟",
        "recipient-cat": "小猫"
      }
    },
    {
      "pickup": [
        [
          "parcel-blue-scarf",
          1
        ],
        [
          "parcel-blue-cap",
          4
        ],
        [
          "parcel-red-scarf",
          7
        ]
      ],
      "drop": [
        [
          "recipient-cat",
          6
        ],
        [
          "recipient-turtle",
          2
        ],
        [
          "recipient-rabbit",
          4
        ]
      ],
      "orders": [
        [
          "parcel-blue-scarf",
          "recipient-cat"
        ],
        [
          "parcel-blue-cap",
          "recipient-turtle"
        ],
        [
          "parcel-red-scarf",
          "recipient-rabbit"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.8,
          "spacing": 3.9,
          "phase": 0.7
        },
        {
          "row": 2,
          "speed": 1.65,
          "spacing": 4,
          "phase": 2.2
        },
        {
          "row": 3,
          "speed": -1.6,
          "spacing": 3.9,
          "phase": 1.4
        }
      ],
      "step": 0.22,
      "hints": [
        "重听一遍，听清样子和名字。",
        "看亮起来的地方，再慢慢靠近。"
      ],
      "labels": {
        "parcel-yellow-leaf": "黄叶",
        "parcel-green-leaf": "绿叶",
        "parcel-red-scarf": "红围巾",
        "parcel-blue-scarf": "蓝围巾",
        "parcel-blue-cap": "蓝圆帽",
        "recipient-rabbit": "小兔",
        "recipient-turtle": "乌龟",
        "recipient-cat": "小猫"
      }
    }
  ]
});
const boatPresent=installBoatViews("delivery",{"parcel-yellow-leaf": "__IMG:parcel-yellow-leaf__", "parcel-green-leaf": "__IMG:parcel-green-leaf__", "parcel-red-scarf": "__IMG:parcel-red-scarf__", "parcel-blue-scarf": "__IMG:parcel-blue-scarf__", "parcel-blue-cap": "__IMG:parcel-blue-cap__", "recipient-rabbit": "__IMG:recipient-rabbit__", "recipient-turtle": "__IMG:recipient-turtle__", "recipient-cat": "__IMG:recipient-cat__"});
const boatOriginalTop=boatSpec.drawTop;
boatSpec.drawTop=(g,c)=>{if(boatOriginalTop)boatOriginalTop(g,c);boatPresent(g);};
K.game(boatSpec);
