K.ready({"title": "看空位，把图分两类", "sub": "看格子还空不空，把同一类摆到一起。"});
const game = K.gameTemplates.sortingDepot({
  "art": {
    "backdrop": "__IMG:shore-game-backdrop__",
    "sticker": "__IMG:shore-sticker__",
    "frames": [
      "__IMG:shore-rover__",
      "__IMG:shore-rover-pop__"
    ],
    "icons": {
      "basket-room": "__IMG:basket-room-v5__",
      "basket-full": "__IMG:basket-full-v5__",
      "box-room": "__IMG:box-room-v5__",
      "box-full": "__IMG:box-full-v5__"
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
        "先停一停。看篮子里还留着空位置吗？",
        "篮和箱都空一格的放一起。两个位置都占了的，也放一起。"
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
        "先停一停。看篮子里还留着空位置吗？",
        "篮和箱都空一格的放一起。两个位置都占了的，也放一起。"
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
        "先停一停。看篮子里还留着空位置吗？",
        "篮和箱都空一格的放一起。两个位置都占了的，也放一起。"
      ]
    }
  ],
  "title": "看空位，把图分两类",
  "sub": "看格子还空不空，把同一类摆到一起。",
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
});
game.onState = (_game, state) => {
  if (state.pause === false) {
    for (const target of K.$$('.teach-hl', K.stage())) target.classList.remove('teach-hl');
  }
};
K.game(game);
