K.ready({"title": "听口令，找对应的十格板"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": 9,
          "x": 395
        },
        {
          "value": 10,
          "x": 640
        },
        {
          "value": 8,
          "x": 885
        }
      ],
      "queue": [
        "full",
        "two-space"
      ],
      "pairs": [
        [
          "full",
          10
        ],
        [
          "two-space",
          8
        ]
      ],
      "speed": 463,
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
          "value": 10,
          "x": 885
        }
      ],
      "queue": [
        "one-space",
        "full"
      ],
      "pairs": [
        [
          "one-space",
          9
        ],
        [
          "full",
          10
        ]
      ],
      "speed": 488,
      "drift": 4,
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
          "value": 10,
          "x": 640
        },
        {
          "value": 9,
          "x": 885
        }
      ],
      "queue": [
        "one-space",
        "three-space",
        "full"
      ],
      "pairs": [
        [
          "one-space",
          9
        ],
        [
          "three-space",
          7
        ],
        [
          "full",
          10
        ]
      ],
      "speed": 513,
      "drift": 9,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "full",
      "steps": [
        "full",
        "two-space"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "one-space",
      "steps": [
        "one-space",
        "full"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "one-space",
      "steps": [
        "one-space",
        "three-space",
        "full"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:game-background__",
    "icons": {
      "7": "__IMG:ten-grid-7__",
      "8": "__IMG:ten-grid-8__",
      "9": "__IMG:ten-grid-9__",
      "10": "__IMG:ten-grid-10__"
    },
    "sticker": "__IMG:orchard-fruit__"
  }
};
const board=K.gameTemplates.magnetMarbles(config);

K.game(board);
