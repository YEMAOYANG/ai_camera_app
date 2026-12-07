K.ready({"title": "ten-minus-marbles"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": 5,
          "x": 395
        },
        {
          "value": 4,
          "x": 640
        },
        {
          "value": 8,
          "x": 885
        }
      ],
      "queue": [
        "take-six",
        "take-two"
      ],
      "pairs": [
        [
          "take-six",
          4
        ],
        [
          "take-two",
          8
        ]
      ],
      "speed": 450,
      "drift": 0,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "targets": [
        {
          "value": 7,
          "x": 395
        },
        {
          "value": 8,
          "x": 640
        },
        {
          "value": 5,
          "x": 885
        }
      ],
      "queue": [
        "take-three",
        "take-five"
      ],
      "pairs": [
        [
          "take-three",
          7
        ],
        [
          "take-five",
          5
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
          "value": 10,
          "x": 395
        },
        {
          "value": 2,
          "x": 640
        },
        {
          "value": 6,
          "x": 885
        }
      ],
      "queue": [
        "take-four",
        "take-eight",
        "take-zero"
      ],
      "pairs": [
        [
          "take-four",
          6
        ],
        [
          "take-eight",
          2
        ],
        [
          "take-zero",
          10
        ]
      ],
      "speed": 480,
      "drift": 0,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "take-six",
      "steps": [
        "take-six",
        "take-two"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take-three",
      "steps": [
        "take-three",
        "take-five"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take-four",
      "steps": [
        "take-four",
        "take-eight",
        "take-zero"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "2": "__IMG:num-2__",
      "4": "__IMG:num-4__",
      "5": "__IMG:num-5__",
      "6": "__IMG:num-6__",
      "7": "__IMG:num-7__",
      "8": "__IMG:num-8__",
      "10": "__IMG:num-10__"
    },
    "sticker": "__IMG:orchard-fruit__"
  }
};
const board=K.gameTemplates.magnetMarbles(config);

K.game(board);
