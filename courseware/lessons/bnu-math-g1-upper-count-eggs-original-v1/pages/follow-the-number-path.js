K.ready({"title": "走数路，顺数再倒数", "sub": "听清顺数或倒数，按顺序开车接图卡。"});
K.game(K.gameTemplates.bubbleMaze({
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:egg-path-backdrop__",
    "sticker": "__IMG:egg-game-star__",
    "frames": [
        "__IMG:egg-path-car__",
        "__IMG:egg-path-car-flare__"
    ],
    "icons": {
      "A": "__IMG:digit-8__",
      "B": "__IMG:digit-9__",
      "C": "__IMG:digit-10__",
      "D": "__IMG:digit-7__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#SAB.C.E#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.34,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S.C...E#",
        "#...#...#",
        "#A....B.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "C",
        "B",
        "A"
      ],
      "step": 0.3,
      "listenOnly": true
    },
    {
      "map": [
        "###########",
        "#S.B...+.E#",
        "#.........#",
        "#.C....D..#",
        "#.....A...#",
        "###########"
      ],
      "route": [
        "C",
        "B",
        "A",
        "D"
      ],
      "step": 0.26,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "up8",
      "steps": [
        "up8",
        "up9",
        "up10",
        "go-exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "down10",
      "steps": [
        "down10",
        "down9",
        "down8",
        "go-exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "down10",
      "steps": [
        "down10",
        "down9",
        "down8",
        "down7",
        "go-exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "doneText": "数字路线接好了。"
}));
