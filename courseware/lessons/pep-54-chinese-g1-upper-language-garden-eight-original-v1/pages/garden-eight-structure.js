const config = {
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
          "token": "word-yuan",
          "group": "stacked"
        },
        {
          "x": 3,
          "y": 3,
          "token": "word-leaf",
          "group": "side-by-side"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "word-flower",
          "group": "stacked"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "word-work",
          "group": "side-by-side"
        }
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
          "token": "word-niu",
          "group": "single"
        },
        {
          "x": 4,
          "y": 4,
          "token": "word-yin",
          "group": "stacked"
        },
        {
          "x": 3,
          "y": 3,
          "token": "word-pin",
          "group": "side-by-side"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "word-mouth",
          "group": "single"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "word-flower",
          "group": "stacked"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "word-work",
          "group": "side-by-side"
        }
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
          "token": "word-yang",
          "group": "single"
        },
        {
          "x": 7,
          "y": 4,
          "token": "word-yuan",
          "group": "stacked"
        },
        {
          "x": 4,
          "y": 2,
          "token": "word-pin",
          "group": "side-by-side"
        },
        {
          "x": 4,
          "y": 5,
          "token": "word-leaf",
          "group": "side-by-side"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "word-mouth",
          "group": "single"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "word-flower",
          "group": "stacked"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "word-work",
          "group": "side-by-side"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "word-work",
          "group": "side-by-side"
        }
      ]
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "sort-intro",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-mix",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-last",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    }
  ],
  "labels": {
    "word-yuan": "元",
    "word-flower": "花",
    "word-leaf": "叶",
    "word-work": "作",
    "word-niu": "牛",
    "word-mouth": "口",
    "word-yin": "音",
    "word-pin": "拼",
    "word-yang": "羊"
  },
  "art": {
    "frames": [
      "__IMG:word-cart__"
    ],
    "icons": {
      "word-yuan": "__IMG:word-yuan__",
      "word-flower": "__IMG:word-flower__",
      "word-leaf": "__IMG:word-leaf__",
      "word-work": "__IMG:word-work__",
      "word-niu": "__IMG:word-niu__",
      "word-mouth": "__IMG:word-mouth__",
      "word-yin": "__IMG:word-yin__",
      "word-pin": "__IMG:word-pin__",
      "word-yang": "__IMG:word-yang__"
    },
    "backdrop": "__IMG:garden-eight-structure-stage__",
    "sticker": "__IMG:reward-sticker__"
  }
};

K.ready({title: "字片送回结构篮", img: config.art.backdrop});
K.game(K.gameTemplates.sortingDepot(config));
