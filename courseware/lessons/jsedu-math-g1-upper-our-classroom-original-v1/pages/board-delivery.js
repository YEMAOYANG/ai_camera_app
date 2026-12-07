K.ready({"title": "从参照桌取卡送卡"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "pickup": [
        [
          "card",
          3
        ],
        [
          "clock",
          4
        ],
        [
          "lamp",
          5
        ]
      ],
      "drop": [
        [
          "plant",
          3
        ],
        [
          "clock",
          4
        ],
        [
          "frame",
          5
        ]
      ],
      "orders": [
        [
          "card",
          "plant"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.93,
          "spacing": 5.4,
          "phase": 1.25
        }
      ],
      "step": 0.37
    },
    {
      "pickup": [
        [
          "card",
          3
        ],
        [
          "clock",
          4
        ],
        [
          "lamp",
          5
        ]
      ],
      "drop": [
        [
          "plant",
          3
        ],
        [
          "clock",
          4
        ],
        [
          "frame",
          5
        ]
      ],
      "orders": [
        [
          "lamp",
          "frame"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 1.07,
          "spacing": 5.1000000000000005,
          "phase": 1.25
        }
      ],
      "step": 0.33
    },
    {
      "pickup": [
        [
          "card",
          3
        ],
        [
          "clock",
          4
        ],
        [
          "lamp",
          5
        ]
      ],
      "drop": [
        [
          "plant",
          3
        ],
        [
          "clock",
          4
        ],
        [
          "frame",
          5
        ]
      ],
      "orders": [
        [
          "card",
          "frame"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 1.21,
          "spacing": 4.800000000000001,
          "phase": 1.25
        }
      ],
      "step": 0.29
    }
  ],
  "cues": [
    {
      "goal": "take-left",
      "steps": [
        "take-left",
        "send-left"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take-right",
      "steps": [
        "take-right",
        "send-right"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take-left",
      "steps": [
        "take-left",
        "send-right"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:neutral-game__",
    "icons": {
      "card": "__IMG:delivery-card__",
      "clock": "__IMG:delivery-clock__",
      "lamp": "__IMG:delivery-lamp__",
      "plant": "__IMG:delivery-plant__",
      "frame": "__IMG:delivery-frame__"
    }
  }
};
K.game(K.gameTemplates.listenDelivery(config));
