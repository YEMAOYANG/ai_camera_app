K.ready({"title": "运送搭门用的积木"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "pickup": [
        [
          "cylinder",
          3
        ],
        [
          "cube",
          4
        ],
        [
          "sphere",
          7
        ]
      ],
      "drop": [
        [
          "column-bench",
          1
        ],
        [
          "roof-bench",
          4
        ],
        [
          "ball-bench",
          7
        ]
      ],
      "orders": [
        [
          "cylinder",
          "column-bench"
        ]
      ],
      "step": 0.34,
      "lanes": [
        {
          "row": 2,
          "speed": 0.85,
          "spacing": 5.4,
          "phase": 1.2
        }
      ]
    },
    {
      "pickup": [
        [
          "cylinder",
          1
        ],
        [
          "cube",
          4
        ],
        [
          "sphere",
          7
        ]
      ],
      "drop": [
        [
          "column-bench",
          1
        ],
        [
          "roof-bench",
          4
        ],
        [
          "ball-bench",
          7
        ]
      ],
      "orders": [
        [
          "cube",
          "roof-bench"
        ],
        [
          "sphere",
          "ball-bench"
        ]
      ],
      "step": 0.29,
      "lanes": [
        {
          "row": 2,
          "speed": 1.1,
          "spacing": 5.0,
          "phase": 1.2
        },
        {
          "row": 3,
          "speed": -1.2,
          "spacing": 5,
          "phase": 0.3
        }
      ]
    },
    {
      "pickup": [
        [
          "cylinder",
          6
        ],
        [
          "cube",
          2
        ],
        [
          "sphere",
          4
        ]
      ],
      "drop": [
        [
          "column-bench",
          1
        ],
        [
          "roof-bench",
          4
        ],
        [
          "ball-bench",
          7
        ]
      ],
      "orders": [
        [
          "sphere",
          "ball-bench"
        ],
        [
          "cylinder",
          "column-bench"
        ]
      ],
      "step": 0.25,
      "lanes": [
        {
          "row": 2,
          "speed": 1.35,
          "spacing": 4.6000000000000005,
          "phase": 1.2
        },
        {
          "row": 3,
          "speed": -1.2,
          "spacing": 5,
          "phase": 0.3
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "take-1-1",
      "steps": [
        "take-1-1",
        "place-1-1"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take-2-1",
      "steps": [
        "take-2-1",
        "place-2-1",
        "take-2-2",
        "place-2-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "take-3-1",
      "steps": [
        "take-3-1",
        "place-3-1",
        "take-3-2",
        "place-3-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:workshop__",
    "sticker": "__IMG:badge__",
    "frames": [
      "__IMG:robot__",
      "__IMG:robot-roll__"
    ],
    "icons": {
      "cube": "__IMG:goods-cube__",
      "cylinder": "__IMG:goods-cylinder__",
      "sphere": "__IMG:goods-sphere__",
      "column-bench": "__IMG:goods-cylinder__",
      "roof-bench": "__IMG:goods-cuboid__",
      "ball-bench": "__IMG:goods-sphere__"
    }
  }
};
K.game(K.gameTemplates.listenDelivery(config));
