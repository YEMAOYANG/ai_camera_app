K.ready({title:"把物体送回图形家"});
const config = {
  "title": "把物体送回图形家",
  "sub": "从物品背后推，把同形状的物品送进对应图形托盘。",
  "doneText": "四类立体图形物品都送回家啦",
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:game-depot-bg__",
    "sticker": "__IMG:game-sticker__",
    "frames": [
      "__IMG:rover-idle__",
      "__IMG:rover-push__"
    ],
    "icons": {
      "shape-cuboid": "__IMG:shape-cuboid__",
      "shape-cube": "__IMG:shape-cube__",
      "shape-cylinder": "__IMG:shape-cylinder__",
      "shape-sphere": "__IMG:shape-sphere__",
      "obj-pencil-box": "__IMG:obj-pencil-box__",
      "obj-gift-box": "__IMG:obj-gift-box__",
      "obj-rubik": "__IMG:obj-rubik__",
      "obj-dice": "__IMG:obj-dice__",
      "obj-battery": "__IMG:obj-battery__",
      "obj-drum": "__IMG:obj-drum__",
      "obj-volleyball": "__IMG:obj-volleyball__",
      "obj-marble": "__IMG:obj-marble__"
    }
  },
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.30,
      "items": [
        {"x": 3, "y": 2, "token": "obj-pencil-box", "group": "cuboid"},
        {"x": 3, "y": 3, "token": "obj-volleyball", "group": "sphere"}
      ],
      "docks": [
        {"x": 5, "y": 2, "sample": "shape-cuboid", "group": "cuboid"},
        {"x": 5, "y": 3, "sample": "shape-sphere", "group": "sphere"}
      ],
      "hints": [
        "先看物品是长长方方还是圆圆鼓鼓的。",
        "铅笔盒送进长方体托盘，排球送进球的托盘。"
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
      "step": 0.24,
      "items": [
        {"x": 4, "y": 2, "token": "obj-rubik", "group": "cube"},
        {"x": 3, "y": 3, "token": "obj-battery", "group": "cylinder"},
        {"x": 4, "y": 4, "token": "obj-gift-box", "group": "cuboid"}
      ],
      "docks": [
        {"x": 6, "y": 2, "sample": "shape-cube", "group": "cube"},
        {"x": 6, "y": 3, "sample": "shape-cylinder", "group": "cylinder"},
        {"x": 7, "y": 4, "sample": "shape-cuboid", "group": "cuboid"}
      ],
      "hints": [
        "分清方方正正的正方体和长长方方的长方体。",
        "绕过挡板从背后推，推错了可以点回转撤回一步。"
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
      "step": 0.20,
      "items": [
        {"x": 4, "y": 2, "token": "obj-dice", "group": "cube"},
        {"x": 4, "y": 3, "token": "obj-drum", "group": "cylinder"},
        {"x": 7, "y": 4, "token": "obj-gift-box", "group": "cuboid"},
        {"x": 4, "y": 5, "token": "obj-marble", "group": "sphere"}
      ],
      "docks": [
        {"x": 8, "y": 2, "sample": "shape-cube", "group": "cube"},
        {"x": 7, "y": 3, "sample": "shape-cylinder", "group": "cylinder"},
        {"x": 8, "y": 4, "sample": "shape-cuboid", "group": "cuboid"},
        {"x": 7, "y": 5, "sample": "shape-sphere", "group": "sphere"}
      ],
      "hints": [
        "先看清四个图形托盘，再决定先推哪一件。",
        "给别的物品留出路，把每件物品推到相同形状的托盘里。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "goal0",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal2",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ]
};
K.game(K.gameTemplates.sortingDepot(config));
