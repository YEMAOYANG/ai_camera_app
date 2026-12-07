K.ready({"title": "滑字片，拼好再上架", "sub": "向一个方向滑，让相配的两张字片相碰。", "img": "__IMG:study-three-scenes__"});
const config = {
  "art": {
    "backdrop": "__IMG:drift-park__",
    "frames": [
      "__IMG:syllable-cart__",
      "__IMG:syllable-cart-moving__"
    ],
    "sticker": "__IMG:learning-sticker__",
    "icons": {
      "zh": "__IMG:glyph-1__",
      "ā": "__IMG:glyph-29__",
      "zhā": "__IMG:glyph-30__",
      "ch": "__IMG:glyph-2__",
      "ē": "__IMG:glyph-31__",
      "chē": "__IMG:glyph-13__",
      "ù": "__IMG:glyph-32__",
      "zhù": "__IMG:glyph-33__",
      "sh": "__IMG:glyph-3__",
      "ǔ": "__IMG:glyph-34__",
      "shǔ": "__IMG:glyph-35__",
      "á": "__IMG:glyph-36__",
      "chá": "__IMG:glyph-37__",
      "é": "__IMG:glyph-38__",
      "shé": "__IMG:glyph-14__",
      "r": "__IMG:glyph-4__",
      "è": "__IMG:glyph-39__",
      "rè": "__IMG:glyph-15__"
    }
  },
  "voiceLead": true,
  "levels": [
    {
      "board": [
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          "zh",
          null,
          "ā"
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "zh",
          "ā",
          "zhā"
        ]
      ],
      "targets": [
        "zhā"
      ],
      "seconds": 0.38,
      "hints": [
        "先看架上的目标，再看字片。",
        "换条路，让相配的字片在一排。"
      ]
    },
    {
      "board": [
        [
          "ch",
          null,
          "zh",
          "ē"
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          "ù",
          null,
          "sh",
          "ǔ"
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "walls": [
        5
      ],
      "pairs": [
        [
          "ch",
          "ē",
          "chē"
        ],
        [
          "zh",
          "ù",
          "zhù"
        ],
        [
          "sh",
          "ǔ",
          "shǔ"
        ]
      ],
      "targets": [
        "chē",
        "zhù",
        "shǔ"
      ],
      "seconds": 0.28,
      "hints": [
        "先看架上的目标，再看字片。",
        "换条路，让相配的字片在一排。"
      ]
    },
    {
      "board": [
        [
          "ch",
          "è",
          null,
          "ā"
        ],
        [
          null,
          null,
          "sh",
          null
        ],
        [
          "zh",
          null,
          "é",
          null
        ],
        [
          null,
          "á",
          "r",
          null
        ]
      ],
      "walls": [
        5,
        11
      ],
      "pairs": [
        [
          "zh",
          "ā",
          "zhā"
        ],
        [
          "ch",
          "á",
          "chá"
        ],
        [
          "sh",
          "é",
          "shé"
        ],
        [
          "r",
          "è",
          "rè"
        ]
      ],
      "targets": [
        "zhā",
        "chá",
        "shé",
        "rè"
      ],
      "seconds": 0.2,
      "hints": [
        "先看架上的目标，再看字片。",
        "换条路，让相配的字片在一排。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "assemble-one",
      "hint": "find-row",
      "hint2": "scan-shelf",
      "praise": "listed-pair"
    },
    {
      "goal": "assemble-more",
      "hint": "find-row",
      "hint2": "scan-shelf",
      "praise": "listed-pair"
    },
    {
      "goal": "assemble-plan",
      "hint": "find-row",
      "hint2": "scan-shelf",
      "praise": "listed-pair"
    }
  ]
};
K.game(K.gameTemplates.slideMerge(config));
