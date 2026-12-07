K.ready({title: "数卡顺序迷宫"});
const config = {
  title: "数卡顺序迷宫",
  sub: "开泡泡车按顺序收集数卡，最后到小旗旁。",
  doneText: "顺数和倒数路线都闯关成功了",
  voiceLead: true,
  levels: [
    {
      map: [
        "#########",
        "#S.A+..E#",
        "######.##",
        "#..D.C.B#",
        "#.......#",
        "#########"
      ],
      route: ["A", "B", "C", "D"],
      labels: {A: "11", B: "12", C: "13", D: "14"},
      step: 0.28,
      hints: [
        "看上面的数卡，按从小到大的顺序找下一个数。",
        "亮起来的那颗星就是下一站，打通橙色墙就能过去。"
      ]
    },
    {
      map: [
        "###########",
        "#S.A+..F.E#",
        "#.#.##..#.#",
        "#.B..C..D.#",
        "#.#.###.#.#",
        "#.........#",
        "###########"
      ],
      route: ["A", "B", "C", "D", "F"],
      labels: {A: "16", B: "17", C: "18", D: "19", F: "20"},
      patrols: [{y: 5, from: 2, to: 8, speed: 1.25}],
      step: 0.24,
      hints: [
        "从16接着往后数，每走一站都比前一个大1。",
        "亮起来的那颗星就是下一站。"
      ]
    },
    {
      map: [
        "###########",
        "#S.A+..F.E#",
        "#.#.##..#.#",
        "#.D..C..B.#",
        "#.#.###.#.#",
        "#.........#",
        "###########"
      ],
      route: ["A", "B", "C", "D", "F"],
      labels: {A: "20", B: "19", C: "18", D: "17", F: "16"},
      patrols: [{y: 5, from: 2, to: 8, speed: 1.55}],
      step: 0.20,
      hints: [
        "这一关从20倒着数，每走一站少1。",
        "亮起来的那颗星就是下一站，可以喷泡泡挡住巡游怪。"
      ]
    }
  ],
  cues: [
    {goal: "goal0", hint: "hint", hint2: "help", praise: "praise"},
    {goal: "goal1", hint: "hint", hint2: "help", praise: "praise"},
    {goal: "goal2", hint: "hint", hint2: "help", praise: "praise"}
  ],
  art: {
    backdrop: "__IMG:game-bg-forest__",
    sticker: "__IMG:sticker-star__"
  }
};

K.game(K.gameTemplates.bubbleMaze(config));
