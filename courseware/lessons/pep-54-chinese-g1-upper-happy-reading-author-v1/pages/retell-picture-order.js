K.ready({"title": "把三张故事图送回顺序", "sub": "按箭头开车，照故事先后找图。矮挡板可以吹泡泡打开。"});

const activity = K.gameTemplates.bubbleMaze({
  "levels": [
    {
      "map": [
        "#########",
        "#SA....E#",
        "#..#.#..#",
        "#..B....#",
        "#########"
      ],
      "route": [
        "A",
        "B"
      ],
      "step": 0.34,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S.C...E#",
        "#...#+..#",
        "#B....A.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.29,
      "listenOnly": true,
      "patrols": [
        {
          "y": 4,
          "from": 2,
          "to": 6,
          "speed": 1
        }
      ]
    },
    {
      "map": [
        "###########",
        "#S.B..+..E#",
        "#.#.###.#.#",
        "#.C.......#",
        "#...A.....#",
        "###########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.25,
      "listenOnly": true,
      "patrols": [
        {
          "y": 3,
          "from": 3,
          "to": 7,
          "speed": 1.25
        }
      ]
    }
  ],
  "art": {
    "backdrop": "__IMG:reading-desk__",
    "frames": [
      "__IMG:book-rover__",
      "__IMG:book-rover-active__"
    ],
    "icons": {
      "A": "__IMG:paper-before__",
      "B": "__IMG:paper-fold__",
      "C": "__IMG:paper-cross__"
    }
  },
  "cues": [
    {
      "goal": "first-event",
      "steps": [
        "first-event",
        "next-event",
        "drive-exit"
      ],
      "hint": "order-hint",
      "hint2": "order-hint-more",
      "praise": "order-done"
    },
    {
      "goal": "first-event",
      "steps": [
        "first-event",
        "next-event",
        "last-event",
        "drive-exit"
      ],
      "hint": "order-hint",
      "hint2": "order-hint-more",
      "praise": "order-done"
    },
    {
      "goal": "first-event",
      "steps": [
        "first-event",
        "next-event",
        "last-event",
        "drive-exit"
      ],
      "hint": "order-hint",
      "hint2": "order-hint-more",
      "praise": "order-done"
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "故事图已经按先后接好。"
});

K.game(activity);
