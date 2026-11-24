K.ready({"title": "按故事顺序找浪花", "sub": "先找浪花靠近，再找轻碰脚丫，最后找退回海里。"});
K.game(K.gameTemplates.bubbleMaze({
  "art": {
    "backdrop": "__IMG:shore-game-backdrop__",
    "sticker": "__IMG:shore-sticker__",
    "frames": [
      "__IMG:shore-rover__",
      "__IMG:shore-rover-pop__"
    ],
    "icons": {
      "A": "__IMG:wave-coming__",
      "B": "__IMG:wave-touching__",
      "C": "__IMG:wave-returning__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#S.A.B.C#",
        "#.......#",
        "#..E....#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.32,
      "hints": [
        "先看白泡沫与脚的位置。",
        "按靠近、轻碰、退回的顺序。"
      ]
    },
    {
      "map": [
        "###########",
        "#S.A..B..C#",
        "#..#.#....#",
        "#....E....#",
        "###########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.27,
      "hints": [
        "先看白泡沫与脚的位置。",
        "按靠近、轻碰、退回的顺序。"
      ]
    },
    {
      "map": [
        "#############",
        "#S..A..B...C#",
        "#.#..#..#...#",
        "#....E......#",
        "#############"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.23,
      "hints": [
        "先看白泡沫与脚的位置。",
        "按靠近、轻碰、退回的顺序。"
      ]
    }
  ],
  "title": "按故事顺序找浪花",
  "sub": "先找浪花靠近，再找轻碰脚丫，最后找退回海里。",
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
