const config = {
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#S.....#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.42,
      "items": [
        {
          "x": 2,
          "y": 2,
          "group": "rect",
          "token": "block-rect-green"
        },
        {
          "x": 2,
          "y": 3,
          "group": "column",
          "token": "roller-gold"
        }
      ],
      "docks": [
        {
          "x": 4,
          "y": 2,
          "group": "rect",
          "sample": "block-rect-red"
        },
        {
          "x": 5,
          "y": 3,
          "group": "column",
          "sample": "roller-blue"
        }
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#S.....#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.37,
      "items": [
        {
          "x": 2,
          "y": 2,
          "group": "cube",
          "token": "block-cube-blue"
        },
        {
          "x": 3,
          "y": 3,
          "group": "rect",
          "token": "block-rect-green"
        },
        {
          "x": 2,
          "y": 4,
          "group": "column",
          "token": "roller-gold"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "group": "cube",
          "sample": "block-cube-gold"
        },
        {
          "x": 6,
          "y": 3,
          "group": "rect",
          "sample": "block-rect-red"
        },
        {
          "x": 5,
          "y": 4,
          "group": "column",
          "sample": "roller-blue"
        }
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#S......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "step": 0.34,
      "items": [
        {
          "x": 2,
          "y": 2,
          "group": "column",
          "token": "roller-blue"
        },
        {
          "x": 3,
          "y": 3,
          "group": "cube",
          "token": "block-cube-gold"
        },
        {
          "x": 3,
          "y": 4,
          "group": "rect",
          "token": "block-rect-red"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "group": "column",
          "sample": "roller-gold"
        },
        {
          "x": 5,
          "y": 3,
          "group": "cube",
          "sample": "block-cube-blue"
        },
        {
          "x": 7,
          "y": 4,
          "group": "rect",
          "sample": "block-rect-green"
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-goal",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-goal",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-goal",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    }
  ],
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:sort-backdrop__",
    "frames": ["__IMG:sort-cart__"],
    "icons": {
      "block-rect-green": "__IMG:block-rect-green__",
      "block-rect-red": "__IMG:block-rect-red__",
      "block-cube-blue": "__IMG:block-cube-blue__",
      "block-cube-gold": "__IMG:block-cube-gold__",
      "roller-gold": "__IMG:roller-gold__",
      "roller-blue": "__IMG:roller-blue__"
    }
  }
};
K.ready({title:'把积木送回同形盒'});
const game = K.gameTemplates.sortingDepot(config);
const draw = game.draw;
const rail = document.querySelector('#block-view');
document.body.append(rail);
let shownLevel;
game.draw = (runtime, context) => {
  draw(runtime, context);
  rail.hidden = runtime.state !== 'play' && runtime.state !== 'between';
  const level = runtime.data.level;
  if (rail.hidden || !level || level === shownLevel) return;
  shownLevel = level;
  const tokens = document.createElement('figure');
  const patterns = document.createElement('figure');
  for (const [container, keys] of [[tokens, level.items.map(item => item.token)],
    [patterns, level.docks.map(dock => dock.sample)]]) {
    for (const key of keys) {
      const image = new Image();
      image.src = config.art.icons[key];
      image.alt = '';
      container.append(image);
    }
  }
  rail.replaceChildren(tokens, patterns);
};
K.game(game);
