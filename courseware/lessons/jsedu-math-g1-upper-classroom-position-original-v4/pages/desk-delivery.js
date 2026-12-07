K.ready({"title": "帮座位送图卡"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "pickup": [
        [
          "boat",
          3
        ],
        [
          "tree",
          4
        ],
        [
          "moon",
          5
        ]
      ],
      "drop": [
        [
          "cup",
          3
        ],
        [
          "tree",
          4
        ],
        [
          "bag",
          5
        ]
      ],
      "orders": [
        [
          "boat",
          "cup"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.93,
          "spacing": 5.3999999999999995,
          "phase": 1.25
        }
      ],
      "step": 0.37
    },
    {
      "pickup": [
        [
          "boat",
          3
        ],
        [
          "tree",
          4
        ],
        [
          "moon",
          5
        ]
      ],
      "drop": [
        [
          "cup",
          3
        ],
        [
          "tree",
          4
        ],
        [
          "bag",
          5
        ]
      ],
      "orders": [
        [
          "moon",
          "bag"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 1.08,
          "spacing": 5.0,
          "phase": 1.25
        }
      ],
      "step": 0.32
    },
    {
      "pickup": [
        [
          "boat",
          3
        ],
        [
          "tree",
          4
        ],
        [
          "moon",
          5
        ]
      ],
      "drop": [
        [
          "cup",
          3
        ],
        [
          "tree",
          4
        ],
        [
          "bag",
          5
        ]
      ],
      "orders": [
        [
          "boat",
          "bag"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 1.23,
          "spacing": 4.6,
          "phase": 1.25
        }
      ],
      "step": 0.27
    }
  ],
  "cues": [
    {
      "goal": "pick-1",
      "steps": [
        "pick-1",
        "send-1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "pick-2",
      "steps": [
        "pick-2",
        "send-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "pick-3",
      "steps": [
        "pick-3",
        "send-3"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:corridor__",
    "icons": {
      "boat": "__IMG:icon-boat__",
      "tree": "__IMG:icon-tree__",
      "moon": "__IMG:icon-moon__",
      "bag": "__IMG:icon-bag__",
      "cup": "__IMG:icon-cup__"
    },
    "frames": [
      "__IMG:robot__",
      "__IMG:robot-action__"
    ]
  }
};
K.game(K.gameTemplates.listenDelivery(config));
