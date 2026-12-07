const config = {
  "voiceLead": true,
  "title": "外形搬运站",
  "sub": "从物品背后推，把相像的外形放在一起。",
  "doneText": "球和书都找到相像的轮廓了！",
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "ball",
          "group": "round"
        },
        {
          "x": 3,
          "y": 3,
          "token": "book",
          "group": "long"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "round-outline",
          "group": "round"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "long-outline",
          "group": "long"
        }
      ],
      "hints": [
        "先看物品的外边，再看托盘的轮廓。",
        "小车只能推。绕到物品背后，推偏可撤回。"
      ],
      "labels": {
        "ball": "皮球",
        "book": "书",
        "round-outline": "圆圈",
        "long-outline": "长长方方的轮廓"
      }
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..#....#",
        "#.S.....#",
        "#.......#",
        "#########"
      ],
      "step": 0.27,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "ball",
          "group": "round"
        },
        {
          "x": 4,
          "y": 4,
          "token": "book",
          "group": "long"
        },
        {
          "x": 3,
          "y": 3,
          "token": "book",
          "group": "long"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "round-outline",
          "group": "round"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "long-outline",
          "group": "long"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "long-outline",
          "group": "long"
        }
      ],
      "hints": [
        "先看物品的外边，再看托盘的轮廓。",
        "小车只能推。绕到物品背后，推偏可撤回。"
      ],
      "labels": {
        "ball": "皮球",
        "book": "书",
        "round-outline": "圆圈",
        "long-outline": "长长方方的轮廓"
      }
    },
    {
      "map": [
        "##########",
        "#........#",
        "#..#.....#",
        "#.S......#",
        "#....#...#",
        "#........#",
        "##########"
      ],
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "ball",
          "group": "round"
        },
        {
          "x": 7,
          "y": 4,
          "token": "ball",
          "group": "round"
        },
        {
          "x": 4,
          "y": 2,
          "token": "book",
          "group": "long"
        },
        {
          "x": 4,
          "y": 5,
          "token": "book",
          "group": "long"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "round-outline",
          "group": "round"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "round-outline",
          "group": "round"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "long-outline",
          "group": "long"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "long-outline",
          "group": "long"
        }
      ],
      "hints": [
        "先看物品的外边，再看托盘的轮廓。",
        "小车只能推。绕到物品背后，推偏可撤回。"
      ],
      "labels": {
        "ball": "皮球",
        "book": "书",
        "round-outline": "圆圈",
        "long-outline": "长长方方的轮廓"
      }
    }
  ],
  "art": {
    "backdrop": "__IMG:campus__",
    "sticker": "__IMG:butterfly__",
    "frames": [
      "__IMG:cart__"
    ],
    "icons": {
      "ball": "__IMG:ball__",
      "book": "__IMG:book__",
      "round-outline": "__IMG:round-outline__",
      "long-outline": "__IMG:long-outline__"
    }
  },
  "cues": [
    {
      "goal": "shape-goal",
      "hint": "shape-hint",
      "hint2": "shape-hint2",
      "praise": "shape-praise"
    },
    {
      "goal": "shape-goal",
      "hint": "shape-hint",
      "hint2": "shape-hint2",
      "praise": "shape-praise"
    },
    {
      "goal": "shape-goal",
      "hint": "shape-hint",
      "hint2": "shape-hint2",
      "praise": "shape-praise"
    }
  ]
};
K.ready({title:config.title,sub:config.sub});
for(const id of ['game-player','game-target','game-goal','campus-round-dock','campus-shape-proof']) K.stage().append(K.$('#'+id));
const options=K.gameTemplates.sortingDepot(config);
function campusDockBox(world,dock) {
  return {x:world.ox+dock.x*world.s,y:world.oy+dock.y*world.s,w:world.s,h:world.s};
}
function campusParkedView(game) {
  const w=game.data?.w,l=game.data?.level;
  if(!w||!l) return null;
  const i=w.state.items.findIndex(p=>p<0);
  if(i<0) return null;
  const p=-1-w.state.items[i],cols=l.map[0].length;
  return {token:l.items[i].token,group:l.items[i].group,x:p%cols,y:Math.floor(p/cols)};
}
const setup=options.setup;
options.setup=game=>{
  setup(game);
  game.follow('#campus-round-dock',()=>{
    const w=game.data?.w,l=game.data?.level;
    const dock=l?.docks.find(d=>d.group==='round');
    return w&&dock?campusDockBox(w,dock):null;
  });
  game.follow('#campus-shape-proof',()=>{
    const w=game.data?.w,parked=campusParkedView(game);
    return w&&parked?campusDockBox(w,parked):null;
  });
};
options.drawTop=(game,c)=>{
  const w=game.data?.w,parked=campusParkedView(game);
  if(!w||!parked) return;
  const r=campusDockBox(w,parked),pad=w.s*.10;
  // This outline surrounds the item already parked by the real rule. It never
  // previews a correct unplayed target or changes collision/parking geometry.
  c.save();c.strokeStyle='#b85337';c.lineWidth=5;
  if(parked.group==='round') {c.beginPath();c.ellipse(r.x+r.w/2,r.y+r.h/2,r.w/2-pad,r.h/2-pad,0,0,2*Math.PI);c.stroke();}
  else c.strokeRect(r.x+pad,r.y+pad,r.w-2*pad,r.h-2*pad);
  c.restore();
};
options.onState=(_,state)=>{
  if(state.demo===false) K.$$('.teach-hl',K.stage()).forEach(n=>n.classList.remove('teach-hl'));
};
K.game(options);
