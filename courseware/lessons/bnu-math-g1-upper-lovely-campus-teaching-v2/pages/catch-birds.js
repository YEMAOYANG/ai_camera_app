const config = {
  "voiceLead": true,
  "title": "一鸟一格",
  "sub": "移动小车接小鸟，一只对应一个空格；满篮要换。",
  "doneText": "小鸟都找到自己的空格！",
  "levels": [
    {
      "capacity": [
        1,
        1
      ],
      "batches": [
        [
          1,
          0
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 6.8,
      "catchRadius": 140,
      "wind": 0,
      "hints": [
        "看准小鸟，移车到它落下的地方。",
        "满篮先不接，按双箭头换到有空格的篮。"
      ]
    },
    {
      "capacity": [
        1,
        2
      ],
      "batches": [
        [
          1,
          2
        ],
        [
          1,
          0
        ],
        [
          1,
          1
        ]
      ],
      "seconds": 6.3,
      "catchRadius": 140,
      "wind": 0,
      "hints": [
        "看准小鸟，移车到它落下的地方。",
        "满篮先不接，按双箭头换到有空格的篮。"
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
          1,
          2
        ],
        [
          1,
          0
        ],
        [
          1,
          1
        ]
      ],
      "seconds": 5.8,
      "catchRadius": 128,
      "wind": 0,
      "hints": [
        "看准小鸟，移车到它落下的地方。",
        "满篮先不接，按双箭头换到有空格的篮。"
      ]
    },
    {
      "capacity": [
        2,
        3
      ],
      "batches": [
        [
          1,
          0
        ],
        [
          1,
          2
        ],
        [
          1,
          1
        ],
        [
          1,
          0
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 5.4,
      "catchRadius": 128,
      "wind": 0,
      "hints": [
        "看准小鸟，移车到它落下的地方。",
        "满篮先不接，按双箭头换到有空格的篮。"
      ]
    }
  ],
  "art": {
    "backdrop": "__IMG:campus__",
    "sticker": "__IMG:butterfly__",
    "frames": [
      "__IMG:cart__"
    ],
    "icons": {
      "fruit": "__IMG:bird__"
    }
  },
  "cues": [
    {
      "goal": "catch-goal",
      "hint": "catch-hint",
      "hint2": "catch-hint2",
      "praise": "catch-praise"
    },
    {
      "goal": "catch-goal",
      "hint": "catch-hint",
      "hint2": "catch-hint2",
      "praise": "catch-praise"
    },
    {
      "goal": "catch-goal",
      "hint": "catch-hint",
      "hint2": "catch-hint2",
      "praise": "catch-praise"
    },
    {
      "goal": "catch-goal",
      "hint": "catch-hint",
      "hint2": "catch-hint2",
      "praise": "catch-praise"
    }
  ]
};
K.ready({title:config.title,sub:config.sub});
for (const id of ['game-player','game-target','game-goal','campus-catch-proof']) K.stage().append(K.$('#'+id));
const options = K.gameTemplates.orchardCatch(config);
const bird = K.$('#campus-bird-art');
function campusBankViews(game) {
  const w=game.data?.w, l=game.data?.level;
  if (!w||!l) return [];
  return l.capacity.map((capacity,side)=>({side,capacity,filled:w.fill[side],active:side===w.side,x:[199,1081][side]}));
}
function campusContain(c,image,x,y,width,height) {
  if (!image.complete||!image.naturalWidth) return false;
  const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  c.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);return true;
}
options.drawTop=(game,c)=>{
  const views=campusBankViews(game),w=game.data?.w,l=game.data?.level;
  if (!views.length) return;
  // Enlarge only the registered single bird in the original, public slot bank.
  // Empty slots stay empty; neither the pilot nor the next target selects this view.
  for (const bank of views) {
    c.save();c.fillStyle='#fff2d7';c.fillRect(bank.x-137,113,274,96);
    const step=Math.min(88,248/bank.capacity),start=bank.x-(bank.capacity-1)*step/2;
    for(let i=0;i<bank.capacity;i++) {
      const x=start+i*step,size=Math.min(86,step-6);
      c.strokeStyle=bank.active?'#7d3926':'#275343';c.lineWidth=4;
      K.draw.rr(c,x-size/2,161-size/2,size,size,12);c.stroke();
      if(i<bank.filled&&!campusContain(c,bird,x-size/2+3,161-size/2+3,size-6,size-6)) {
        throw new Error('counted bird image is not decoded');
      }
    }
    c.restore();
  }
  if(w.index<l.batches.length) {
    const landing=[350,640,930][l.batches[w.index][1]],p=Math.min(1,Math.max(0,w.fall));
    const y=259+(491-259)*p;
    c.save();c.fillStyle='#fff5de';K.draw.rr(c,landing-56,y-57,112,114,22);c.fill();
    campusContain(c,bird,landing-50,y-51,100,102);c.restore();
  }
};
const setup=options.setup;
options.setup=game=>{
  setup(game);
  game.follow('#campus-catch-proof',()=>{
    const bank=campusBankViews(game).find(v=>v.active);
    return bank?{x:bank.x-155,y:96,w:310,h:132}:null;
  });
};
options.onState=(_,state)=>{
  if(state.demo===false) K.$$('.teach-hl',K.stage()).forEach(n=>n.classList.remove('teach-hl'));
};
K.game(options);
