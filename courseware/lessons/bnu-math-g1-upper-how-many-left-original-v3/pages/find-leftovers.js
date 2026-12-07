const config = {
  "levels": [
    {
      "story": [
        3,
        2
      ],
      "targets": [
        {
          "x": 468,
          "value": "count-2"
        },
        {
          "x": 640,
          "value": "count-1"
        },
        {
          "x": 812,
          "value": "count-3"
        }
      ],
      "queue": [
        "story-3-2"
      ],
      "pairs": [
        [
          "story-3-2",
          "count-1"
        ]
      ],
      "speed": 490,
      "drift": 0,
      "targetWidth": 142,
      "targetHeight": 120,
      "symbol": "−",
      "listenOnly": true
    },
    {
      "story": [
        4,
        2
      ],
      "targets": [
        {
          "x": 468,
          "value": "count-2"
        },
        {
          "x": 640,
          "value": "count-3"
        },
        {
          "x": 812,
          "value": "count-4"
        }
      ],
      "queue": [
        "story-4-2"
      ],
      "pairs": [
        [
          "story-4-2",
          "count-2"
        ]
      ],
      "speed": 530,
      "drift": 7,
      "targetWidth": 142,
      "targetHeight": 120,
      "symbol": "−",
      "listenOnly": true
    },
    {
      "story": [
        5,
        2
      ],
      "targets": [
        {
          "x": 468,
          "value": "count-2"
        },
        {
          "x": 640,
          "value": "count-3"
        },
        {
          "x": 812,
          "value": "count-1"
        }
      ],
      "queue": [
        "story-5-2"
      ],
      "pairs": [
        [
          "story-5-2",
          "count-3"
        ]
      ],
      "speed": 560,
      "drift": 15,
      "targetWidth": 142,
      "targetHeight": 120,
      "symbol": "−",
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
      "__IMG:toy-marble__"
    ],
    "icons": {
      "count-1": "__IMG:dot-card-1__",
      "count-2": "__IMG:dot-card-2__",
      "count-3": "__IMG:dot-card-3__",
      "count-4": "__IMG:dot-card-4__"
    },
    "backdrop": "__IMG:marble-stage__",
    "sticker": "__IMG:toy-marble__"
  }
};

K.ready({title: '弹珠台：只找还留下的一组', img: config.art.backdrop});
const activity = K.gameTemplates.magnetMarbles(config);
const rail = document.querySelector('#marble-projection');
const connectors = rail.querySelector('canvas');
const stockSetup = activity.setup;
activity.setup = game => {
  stockSetup(game);
  document.body.append(rail);
};
const story = document.querySelector('#marble-story');
const targets = document.querySelector('#marble-targets');
const evidence = document.querySelector('#marble-evidence');
const countDemo = document.querySelector('#marble-count-demo');
const countSteps = [...countDemo.querySelectorAll('.count-step')];
const buttonArt = '__IMG:prop-button__';
const countFor = target => Number(target.value.slice('count-'.length));
const stockDraw = activity.draw;
let displayedStory = '';
let displayedTargets = '';
let displayedDemo = '';
function countTokens(quantity, taken = 0) {
  return Array.from({length: quantity}, (_, index) => {
    const token = document.createElement('span');
    token.className = 'count-token';
    token.dataset.crossed = String(index < taken);
    const button = document.createElement('img');
    button.src = buttonArt;
    button.alt = '';
    token.append(button);
    return token;
  });
}
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w: world, level} = game.data;
  const face = game.canvas.getBoundingClientRect();
  const {innerWidth: width, innerHeight: height} = window;
  rail.hidden = !world || !['play', 'between'].includes(game.state) || face.width < 160;
  if (rail.hidden) return;
  countDemo.hidden = !(game.auto && game.autoLoop && game.level === 0);
  if (!countDemo.hidden) {
    countDemo.style.left = face.left + 'px';
    countDemo.style.top = face.bottom + 2 + 'px';
    countDemo.style.width = face.width + 'px';
    const key = level.story.join(',');
    if (key !== displayedDemo) {
      const [before, taken] = level.story;
      countSteps[0].replaceChildren(...countTokens(before));
      countSteps[1].replaceChildren(...countTokens(before, taken));
      countSteps[2].replaceChildren(...countTokens(before - taken));
      displayedDemo = key;
    }
  }
  if (connectors.width !== width || connectors.height !== height) {
    connectors.width = width;
    connectors.height = height;
  }
  const wires = connectors.getContext('2d');
  wires.clearRect(0, 0, width, height);
  wires.strokeStyle = '#355646';
  const top = Math.max(2, face.top - 42);
  const stripLeft = face.left + (face.width - 118) / 2 + 27;
  story.style.left = Math.max(2, stripLeft - 68) + 'px';
  story.style.top = top + 'px';
  targets.style.left = stripLeft + 'px';
  targets.style.top = top + 'px';
  const values = level.story.join(' − ');
  if (values !== displayedStory) {
    story.textContent = values;
    displayedStory = values;
  }
  const signature = world.targets.map(target => target.value).join(',');
  if (signature !== displayedTargets) {
    targets.replaceChildren(...world.targets.map(target => {
      const card = document.createElement('div');
      card.className = 'target-projection';
      const count = countFor(target);
      card.dataset.single = String(count === 1);
      card.append(...Array.from({length: count}, () => document.createElement('i')));
      return card;
    }));
    displayedTargets = signature;
  }
  const correct = level.pairs[0][1];
  evidence.hidden = !world.locked;
  world.targets.forEach((target, index) => {
    const card = targets.children[index];
    card.dataset.help = String(world.help && target.value === correct && !target.used);
    card.dataset.hit = String(target.used);
    const x = target.x + Math.sin(world.time * 2.4 + target.x * .019) * level.drift;
    const projectedX = stripLeft + index * 41 + 18;
    wires.beginPath();
    wires.moveTo(projectedX, top + 34);
    wires.lineTo(face.left + x * face.width / 1280, face.top + 229 * face.height / 720);
    wires.stroke();
    if (target === world.locked) {
      evidence.style.left = stripLeft + index * 41 - 1 + 'px';
      evidence.style.top = top + 'px';
    }
  });
};
K.game(activity);
