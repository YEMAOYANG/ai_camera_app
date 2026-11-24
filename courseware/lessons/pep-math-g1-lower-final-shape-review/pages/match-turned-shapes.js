K.ready({"title": "让同类形状落在一起", "sub": "左右移动，让同类在底排挨着。"});
K.game(K.gameTemplates.fallingTiles({
  "art": {
    "backdrop": "__IMG:workshop-backdrop__",
    "sticker": "__IMG:workshop-sticker__",
    "frames": [
      "__IMG:workshop-cart__",
      "__IMG:workshop-cart-move__"
    ],
    "icons": {
      "rectangle": "__IMG:token-rectangle__",
      "square": "__IMG:token-square__",
      "triangle": "__IMG:token-triangle__",
      "circle": "__IMG:token-circle__",
      "para": "__IMG:token-parallelogram__",
      "rectangle-turned": "__IMG:token-rectangle-turned__",
      "square-turned": "__IMG:token-square-turned__",
      "triangle-turned": "__IMG:token-triangle-turned__",
      "para-turned": "__IMG:token-parallelogram-turned__"
    }
  },
  "voiceLead": true,
  "doneText": "换了方向，仍然认出同类。",
  "cues": [
    {
      "goal": "fall-1",
      "hint": "fall-hint",
      "hint2": "fall-help",
      "praise": "fall-good"
    },
    {
      "goal": "fall-2",
      "hint": "fall-hint",
      "hint2": "fall-help",
      "praise": "fall-good"
    },
    {
      "goal": "fall-3",
      "hint": "fall-hint",
      "hint2": "fall-help",
      "praise": "fall-good"
    }
  ],
  "levels": [
    {
      "bottom": [
        null,
        "circle",
        null,
        "triangle",
        null,
        null
      ],
      "pieces": [
        "circle",
        "triangle-turned"
      ],
      "pairs": [
        [
          "circle",
          "circle"
        ],
        [
          "triangle-turned",
          "triangle"
        ]
      ],
      "interval": 1.8,
      "symbol": "↔",
      "hints": [
        "看外边界，找同类图形。",
        "让落下的图块停在同类旁边，别压在它上面。"
      ]
    },
    {
      "bottom": [
        null,
        "square",
        null,
        "rectangle",
        null,
        "square"
      ],
      "pieces": [
        "square-turned",
        "rectangle-turned",
        "square"
      ],
      "pairs": [
        [
          "square-turned",
          "square"
        ],
        [
          "rectangle-turned",
          "rectangle"
        ],
        [
          "square",
          "square"
        ]
      ],
      "interval": 1.35,
      "symbol": "↔",
      "hints": [
        "看外边界，找同类图形。",
        "让落下的图块停在同类旁边，别压在它上面。"
      ]
    },
    {
      "bottom": [
        null,
        "para",
        null,
        "rectangle",
        null,
        "triangle"
      ],
      "pieces": [
        "para-turned",
        "rectangle-turned",
        "triangle-turned"
      ],
      "pairs": [
        [
          "para-turned",
          "para"
        ],
        [
          "rectangle-turned",
          "rectangle"
        ],
        [
          "triangle-turned",
          "triangle"
        ]
      ],
      "interval": 0.9,
      "symbol": "↔",
      "hints": [
        "看外边界，找同类图形。",
        "让落下的图块停在同类旁边，别压在它上面。"
      ]
    }
  ]
}));
