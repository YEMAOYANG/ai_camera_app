K.ready({"title": "退几格，再瞄准"});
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
        "remainder-0",
        "remainder-1"
      ],
      "pairs": [
        [
          "remainder-0",
          5
        ],
        [
          "remainder-1",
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
        "remainder-2",
        "remainder-3"
      ],
      "pairs": [
        [
          "remainder-2",
          4
        ],
        [
          "remainder-3",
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
        "remainder-4",
        "remainder-5",
        "remainder-6"
      ],
      "pairs": [
        [
          "remainder-4",
          5
        ],
        [
          "remainder-5",
          7
        ],
        [
          "remainder-6",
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
      "goal": "remainder-0",
      "steps": [
        "remainder-0",
        "remainder-1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "remainder-2",
      "steps": [
        "remainder-2",
        "remainder-3"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "remainder-4",
      "steps": [
        "remainder-4",
        "remainder-5",
        "remainder-6"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "3": "__IMG:target-3__",
      "4": "__IMG:target-4__",
      "5": "__IMG:target-5__",
      "6": "__IMG:target-6__",
      "7": "__IMG:target-7__"
    },
    "sticker": "__IMG:orchard-fruit__"
  }
};
const board = K.gameTemplates.magnetMarbles(config);

K.game(board);
