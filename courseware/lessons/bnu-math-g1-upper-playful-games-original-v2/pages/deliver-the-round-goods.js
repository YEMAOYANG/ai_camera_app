K.ready({"title": "听令运送圆圆的物品", "sub": "比较外边，取物品，听清旗子再送过去。"});
K.game(K.gameTemplates.listenDelivery({
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "icons": {
      "ball": "__IMG:ball__",
      "orange": "__IMG:orange__",
      "box": "__IMG:box__",
      "book": "__IMG:book__",
      "flag-blue": "__IMG:flag-blue__",
      "flag-yellow": "__IMG:flag-yellow__",
      "flag-green": "__IMG:flag-green__"
    },
    "backdrop": "__IMG:round-cargo-backdrop__",
    "frames": [
      "__IMG:round-cargo-cart__",
      "__IMG:round-cargo-cart-loaded__"
    ],
    "sticker": "__IMG:two-games-reward__"
  },
  "levels": [
    {
      "pickup": [
        [
          "ball",
          4
        ],
        [
          "box",
          7
        ]
      ],
      "drop": [
        [
          "flag-blue",
          4
        ],
        [
          "flag-yellow",
          7
        ]
      ],
      "orders": [
        [
          "ball",
          "flag-blue"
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
      "step": 0.36
    },
    {
      "pickup": [
        [
          "book",
          2
        ],
        [
          "orange",
          4
        ],
        [
          "ball",
          7
        ]
      ],
      "drop": [
        [
          "flag-green",
          1
        ],
        [
          "flag-yellow",
          4
        ],
        [
          "flag-blue",
          7
        ]
      ],
      "orders": [
        [
          "orange",
          "flag-yellow"
        ],
        [
          "ball",
          "flag-green"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.1,
          "spacing": 5,
          "phase": 2
        },
        {
          "row": 3,
          "speed": 1.22,
          "spacing": 5,
          "phase": 1
        }
      ],
      "step": 0.29
    },
    {
      "pickup": [
        [
          "orange",
          1
        ],
        [
          "box",
          3
        ],
        [
          "ball",
          6
        ],
        [
          "book",
          8
        ]
      ],
      "drop": [
        [
          "flag-blue",
          2
        ],
        [
          "flag-green",
          5
        ],
        [
          "flag-yellow",
          7
        ]
      ],
      "orders": [
        [
          "ball",
          "flag-yellow"
        ],
        [
          "orange",
          "flag-blue"
        ],
        [
          "ball",
          "flag-green"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.45,
          "spacing": 4.6,
          "phase": 0.8
        },
        {
          "row": 2,
          "speed": 1.45,
          "spacing": 4.5,
          "phase": 2.2
        },
        {
          "row": 3,
          "speed": -1.4,
          "spacing": 4.4,
          "phase": 1.3
        }
      ],
      "step": 0.24
    }
  ],
  "cues": [
    {
      "goal": "get-ball",
      "steps": [
        "get-ball",
        "send-blue"
      ],
      "hint": "truck-hint",
      "hint2": "truck-help",
      "praise": "truck-done"
    },
    {
      "goal": "get-orange",
      "steps": [
        "get-orange",
        "send-yellow",
        "get-ball",
        "send-green"
      ],
      "hint": "truck-hint",
      "hint2": "truck-help",
      "praise": "truck-done"
    },
    {
      "goal": "get-ball",
      "steps": [
        "get-ball",
        "send-yellow",
        "get-orange",
        "send-blue",
        "get-ball",
        "send-green"
      ],
      "hint": "truck-hint",
      "hint2": "truck-help",
      "praise": "truck-done"
    }
  ],
  "doneText": "圆圆的物品送到指定地点了。"
}));
