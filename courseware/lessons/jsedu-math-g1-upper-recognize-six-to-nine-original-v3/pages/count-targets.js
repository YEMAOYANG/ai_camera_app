K.ready({"title": "听数量，找对圆点组"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": 7,
          "x": 395
        },
        {
          "value": 6,
          "x": 640
        },
        {
          "value": 8,
          "x": 885
        }
      ],
      "queue": [
        6,
        7
      ],
      "pairs": [
        [
          6,
          6
        ],
        [
          7,
          7
        ]
      ],
      "speed": 470,
      "drift": 0,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "targets": [
        {
          "value": 9,
          "x": 395
        },
        {
          "value": 8,
          "x": 640
        },
        {
          "value": 7,
          "x": 885
        }
      ],
      "queue": [
        9,
        8
      ],
      "pairs": [
        [
          9,
          9
        ],
        [
          8,
          8
        ]
      ],
      "speed": 494,
      "drift": 5,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "targets": [
        {
          "value": 6,
          "x": 395
        },
        {
          "value": 9,
          "x": 640
        },
        {
          "value": 7,
          "x": 885
        }
      ],
      "queue": [
        7,
        6,
        9
      ],
      "pairs": [
        [
          7,
          7
        ],
        [
          6,
          6
        ],
        [
          9,
          9
        ]
      ],
      "speed": 518,
      "drift": 10,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "number-6",
      "steps": [
        "number-6",
        "number-7"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "number-9",
      "steps": [
        "number-9",
        "number-8"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "number-7",
      "steps": [
        "number-7",
        "number-6",
        "number-9"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "6": "__IMG:target-6__",
      "7": "__IMG:target-7__",
      "8": "__IMG:target-8__",
      "9": "__IMG:target-9__"
    },
    "sticker": "__IMG:orchard-fruit__"
  }
};
const board = K.gameTemplates.magnetMarbles(config);

K.game(board);
