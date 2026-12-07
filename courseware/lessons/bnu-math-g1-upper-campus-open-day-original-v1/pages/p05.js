K.ready({"title": "听位置，送好提示卡", "sub": "听示范，再轮到你。", "img": "__IMG:open-classroom__"});
K.game(K.gameTemplates.listenDelivery({
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:card-road__",
    "frames": [
      "__IMG:guide-cart__"
    ],
    "icons": {
      "picture-card": "__IMG:picture-card__",
      "seat-card": "__IMG:seat-card__",
      "drawings-dock": "__IMG:drawings-dock__",
      "chairs-dock": "__IMG:chairs-dock__",
      "books-dock": "__IMG:books-dock__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "picture-card",
          3
        ],
        [
          "seat-card",
          5
        ]
      ],
      "drop": [
        [
          "drawings-dock",
          2
        ],
        [
          "books-dock",
          4
        ],
        [
          "chairs-dock",
          6
        ]
      ],
      "orders": [
        [
          "picture-card",
          "drawings-dock"
        ],
        [
          "seat-card",
          "chairs-dock"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.7,
          "spacing": 5.8,
          "phase": 0
        }
      ],
      "step": 0.33,
      "hints": [
        "听清参照是书架。",
        "把游戏停在无车的那一格，再看左右。"
      ]
    },
    {
      "pickup": [
        [
          "picture-card",
          3
        ],
        [
          "seat-card",
          5
        ]
      ],
      "drop": [
        [
          "drawings-dock",
          1
        ],
        [
          "books-dock",
          4
        ],
        [
          "chairs-dock",
          7
        ]
      ],
      "orders": [
        [
          "picture-card",
          "chairs-dock"
        ],
        [
          "seat-card",
          "drawings-dock"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.7,
          "spacing": 5.8,
          "phase": 0
        }
      ],
      "step": 0.33,
      "hints": [
        "听清参照是书架。",
        "把游戏停在无车的那一格，再看左右。"
      ]
    },
    {
      "pickup": [
        [
          "picture-card",
          3
        ],
        [
          "seat-card",
          5
        ]
      ],
      "drop": [
        [
          "drawings-dock",
          1
        ],
        [
          "books-dock",
          4
        ],
        [
          "chairs-dock",
          7
        ]
      ],
      "orders": [
        [
          "picture-card",
          "drawings-dock"
        ],
        [
          "seat-card",
          "chairs-dock"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.7,
          "spacing": 5.8,
          "phase": 0
        }
      ],
      "step": 0.33,
      "hints": [
        "听清参照是书架。",
        "把游戏停在无车的那一格，再看左右。"
      ]
    }
  ],
  "cues": [
    {
      "steps": [
        "pick-picture",
        "to-left",
        "pick-seat",
        "to-right"
      ]
    },
    {
      "steps": [
        "pick-picture",
        "to-right",
        "pick-seat",
        "to-left"
      ]
    },
    {
      "steps": [
        "pick-picture",
        "to-left",
        "pick-seat",
        "to-right"
      ]
    }
  ]
}));
