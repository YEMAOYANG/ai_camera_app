const config = {
  "art": {
    "backdrop": "__IMG:delivery-backdrop__",
    "sticker": "__IMG:garden-sticker__",
    "frames": [
      "__IMG:delivery-car__",
      "__IMG:delivery-car-loaded__",
      "__IMG:delivery-traffic__"
    ],
    "icons": {
      "cabbage": "__IMG:cabbage__",
      "grown-cabbage": "__IMG:grown-cabbage__",
      "seeds": "__IMG:seeds__",
      "white-rabbit": "__IMG:white-rabbit__",
      "gray-rabbit": "__IMG:gray-rabbit__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "cabbage",
          3
        ],
        [
          "seeds",
          6
        ]
      ],
      "drop": [
        [
          "gray-rabbit",
          3
        ],
        [
          "white-rabbit",
          6
        ]
      ],
      "orders": [
        [
          "cabbage",
          "gray-rabbit"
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
          "seeds",
          2
        ],
        [
          "cabbage",
          7
        ]
      ],
      "drop": [
        [
          "gray-rabbit",
          1
        ],
        [
          "white-rabbit",
          7
        ]
      ],
      "orders": [
        [
          "seeds",
          "white-rabbit"
        ],
        [
          "cabbage",
          "gray-rabbit"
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
          "seeds",
          1
        ],
        [
          "cabbage",
          4
        ],
        [
          "grown-cabbage",
          7
        ]
      ],
      "drop": [
        [
          "white-rabbit",
          2
        ],
        [
          "gray-rabbit",
          6
        ]
      ],
      "orders": [
        [
          "seeds",
          "white-rabbit"
        ],
        [
          "grown-cabbage",
          "gray-rabbit"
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
      "goal": "cabbage-get",
      "hint": "hint",
      "hint2": "help",
      "praise": "win",
      "steps": [
        "cabbage-get",
        "gray-give"
      ]
    },
    {
      "goal": "seeds-get",
      "hint": "hint",
      "hint2": "help",
      "praise": "win",
      "steps": [
        "seeds-get",
        "white-give",
        "cabbage-get",
        "gray-give"
      ]
    },
    {
      "goal": "seeds-get",
      "hint": "hint",
      "hint2": "help",
      "praise": "win",
      "steps": [
        "seeds-get",
        "white-give",
        "grown-get",
        "gray-give"
      ]
    }
  ]
};

K.ready({title: "替兔子开一趟邮车", img: config.art.backdrop});
K.game(K.gameTemplates.listenDelivery(config));
