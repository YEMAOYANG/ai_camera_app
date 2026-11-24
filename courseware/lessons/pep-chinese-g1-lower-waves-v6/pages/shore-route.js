K.ready({"title": "按故事顺序找浪花", "sub": "看画里的水和脚丫，按故事的先后找图。"});
const game = K.gameTemplates.bubbleMaze({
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
        "#SA..B.C#",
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
        "看看白泡沫碰没碰到脚丫。有箭头的话，再看它朝哪边。",
        "回想第一段。浪花轻轻来，碰了碰脚，接着退回海里。"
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
        "看看白泡沫碰没碰到脚丫。有箭头的话，再看它朝哪边。",
        "回想第一段。浪花轻轻来，碰了碰脚，接着退回海里。"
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
        "看看白泡沫碰没碰到脚丫。有箭头的话，再看它朝哪边。",
        "回想第一段。浪花轻轻来，碰了碰脚，接着退回海里。"
      ]
    }
  ],
  "title": "按故事顺序找浪花",
  "sub": "看画里的水和脚丫，按故事的先后找图。",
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
