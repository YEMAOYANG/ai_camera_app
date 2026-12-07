K.ready({"title": "到钟卡所在地收集记录", "img": "__IMG:route-start__"});
K.game(K.gameTemplates.bubbleMaze({
  "art": {
    "icons": {
      "A": "__IMG:early-seven__",
      "B": "__IMG:day-twelve__",
      "C": "__IMG:night-seven__",
      "D": "__IMG:early-eight__",
      "F": "__IMG:day-eleven__",
      "G": "__IMG:night-eight__",
      "H": "__IMG:early-six__",
      "I": "__IMG:day-four__",
      "J": "__IMG:night-nine__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#S.B...E#",
        "#.......#",
        "#.A...C.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.33,
      "listenOnly": true,
      "hints": [
        "留意图上是早晨、白天还是夜里。",
        "找到还没收的时段，再走进那格。"
      ]
    },
    {
      "map": [
        "#########",
        "#S.F...E#",
        "#.......#",
        "#.G...D.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "D",
        "F",
        "G"
      ],
      "step": 0.33,
      "listenOnly": true,
      "hints": [
        "留意图上是早晨、白天还是夜里。",
        "找到还没收的时段，再走进那格。"
      ]
    },
    {
      "map": [
        "#########",
        "#S.J...E#",
        "#.......#",
        "#.H...I.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "H",
        "I",
        "J"
      ],
      "step": 0.33,
      "listenOnly": true,
      "hints": [
        "留意图上是早晨、白天还是夜里。",
        "找到还没收的时段，再走进那格。"
      ]
    }
  ]
}));
