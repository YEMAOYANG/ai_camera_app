K.ready({"title": "把同得数的卡运回去", "sub": "听老师的口令，再用方向键移动。"});
const config = {
  "art": {
    "icons": {
      "eq-7-3": "__IMG:eq-7-3__",
      "eq-7-4": "__IMG:eq-7-4__",
      "eq-8-4": "__IMG:eq-8-4__",
      "eq-8-5": "__IMG:eq-8-5__",
      "eq-9-5": "__IMG:eq-9-5__",
      "eq-9-6": "__IMG:eq-9-6__"
    },
    "backdrop": "__IMG:depot-court__",
    "frames": [
      "__IMG:depot-cart__",
      "__IMG:depot-cart-active__"
    ],
    "sticker": "__IMG:recess-award__"
  },
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 3,
          "token": "eq-7-3",
          "group": "difference-4"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "eq-8-5",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "eq-8-4",
          "group": "difference-4"
        }
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.25,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 3,
          "token": "eq-8-4",
          "group": "difference-4"
        },
        {
          "x": 3,
          "y": 4,
          "token": "eq-9-6",
          "group": "difference-3"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "eq-8-5",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "eq-9-5",
          "group": "difference-4"
        },
        {
          "x": 5,
          "y": 4,
          "sample": "eq-7-4",
          "group": "difference-3"
        }
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "#......#",
        "#......#",
        "########"
      ],
      "step": 0.25,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "eq-8-5",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 3,
          "token": "eq-9-5",
          "group": "difference-4"
        },
        {
          "x": 3,
          "y": 4,
          "token": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 3,
          "y": 5,
          "token": "eq-8-4",
          "group": "difference-4"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "eq-9-6",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "eq-7-3",
          "group": "difference-4"
        },
        {
          "x": 5,
          "y": 4,
          "sample": "eq-7-4",
          "group": "difference-3"
        },
        {
          "x": 5,
          "y": 5,
          "sample": "eq-7-3",
          "group": "difference-4"
        }
      ]
    }
  ],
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
  ],
  "voiceLead": true
};
K.game(K.gameTemplates.sortingDepot(config));
