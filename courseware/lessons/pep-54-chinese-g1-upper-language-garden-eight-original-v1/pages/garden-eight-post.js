const config = {
  "levels": [
    {
      "pickup": [
        [
          "wish-walk",
          3
        ],
        [
          "wish-reading",
          6
        ]
      ],
      "drop": [
        [
          "grandpa",
          3
        ],
        [
          "friend",
          6
        ]
      ],
      "orders": [
        [
          "wish-walk",
          "grandpa"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.9,
          "spacing": 5.7,
          "phase": 0
        }
      ],
      "step": 0.33
    },
    {
      "pickup": [
        [
          "wish-walk",
          2
        ],
        [
          "wish-reading",
          6
        ],
        [
          "wish-drawing",
          8
        ]
      ],
      "drop": [
        [
          "grandpa",
          1
        ],
        [
          "friend",
          5
        ],
        [
          "sister",
          7
        ]
      ],
      "orders": [
        [
          "wish-reading",
          "friend"
        ],
        [
          "wish-walk",
          "grandpa"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.25,
          "spacing": 4.6,
          "phase": 2
        },
        {
          "row": 3,
          "speed": 1.36,
          "spacing": 4.6,
          "phase": 1
        }
      ],
      "step": 0.26
    },
    {
      "pickup": [
        [
          "wish-walk",
          1
        ],
        [
          "wish-reading",
          4
        ],
        [
          "wish-drawing",
          7
        ]
      ],
      "drop": [
        [
          "grandpa",
          6
        ],
        [
          "friend",
          2
        ],
        [
          "sister",
          4
        ]
      ],
      "orders": [
        [
          "wish-drawing",
          "sister"
        ],
        [
          "wish-reading",
          "friend"
        ],
        [
          "wish-walk",
          "grandpa"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.8,
          "spacing": 3.9,
          "phase": 0.7
        },
        {
          "row": 2,
          "speed": 1.65,
          "spacing": 4,
          "phase": 2.2
        },
        {
          "row": 3,
          "speed": -1.6,
          "spacing": 3.9,
          "phase": 1.4
        }
      ],
      "step": 0.2
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "cues": [
    {
      "goal": "wish-walk",
      "steps": [
        "wish-walk",
        "grandpa"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-win"
    },
    {
      "goal": "wish-reading",
      "steps": [
        "wish-reading",
        "friend",
        "wish-walk",
        "grandpa"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-win"
    },
    {
      "goal": "wish-drawing",
      "steps": [
        "wish-drawing",
        "sister",
        "wish-reading",
        "friend",
        "wish-walk",
        "grandpa"
      ],
      "hint": "post-hint",
      "hint2": "post-help",
      "praise": "post-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:post-car__",
      "__IMG:post-car-loaded__",
      "__IMG:road-car__"
    ],
    "icons": {
      "wish-walk": "__IMG:wish-walk__",
      "wish-reading": "__IMG:wish-reading__",
      "wish-drawing": "__IMG:wish-drawing__",
      "grandpa": "__IMG:grandpa__",
      "friend": "__IMG:friend__",
      "sister": "__IMG:sister__"
    },
    "backdrop": "__IMG:garden-eight-post-stage__",
    "sticker": "__IMG:reward-sticker__"
  }
};

K.ready({title: "把合适的祝福送到", img: config.art.backdrop});
K.game(K.gameTemplates.listenDelivery(config));
