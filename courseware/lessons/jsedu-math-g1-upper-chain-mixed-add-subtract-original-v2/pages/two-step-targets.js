K.ready({"title": "想中间数，再找最后得数"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": 6,
          "x": 395
        },
        {
          "value": 5,
          "x": 640
        },
        {
          "value": 4,
          "x": 885
        }
      ],
      "queue": [
        "formula-0-0",
        "formula-0-1"
      ],
      "pairs": [
        [
          "formula-0-0",
          5
        ],
        [
          "formula-0-1",
          4
        ]
      ],
      "speed": 465,
      "drift": 0,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "targets": [
        {
          "value": 4,
          "x": 395
        },
        {
          "value": 5,
          "x": 640
        },
        {
          "value": 6,
          "x": 885
        }
      ],
      "queue": [
        "formula-1-0",
        "formula-1-1"
      ],
      "pairs": [
        [
          "formula-1-0",
          4
        ],
        [
          "formula-1-1",
          6
        ]
      ],
      "speed": 491,
      "drift": 4,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "targets": [
        {
          "value": 3,
          "x": 395
        },
        {
          "value": 7,
          "x": 640
        },
        {
          "value": 5,
          "x": 885
        }
      ],
      "queue": [
        "formula-2-0",
        "formula-2-1",
        "formula-2-2"
      ],
      "pairs": [
        [
          "formula-2-0",
          5
        ],
        [
          "formula-2-1",
          7
        ],
        [
          "formula-2-2",
          3
        ]
      ],
      "speed": 517,
      "drift": 9,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "formula-0-0",
      "steps": [
        "formula-0-0",
        "formula-0-1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "formula-1-0",
      "steps": [
        "formula-1-0",
        "formula-1-1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "formula-2-0",
      "steps": [
        "formula-2-0",
        "formula-2-1",
        "formula-2-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "3": "__IMG:game-number-3__",
      "4": "__IMG:game-number-4__",
      "5": "__IMG:game-number-5__",
      "6": "__IMG:game-number-6__",
      "7": "__IMG:game-number-7__"
    },
    "sticker": "__IMG:orchard-fruit__"
  }
};
const board = K.gameTemplates.magnetMarbles(config);

K.game(board);
