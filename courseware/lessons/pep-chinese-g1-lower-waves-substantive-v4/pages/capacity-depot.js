K.ready({"title": "看空位，把图分两类", "sub": "还能放东西的篮子，送到还有空位的箱子图旁。"});
K.game(K.gameTemplates.sortingDepot({
  "art": {
    "backdrop": "__IMG:shore-game-backdrop__",
    "sticker": "__IMG:shore-sticker__",
    "frames": [
      "__IMG:shore-rover__",
      "__IMG:shore-rover-pop__"
    ],
    "icons": {
      "basket-room": "__IMG:basket-room__",
      "basket-full": "__IMG:basket-full__",
      "box-room": "__IMG:box-room__",
      "box-full": "__IMG:box-full__"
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
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "basket-room",
          "group": "room"
        },
        {
          "x": 3,
          "y": 3,
          "token": "basket-full",
          "group": "full"
        }
      ],
      "docks": [
        {
          "x": 4,
          "y": 2,
          "sample": "box-room",
          "group": "room"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "box-full",
          "group": "full"
        }
      ],
      "hints": [
        "先看篮里还有没有空位。",
        "有空位的放一类，塞满装不下的放另一类。"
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
          "token": "basket-room",
          "group": "room"
        },
        {
          "x": 4,
          "y": 4,
          "token": "basket-full",
          "group": "full"
        },
        {
          "x": 3,
          "y": 3,
          "token": "basket-room",
          "group": "room"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "box-room",
          "group": "room"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "box-full",
          "group": "full"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "box-room",
          "group": "room"
        }
      ],
      "hints": [
        "先看篮里还有没有空位。",
        "有空位的放一类，塞满装不下的放另一类。"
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
          "token": "basket-room",
          "group": "room"
        },
        {
          "x": 7,
          "y": 4,
          "token": "basket-full",
          "group": "full"
        },
        {
          "x": 4,
          "y": 2,
          "token": "basket-room",
          "group": "room"
        },
        {
          "x": 4,
          "y": 5,
          "token": "basket-full",
          "group": "full"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "box-room",
          "group": "room"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "box-full",
          "group": "full"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "box-room",
          "group": "room"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "box-full",
          "group": "full"
        }
      ],
      "hints": [
        "先看篮里还有没有空位。",
        "有空位的放一类，塞满装不下的放另一类。"
      ]
    }
  ],
  "title": "看空位，把图分两类",
  "sub": "还能放东西的篮子，送到还有空位的箱子图旁。",
  "voiceLead": true,
  "doneText": "你按图完成了任务。",
  "cues": [
    {
      "goal": "first",
      "hint": "hint",
      "hint2": "help",
      "praise": "good"
    },
    {
      "goal": "next",
      "hint": "hint",
      "hint2": "help",
      "praise": "good"
    },
    {
      "goal": "last",
      "hint": "hint",
      "hint2": "help",
      "praise": "good"
    }
  ]
}));
