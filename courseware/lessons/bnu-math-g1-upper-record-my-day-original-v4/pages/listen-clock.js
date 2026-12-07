const levels = [
  {
    "rounds": [
      {
        "target": "seven",
        "cards": [
          "seven",
          "nine"
        ]
      },
      {
        "target": "nine",
        "cards": [
          "seven",
          "nine"
        ]
      }
    ],
    "drift": 14,
    "pace": 0.62,
    "tolerance": 62
  },
  {
    "rounds": [
      {
        "target": "eight-half",
        "cards": [
          "five-half",
          "eight-half",
          "five"
        ]
      },
      {
        "target": "five-half",
        "cards": [
          "eight-half",
          "five",
          "five-half"
        ]
      }
    ],
    "drift": 26,
    "pace": 0.86,
    "tolerance": 56
  },
  {
    "rounds": [
      {
        "target": "eleven-half",
        "cards": [
          "five-half",
          "eleven-half",
          "nine"
        ]
      },
      {
        "target": "five",
        "cards": [
          "five",
          "five-half",
          "eight-half"
        ]
      },
      {
        "target": "eight-half",
        "cards": [
          "nine",
          "five-half",
          "eight-half"
        ]
      }
    ],
    "drift": 41,
    "pace": 1.12,
    "tolerance": 51
  }
];
const icons = {
  seven:'__IMG:seven__',nine:'__IMG:nine__',five:'__IMG:five__',
  'five-half':'__IMG:five-half__','eight-half':'__IMG:eight-half__','eleven-half':'__IMG:eleven-half__'
};
const art = {icons, backdrop:'__IMG:pond__', frames:['__IMG:boat__','__IMG:boat-active__']};
const cues = levels.map(({rounds}) => ({
  goal:rounds[0].target, steps:rounds.map(({target}) => target),
  hint:'hint', hint2:'retry', praise:'praise'
}));
K.ready({title:'吹泡泡找钟面',sub:'先听时刻，再移动小艇，瞄准钟面吹泡泡。'});
const activity = K.gameTemplates.wordBubbles({levels,art,cues,voiceLead:true,stepVoiceLead:true});

// Extract identical visible cards from the stock game's current state. This rail adds no hit targets.
function projectReadingRail(game, rows) {
  let rail = document.getElementById('day-reading-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.id = 'day-reading-rail';
    rail.setAttribute('aria-hidden','true');
    rail.append(document.createElement('canvas'));
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = innerWidth, height = innerHeight;
  rail.hidden = width > 640 || height > 360 || frame.width < 160 ||
    !['play','between'].includes(game.state);
  if (rail.hidden) return;
  const board = rail.firstElementChild;
  if (board.width !== width || board.height !== height) {
    board.width = width;
    board.height = height;
  }
  const ink = board.getContext('2d');
  ink.clearRect(0,0,width,height);
  ink.strokeStyle = '#4d6659';
  const active = new Set();
  const size = 63, gap = 6;
  rows.forEach((cards,row) => {
    const sorted = cards.slice().sort((a,b) => a.x-b.x || a.y-b.y);
    const rowWidth = sorted.length*size + (sorted.length-1)*gap;
    const left = Math.max(3,Math.min(width-rowWidth-3,Math.round(frame.left+(frame.width-rowWidth)/2)));
    const top = row === 0 ? 2 : height-size-2;
    sorted.forEach(({id,src,x,y},index) => {
      const imageId = 'read-'+id;
      active.add(imageId);
      let image = document.getElementById(imageId);
      if (!image) {
        image = document.createElement('img');
        image.id = imageId;
        image.alt = '';
        rail.append(image);
      }
      if (image.getAttribute('src') !== src) image.src = src;
      const offset = left+index*(size+gap);
      image.style.left = offset+'px';
      image.style.top = top+'px';
      ink.beginPath();
      ink.moveTo(offset+size/2, row === 0 ? top+size : top);
      ink.lineTo(frame.left+x*frame.width/1280, frame.top+y*frame.height/720);
      ink.stroke();
    });
  });
  for (const im of rail.querySelectorAll('img')) if (!active.has(im.id)) im.remove();
}

const drawStock = activity.draw;
activity.draw = (game, context) => {
  drawStock(game, context);
  const {w,level} = game.data;
  if (!w || !level) return;
  const round = level.rounds[w.round];
  const candidates = (round?.cards ?? []).map((token,index) => {
    const gap = round.cards.length === 2 ? 310 : 238;
    const position = 640+(index-(round.cards.length-1)/2)*gap+
      Math.sin(w.t*level.pace+index*1.48+w.round*.9)*level.drift;
    return {id:'candidate-'+index,src:icons[token],x:position,y:250};
  });
  const caught = w.caught ? [{id:'caught',src:icons[w.caught.token],x:w.caught.x,y:round ? 357 : 250}] : [];
  projectReadingRail(game,[candidates,caught]);
};
K.game(activity);
