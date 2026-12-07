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
const story = document.querySelector('#marble-story');
const evidence = document.querySelector('#marble-evidence');
const stockDraw = activity.draw;
let displayedStory = '';
let displayedResult = 0;
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w: world, level} = game.data;
  story.hidden = !world || !['play', 'between'].includes(game.state);
  evidence.hidden = story.hidden || !world.locked;
  if (story.hidden) return;
  const face = game.canvas.getBoundingClientRect();
  const location = Math.max(0, face.top - 34) + 'px';
  story.style.left = face.left + 8 + 'px';
  story.style.top = location;
  evidence.style.left = face.left + 95 + 'px';
  evidence.style.top = location;
  const values = level.story.join(' − ');
  if (values !== displayedStory) {
    story.textContent = values;
    displayedStory = values;
  }
  const result = world.locked ? Number(world.locked.value.slice('count-'.length)) : 0;
  if (result === displayedResult) return;
  displayedResult = result;
  evidence.replaceChildren(...Array.from({length: result}, () => document.createElement('i')));
};
K.game(activity);
