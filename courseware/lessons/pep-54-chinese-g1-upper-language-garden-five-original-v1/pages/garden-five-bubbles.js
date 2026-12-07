const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "cues": [
    {
      "steps": [
        "door-shut",
        "door-open"
      ],
      "goal": "door-shut",
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-win"
    },
    {
      "steps": [
        "boat-after",
        "boat-before"
      ],
      "goal": "boat-after",
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-win"
    },
    {
      "steps": [
        "bird-out",
        "bird-in"
      ],
      "goal": "bird-out",
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-win"
    }
  ],
  "levels": [
    {
      "rounds": [
        {
          "target": "door-shut",
          "cards": [
            "door-open",
            "door-shut"
          ]
        },
        {
          "target": "door-open",
          "cards": [
            "door-shut",
            "door-open"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.75,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "target": "boat-after",
          "cards": [
            "boat-before",
            "boat-after"
          ]
        },
        {
          "target": "boat-before",
          "cards": [
            "boat-after",
            "boat-before"
          ]
        }
      ],
      "drift": 32,
      "pace": 1.02,
      "tolerance": 54
    },
    {
      "rounds": [
        {
          "target": "bird-out",
          "cards": [
            "bird-in",
            "bird-out"
          ]
        },
        {
          "target": "bird-in",
          "cards": [
            "bird-out",
            "bird-in"
          ]
        }
      ],
      "drift": 45,
      "pace": 1.25,
      "tolerance": 49
    }
  ],
  "art": {
    "frames": [
      "__IMG:bubble-boat__"
    ],
    "icons": {
      "door-open": "__IMG:door-open__",
      "door-shut": "__IMG:door-shut__",
      "boat-before": "__IMG:boat-before__",
      "boat-after": "__IMG:boat-after__",
      "bird-in": "__IMG:bird-in__",
      "bird-out": "__IMG:bird-out__"
    },
    "backdrop": "__IMG:garden-five-bubbles-background__",
    "sticker": "__IMG:reward-blossom__"
  }
};

K.ready({title: "给相反的图送泡泡", img: config.art.backdrop});
K.game(K.gameTemplates.wordBubbles(config));
