const config = {
  "levels": [
    {
      "timeline": [
        5,
        3,
        -2
      ],
      "targets": [
        {
          "x": 448,
          "value": "count-6"
        },
        {
          "x": 640,
          "value": "count-8"
        },
        {
          "x": 832,
          "value": "count-7"
        }
      ],
      "queue": [
        "first",
        "second"
      ],
      "pairs": [
        [
          "first",
          "count-8"
        ],
        [
          "second",
          "count-6"
        ]
      ],
      "speed": 470,
      "drift": 0,
      "targetWidth": 136,
      "targetHeight": 108,
      "listenOnly": true
    },
    {
      "timeline": [
        7,
        -4,
        2
      ],
      "targets": [
        {
          "x": 414,
          "value": "count-2"
        },
        {
          "x": 558,
          "value": "count-3"
        },
        {
          "x": 702,
          "value": "count-5"
        },
        {
          "x": 846,
          "value": "count-4"
        }
      ],
      "queue": [
        "first",
        "second"
      ],
      "pairs": [
        [
          "first",
          "count-3"
        ],
        [
          "second",
          "count-5"
        ]
      ],
      "speed": 500,
      "drift": 6,
      "targetWidth": 136,
      "targetHeight": 108,
      "listenOnly": true
    },
    {
      "timeline": [
        4,
        1,
        4
      ],
      "targets": [
        {
          "x": 414,
          "value": "count-4"
        },
        {
          "x": 558,
          "value": "count-5"
        },
        {
          "x": 702,
          "value": "count-9"
        },
        {
          "x": 846,
          "value": "count-7"
        }
      ],
      "queue": [
        "first",
        "second"
      ],
      "pairs": [
        [
          "first",
          "count-5"
        ],
        [
          "second",
          "count-9"
        ]
      ],
      "speed": 540,
      "drift": 10,
      "targetWidth": 136,
      "targetHeight": 108,
      "listenOnly": true
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "p05-l1-goal",
      "hint": "p05-l1-hint",
      "hint2": "p05-l1-hint2",
      "praise": "p05-l1-praise"
    },
    {
      "goal": "p05-l2-goal",
      "hint": "p05-l2-hint",
      "hint2": "p05-l2-hint2",
      "praise": "p05-l2-praise"
    },
    {
      "goal": "p05-l3-goal",
      "hint": "p05-l3-hint",
      "hint2": "p05-l3-hint2",
      "praise": "p05-l3-praise"
    }
  ],
  "art": {
    "frames": [
      "__IMG:prop-beat-ball__"
    ],
    "backdrop": "__IMG:beat-stage__",
    "sticker": "__IMG:prop-beat-ball__",
    "icons": {
      "count-1": "__IMG:dots-1__",
      "count-2": "__IMG:dots-2__",
      "count-3": "__IMG:dots-3__",
      "count-4": "__IMG:dots-4__",
      "count-5": "__IMG:dots-5__",
      "count-6": "__IMG:dots-6__",
      "count-7": "__IMG:dots-7__",
      "count-8": "__IMG:dots-8__",
      "count-9": "__IMG:dots-9__",
      "count-10": "__IMG:dots-10__"
    }
  }
};

K.ready({title: '节拍球：找每次变化后的点组', img: config.art.backdrop});
const activity = K.gameTemplates.magnetMarbles(config);
const rail = document.querySelector('#beat-rail');
const markers = document.querySelector('#beat-markers');
const story = document.querySelector('#beat-sequence');
const demo = document.querySelector('#beat-demo');
const canvas = rail.querySelector('canvas');
const stockSetup = activity.setup;
const stockDraw = activity.draw;
let shownLevel, shownStep = -1;
function chipPicture(count) {
  const img = document.createElement('img');
  img.src = config.art.icons['count-' + count];
  img.alt = '';
  return img;
}
activity.setup = (game) => {
  stockSetup(game);
  document.body.append(rail);
};
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w: world, level} = game.data;
  const face = game.canvas.getBoundingClientRect();
  rail.hidden = !world || !['play','between'].includes(game.state) || face.width < 160;
  if (rail.hidden) return;
  const newLevel = shownLevel !== level;
  const [initial, first, second] = level.timeline;
  if (newLevel) {
    markers.replaceChildren(...world.targets.map(target => {
      const chip = document.createElement('span');
      chip.append(chipPicture(Number(target.value.slice('count-'.length))));
      return chip;
    }));
    demo.replaceChildren(...[initial, Math.abs(first), initial + first].map(count => {
      const chip = document.createElement('span');
      chip.append(chipPicture(count));
      return chip;
    }));
    shownLevel = level;
  }
  const step = Math.min(world.i, 1);
  if (newLevel || shownStep !== step) {
    const change = step ? second : first;
    story.replaceChildren(...[step ? initial + first : initial, change > 0 ? '+' + change : '−' + Math.abs(change)].map(value => {
      const cue = document.createElement('span');
      cue.textContent = value;
      return cue;
    }));
    shownStep = step;
  }
  demo.hidden = !(game.auto && game.autoLoop && game.level === 0);
  demo.style.left = face.left + 'px';
  demo.style.width = face.width + 'px';
  demo.style.top = (face.bottom + 3) + 'px';
  const top = Math.max(2, face.top - 35);
  const left = face.left + (face.width - (world.targets.length*41-3))/2 + 12;
  story.style.left = Math.max(4,left-72) + 'px';
  story.style.top = top + 'px';
  markers.style.left = left + 'px';
  markers.style.top = top + 'px';
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  const lines = canvas.getContext('2d');
  lines.clearRect(0,0,canvas.width,canvas.height);
  lines.strokeStyle = '#254b3d';
  const expected = level.pairs[step][1];
  world.targets.forEach((target,index) => {
    const badge = markers.children[index];
    badge.dataset.hit = String(target.used);
    badge.dataset.hint = String(world.help && world.i < level.queue.length && target.value === expected);
    const x = target.x + Math.sin(world.time*2.4 + target.x*.019)*level.drift;
    lines.beginPath();
    lines.moveTo(left+19+41*index,top+33);
    lines.lineTo(face.left+x*face.width/1280,face.top+229*face.height/720);
    lines.stroke();
  });
};
K.game(activity);
