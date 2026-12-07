K.ready({"title": "点点卡进货位"});
const config = {
  "voiceLead": true,
  "levels": [
    {
      "map": [
        "#########",
        "#.......#",
        "#..S....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "dots-2",
          "group": "2"
        },
        {
          "x": 4,
          "y": 4,
          "token": "dots-3",
          "group": "3"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-3",
          "group": "3"
        },
        {
          "x": 7,
          "y": 3,
          "sample": "dock-2",
          "group": "2"
        }
      ],
      "step": 0.33
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..S....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "dots-3",
          "group": "3"
        },
        {
          "x": 4,
          "y": 4,
          "token": "dots-5",
          "group": "5"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-5",
          "group": "5"
        },
        {
          "x": 7,
          "y": 3,
          "sample": "dock-3",
          "group": "3"
        }
      ],
      "step": 0.305
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..S....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "dots-4",
          "group": "4"
        },
        {
          "x": 4,
          "y": 4,
          "token": "dots-2",
          "group": "2"
        },
        {
          "x": 5,
          "y": 5,
          "token": "dots-5",
          "group": "5"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "dock-2",
          "group": "2"
        },
        {
          "x": 7,
          "y": 3,
          "sample": "dock-4",
          "group": "4"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "dock-5",
          "group": "5"
        }
      ],
      "step": 0.28
    }
  ],
  "art": {
    "icons": {
      "dots-1": "__IMG:dots-1__",
      "dots-2": "__IMG:dots-2__",
      "dots-3": "__IMG:dots-3__",
      "dots-4": "__IMG:dots-4__",
      "dots-5": "__IMG:dots-5__",
      "dock-1": "__IMG:dock-1__",
      "dock-2": "__IMG:dock-2__",
      "dock-3": "__IMG:dock-3__",
      "dock-4": "__IMG:dock-4__",
      "dock-5": "__IMG:dock-5__"
    },
    "frames": [
      "__IMG:depot-cart__",
      "__IMG:depot-cart__"
    ],
    "backdrop": "__IMG:depots-background__"
  },
  "cues": [
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ]
};
K.game(K.gameTemplates.sortingDepot(config));
