K.ready({"title": "沿路读出减法卡", "sub": "听老师的口令，再用方向键移动。"});
const config = {
  "art": {
    "icons": {
      "A": "__IMG:eq-8-8__",
      "B": "__IMG:eq-8-7__",
      "C": "__IMG:eq-8-6__",
      "D": "__IMG:eq-7-7__",
      "F": "__IMG:eq-7-6__",
      "G": "__IMG:eq-7-5__",
      "H": "__IMG:eq-9-9__",
      "I": "__IMG:eq-9-8__",
      "J": "__IMG:eq-9-7__"
    },
    "backdrop": "__IMG:maze-yard__",
    "frames": [
      "__IMG:maze-satchel__"
    ],
    "sticker": "__IMG:recess-award__"
  },
  "levels": [
    {
      "map": [
        "#########",
        "#..B....#",
        "#.S..A.E#",
        "#...C...#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.31,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#..F....#",
        "#.S..D.E#",
        "#...G...#",
        "#########"
      ],
      "route": [
        "D",
        "F",
        "G"
      ],
      "step": 0.25,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#..I....#",
        "#.S..H.E#",
        "#...J...#",
        "#########"
      ],
      "route": [
        "H",
        "I",
        "J"
      ],
      "step": 0.21,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "voiceLead": true
};
K.game(K.gameTemplates.bubbleMaze(config));
