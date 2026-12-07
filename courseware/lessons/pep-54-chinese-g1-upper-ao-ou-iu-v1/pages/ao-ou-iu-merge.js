K.ready({title:"听清音节，再动手",sub:"看一看示范，再试一试。",img:"__IMG:river-word-scene__"});
const config = {
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:river-visit__",
    "frames": [
      "__IMG:sliding-cart__",
      "__IMG:sliding-cart-moving__"
    ],
    "sticker": "__IMG:sounds-sticker__",
    "icons": {
      "z": "__IMG:symbol-25__",
      "ǎo": "__IMG:symbol-3__",
      "zǎo": "__IMG:symbol-26__",
      "k": "__IMG:symbol-27__",
      "ǒu": "__IMG:symbol-7__",
      "kǒu": "__IMG:symbol-28__",
      "r": "__IMG:symbol-29__",
      "òu": "__IMG:symbol-8__",
      "ròu": "__IMG:symbol-30__",
      "l": "__IMG:symbol-31__",
      "iù": "__IMG:symbol-12__",
      "liù": "__IMG:symbol-32__",
      "n": "__IMG:symbol-33__",
      "iú": "__IMG:symbol-10__",
      "niú": "__IMG:symbol-34__",
      "sh": "__IMG:symbol-35__",
      "shǒu": "__IMG:symbol-36__",
      "d": "__IMG:symbol-37__",
      "iū": "__IMG:symbol-9__",
      "diū": "__IMG:symbol-38__"
    }
  },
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
          "z",
          null,
          "ǎo"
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
          "z",
          "ǎo",
          "zǎo"
        ]
      ],
      "targets": [
        "zǎo"
      ],
      "seconds": 0.38,
      "hints": [
        "先选架上的目标，再找左片右片。",
        "换条路，让配对的两片靠在一起。"
      ]
    },
    {
      "board": [
        [
          "k",
          null,
          "r",
          "ǒu"
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          "òu",
          null,
          "l",
          "iù"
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
          "k",
          "ǒu",
          "kǒu"
        ],
        [
          "r",
          "òu",
          "ròu"
        ],
        [
          "l",
          "iù",
          "liù"
        ]
      ],
      "targets": [
        "kǒu",
        "ròu",
        "liù"
      ],
      "seconds": 0.29,
      "hints": [
        "先选架上的目标，再找左片右片。",
        "换条路，让配对的两片靠在一起。"
      ]
    },
    {
      "board": [
        [
          "z",
          "iū",
          null,
          "iú"
        ],
        [
          null,
          null,
          "sh",
          null
        ],
        [
          "n",
          null,
          "ǎo",
          null
        ],
        [
          null,
          "ǒu",
          "d",
          null
        ]
      ],
      "walls": [
        5,
        11
      ],
      "pairs": [
        [
          "z",
          "ǎo",
          "zǎo"
        ],
        [
          "n",
          "iú",
          "niú"
        ],
        [
          "sh",
          "ǒu",
          "shǒu"
        ],
        [
          "d",
          "iū",
          "diū"
        ]
      ],
      "targets": [
        "zǎo",
        "niú",
        "shǒu",
        "diū"
      ],
      "seconds": 0.2,
      "hints": [
        "先选架上的目标，再找左片右片。",
        "换条路，让配对的两片靠在一起。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "merge-one",
      "hint": "merge-hint",
      "hint2": "merge-help",
      "praise": "merge-praise"
    },
    {
      "goal": "merge-two",
      "hint": "merge-hint",
      "hint2": "merge-help",
      "praise": "merge-praise"
    },
    {
      "goal": "merge-three",
      "hint": "merge-hint",
      "hint2": "merge-help",
      "praise": "merge-praise"
    }
  ]
};
K.game(K.gameTemplates.slideMerge(config));
