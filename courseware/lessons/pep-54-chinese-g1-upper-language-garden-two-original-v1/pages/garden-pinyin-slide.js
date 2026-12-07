const config = {
  "art": {
    "backdrop": "__IMG:pinyin-backdrop__",
    "sticker": "__IMG:garden-sticker__",
    "frames": [
      "__IMG:pinyin-rabbit-ready__",
      "__IMG:pinyin-rabbit-hop__"
    ]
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
          "b",
          null,
          "ǐ",
          null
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
          "b",
          "ǐ",
          "bǐ"
        ]
      ],
      "targets": [
        "bǐ"
      ],
      "seconds": 0.36,
      "walls": [],
      "labels": {
        "à": "ɑ̀",
        "dà": "dɑ̀"
      }
    },
    {
      "board": [
        [
          "d",
          null,
          "à",
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          "f",
          null,
          null,
          "ú"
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
          "d",
          "à",
          "dà"
        ],
        [
          "f",
          "ú",
          "fú"
        ]
      ],
      "targets": [
        "dà",
        "fú"
      ],
      "seconds": 0.28,
      "walls": [
        5
      ],
      "labels": {
        "à": "ɑ̀",
        "dà": "dɑ̀"
      }
    },
    {
      "board": [
        [
          "t",
          null,
          "ī",
          null
        ],
        [
          null,
          null,
          null,
          "d"
        ],
        [
          "ú",
          null,
          "t",
          "ì"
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
          "t",
          "ī",
          "tī"
        ],
        [
          "t",
          "ú",
          "tú"
        ],
        [
          "d",
          "ì",
          "dì"
        ]
      ],
      "targets": [
        "tī",
        "tú",
        "dì"
      ],
      "seconds": 0.21,
      "walls": [
        5,
        9
      ],
      "labels": {
        "à": "ɑ̀",
        "dà": "dɑ̀"
      }
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": false,
  "cues": [
    {
      "goal": "first",
      "hint": "hint",
      "hint2": "help",
      "praise": "win"
    },
    {
      "goal": "second",
      "hint": "hint",
      "hint2": "help",
      "praise": "win"
    },
    {
      "goal": "third",
      "hint": "hint",
      "hint2": "help",
      "praise": "win"
    }
  ]
};

K.ready({title: "字片滑到一起", img: config.art.backdrop});
K.game(K.gameTemplates.slideMerge(config));
