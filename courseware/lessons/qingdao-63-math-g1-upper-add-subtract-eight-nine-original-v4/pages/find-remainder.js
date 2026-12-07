K.ready({"title": "听减法，找剩下的数"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": 3,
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
        "rem-0",
        "rem-1"
      ],
      "pairs": [
        [
          "rem-0",
          5
        ],
        [
          "rem-1",
          3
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
          "value": 6,
          "x": 395
        },
        {
          "value": 4,
          "x": 640
        },
        {
          "value": 5,
          "x": 885
        }
      ],
      "queue": [
        "rem-2",
        "rem-3"
      ],
      "pairs": [
        [
          "rem-2",
          5
        ],
        [
          "rem-3",
          6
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
          "value": 2,
          "x": 640
        },
        {
          "value": 5,
          "x": 885
        }
      ],
      "queue": [
        "rem-4",
        "rem-5"
      ],
      "pairs": [
        [
          "rem-4",
          4
        ],
        [
          "rem-5",
          2
        ]
      ],
      "speed": 465,
      "drift": 0,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "rem-0",
      "steps": [
        "rem-0",
        "rem-1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "rem-2",
      "steps": [
        "rem-2",
        "rem-3"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "rem-4",
      "steps": [
        "rem-4",
        "rem-5"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "1": "__IMG:number-1__",
      "2": "__IMG:number-2__",
      "3": "__IMG:number-3__",
      "4": "__IMG:number-4__",
      "5": "__IMG:number-5__",
      "6": "__IMG:number-6__",
      "7": "__IMG:number-7__"
    },
    "sticker": "__IMG:orchard-fruit__"
  }
};
const board = K.gameTemplates.magnetMarbles(config);
K.game(board);
