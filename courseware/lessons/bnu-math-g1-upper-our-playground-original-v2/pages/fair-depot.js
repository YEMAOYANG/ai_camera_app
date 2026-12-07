const config = {
  "voiceLead": true,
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
          "token": "feet-aligned",
          "group": "ready"
        },
        {
          "x": 3,
          "y": 3,
          "token": "feet-shifted",
          "group": "fix"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "feet-aligned",
          "group": "ready"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "feet-shifted",
          "group": "fix"
        }
      ],
      "hints": [
        "两把勺的形状像，做它们的材料一样吗？",
        "看看勺面是木纹还是银亮的，再推到发亮的同类托盘。"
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
          "token": "ropes-aligned",
          "group": "ready"
        },
        {
          "x": 4,
          "y": 4,
          "token": "ropes-shifted",
          "group": "fix"
        },
        {
          "x": 3,
          "y": 3,
          "token": "jump-shifted",
          "group": "fix"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "ropes-aligned",
          "group": "ready"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "jump-shifted",
          "group": "fix"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "ropes-shifted",
          "group": "fix"
        }
      ],
      "hints": [
        "遇到墙，绕到物件的另一边再推。",
        "车能推不能拉。按回转按钮可以撤回一步。"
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
          "token": "feet-aligned",
          "group": "ready"
        },
        {
          "x": 7,
          "y": 4,
          "token": "trail-good",
          "group": "ready"
        },
        {
          "x": 4,
          "y": 2,
          "token": "trail-gap",
          "group": "fix"
        },
        {
          "x": 4,
          "y": 5,
          "token": "dots-shifted",
          "group": "fix"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "jump-aligned",
          "group": "ready"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "trail-good",
          "group": "ready"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "trail-gap",
          "group": "fix"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "dots-shifted",
          "group": "fix"
        }
      ],
      "hints": [
        "先给别的物件留出路，再决定推哪一件。",
        "从不同方向看看还能不能推。没有可撤回的步骤时，按回转按钮重来。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-first",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-second",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    },
    {
      "goal": "sort-third",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-praise"
    }
  ],
  "art": {
    "frames": [
      "__IMG:sort-cart__"
    ],
    "sticker": "__IMG:play-sticker__",
    "backdrop": "__IMG:depot-background__",
    "icons": {
      "dots-shifted": "__IMG:dots-shifted__",
      "feet-aligned": "__IMG:feet-aligned__",
      "feet-shifted": "__IMG:feet-shifted__",
      "jump-aligned": "__IMG:jump-aligned__",
      "jump-shifted": "__IMG:jump-shifted__",
      "ropes-aligned": "__IMG:ropes-aligned__",
      "ropes-shifted": "__IMG:ropes-shifted__",
      "trail-gap": "__IMG:trail-gap__",
      "trail-good": "__IMG:trail-good__"
    }
  }
};
K.ready({title: "推车整理比较卡"});
K.game(K.gameTemplates.sortingDepot(config));
