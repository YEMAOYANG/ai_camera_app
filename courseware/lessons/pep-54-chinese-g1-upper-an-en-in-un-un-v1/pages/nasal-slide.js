K.ready({title:"听清再试",sub:"先看老师做一次。",img:"__IMG:field-scene__"});
const config = {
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
          "r",
          null,
          "én"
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
          "r",
          "én",
          "rén"
        ]
      ],
      "targets": [
        "rén"
      ],
      "seconds": 0.38,
      "hints": [
        "看看架上的目标，再找两张合在一起的。",
        "试试让两张在同一排。"
      ]
    },
    {
      "board": [
        [
          "n",
          null,
          "l",
          "án"
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          "ún",
          null,
          "x",
          "īn"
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
          "n",
          "án",
          "nán"
        ],
        [
          "l",
          "ún",
          "lún"
        ],
        [
          "x",
          "īn",
          "xīn"
        ]
      ],
      "targets": [
        "nán",
        "lún",
        "xīn"
      ],
      "seconds": 0.28,
      "hints": [
        "看看架上的目标，再找两张合在一起的。",
        "试试让两张在同一排。"
      ]
    },
    {
      "board": [
        [
          "r",
          "ūn",
          null,
          "án"
        ],
        [
          null,
          null,
          "x",
          null
        ],
        [
          "n",
          null,
          "én",
          null
        ],
        [
          null,
          "īn",
          "h",
          null
        ]
      ],
      "walls": [
        5,
        11
      ],
      "pairs": [
        [
          "n",
          "án",
          "nán"
        ],
        [
          "r",
          "én",
          "rén"
        ],
        [
          "x",
          "īn",
          "xīn"
        ],
        [
          "h",
          "ūn",
          "hūn"
        ]
      ],
      "targets": [
        "nán",
        "rén",
        "xīn",
        "hūn"
      ],
      "seconds": 0.2,
      "hints": [
        "看看架上的目标，再找两张合在一起的。",
        "试试让两张在同一排。"
      ]
    }
  ],
  "art": {
    "backdrop": "__IMG:canal-background__",
    "frames": [
      "__IMG:cart-rest__",
      "__IMG:cart-moving__"
    ],
    "sticker": "__IMG:sticker__",
    "icons": {
      "r": "__IMG:symbol-20__",
      "én": "__IMG:symbol-21__",
      "rén": "__IMG:symbol-19__",
      "n": "__IMG:symbol-22__",
      "án": "__IMG:symbol-23__",
      "nán": "__IMG:symbol-24__",
      "l": "__IMG:symbol-25__",
      "ún": "__IMG:symbol-26__",
      "lún": "__IMG:symbol-18__",
      "x": "__IMG:symbol-27__",
      "īn": "__IMG:symbol-28__",
      "xīn": "__IMG:symbol-29__",
      "h": "__IMG:symbol-30__",
      "ūn": "__IMG:symbol-31__",
      "hūn": "__IMG:symbol-32__"
    }
  },
  "cues": [
    {
      "goal": "goal-one",
      "hint": "slide-hint",
      "hint2": "slide-help",
      "praise": "slide-praise"
    },
    {
      "goal": "goal-more",
      "hint": "slide-hint",
      "hint2": "slide-help",
      "praise": "slide-praise"
    },
    {
      "goal": "goal-final",
      "hint": "slide-hint",
      "hint2": "slide-help",
      "praise": "slide-praise"
    }
  ]
};
K.game(K.gameTemplates.slideMerge(config));
