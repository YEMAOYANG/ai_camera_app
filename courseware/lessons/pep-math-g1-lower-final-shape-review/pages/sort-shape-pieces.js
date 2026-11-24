K.ready({"title": "按边的特点送图块", "sub": "站到图块背后，推向同类托盘。"});
K.game(K.gameTemplates.sortingDepot({
  "art": {
    "backdrop": "__IMG:workshop-backdrop__",
    "sticker": "__IMG:workshop-sticker__",
    "frames": [
      "__IMG:workshop-cart__",
      "__IMG:workshop-cart-move__"
    ],
    "icons": {
      "rectangle": "__IMG:token-rectangle__",
      "square": "__IMG:token-square__",
      "triangle": "__IMG:token-triangle__",
      "circle": "__IMG:token-circle__",
      "para": "__IMG:token-parallelogram__",
      "rectangle-turned": "__IMG:token-rectangle-turned__",
      "square-turned": "__IMG:token-square-turned__",
      "triangle-turned": "__IMG:token-triangle-turned__",
      "para-turned": "__IMG:token-parallelogram-turned__"
    }
  },
  "voiceLead": true,
  "doneText": "同类图形都送到了。",
  "cues": [
    {
      "goal": "depot-1",
      "hint": "depot-hint",
      "hint2": "depot-help",
      "praise": "depot-good"
    },
    {
      "goal": "depot-2",
      "hint": "depot-hint",
      "hint2": "depot-help",
      "praise": "depot-good"
    },
    {
      "goal": "depot-3",
      "hint": "depot-hint",
      "hint2": "depot-help",
      "praise": "depot-good"
    }
  ],
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "triangle",
          "group": "straight"
        },
        {
          "x": 3,
          "y": 3,
          "token": "circle",
          "group": "curved"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "triangle",
          "group": "straight"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "circle",
          "group": "curved"
        }
      ],
      "hints": [
        "先沿外边走一圈，再看托盘样图。",
        "从纸片背后推。走不通时，按回转键撤一步。"
      ]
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
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "triangle-turned",
          "group": "three"
        },
        {
          "x": 4,
          "y": 4,
          "token": "para-turned",
          "group": "four"
        },
        {
          "x": 3,
          "y": 3,
          "token": "circle",
          "group": "curved"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "triangle",
          "group": "three"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "square",
          "group": "four"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "circle",
          "group": "curved"
        }
      ],
      "hints": [
        "先沿外边走一圈，再看托盘样图。",
        "从纸片背后推。走不通时，按回转键撤一步。"
      ]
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
      "step": 0.19,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "rectangle",
          "group": "four"
        },
        {
          "x": 7,
          "y": 4,
          "token": "square-turned",
          "group": "four"
        },
        {
          "x": 4,
          "y": 2,
          "token": "triangle-turned",
          "group": "three"
        },
        {
          "x": 4,
          "y": 5,
          "token": "circle",
          "group": "curved"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "para",
          "group": "four"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "square",
          "group": "four"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "triangle",
          "group": "three"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "circle",
          "group": "curved"
        }
      ],
      "hints": [
        "先沿外边走一圈，再看托盘样图。",
        "从纸片背后推。走不通时，按回转键撤一步。"
      ]
    }
  ]
}));
