K.ready({"title": "瞄准墙面图卡"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "targets": [
        {
          "value": "below",
          "x": 395
        },
        {
          "value": "above",
          "x": 640
        },
        {
          "value": "level",
          "x": 885
        }
      ],
      "queue": [
        "above",
        "below"
      ],
      "pairs": [
        [
          "above",
          "above"
        ],
        [
          "below",
          "below"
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
          "value": "below",
          "x": 395
        },
        {
          "value": "level",
          "x": 640
        },
        {
          "value": "above",
          "x": 885
        }
      ],
      "queue": [
        "below",
        "above"
      ],
      "pairs": [
        [
          "below",
          "below"
        ],
        [
          "above",
          "above"
        ]
      ],
      "speed": 498,
      "drift": 5,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    },
    {
      "targets": [
        {
          "value": "above",
          "x": 395
        },
        {
          "value": "level",
          "x": 640
        },
        {
          "value": "below",
          "x": 885
        }
      ],
      "queue": [
        "level",
        "above",
        "below"
      ],
      "pairs": [
        [
          "level",
          "level"
        ],
        [
          "above",
          "above"
        ],
        [
          "below",
          "below"
        ]
      ],
      "speed": 526,
      "drift": 10,
      "targetWidth": 196,
      "targetHeight": 128,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "above",
      "steps": [
        "above",
        "below"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "below",
      "steps": [
        "below",
        "above"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "level",
      "steps": [
        "level",
        "above",
        "below"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:neutral-game__",
    "sticker": "__IMG:result-star__",
    "icons": {
      "above": "__IMG:relation-above__",
      "below": "__IMG:relation-below__",
      "level": "__IMG:relation-level__"
    }
  }
};
K.game(K.gameTemplates.magnetMarbles(config));
