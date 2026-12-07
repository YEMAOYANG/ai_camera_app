const config = {
  "levels": [
    {
      "speed": 280,
      "prompt": null,
      "platforms": [
        [
          70,
          490,
          110,
          "start"
        ],
        [
          156,
          388,
          110,
          "large"
        ],
        [
          236,
          518,
          110,
          "medium"
        ],
        [
          349,
          452,
          110,
          "small"
        ],
        [
          325,
          382,
          110,
          "tiny"
        ]
      ],
      "route": [
        "large",
        "medium",
        "small",
        "tiny"
      ]
    },
    {
      "speed": 295,
      "prompt": null,
      "platforms": [
        [
          70,
          490,
          110,
          "start"
        ],
        [
          124,
          388,
          110,
          "tiny"
        ],
        [
          225,
          466,
          110,
          "small"
        ],
        [
          361,
          392,
          110,
          "medium"
        ],
        [
          295,
          570,
          110,
          "large"
        ]
      ],
      "route": [
        "tiny",
        "small",
        "medium",
        "large"
      ]
    },
    {
      "speed": 300,
      "prompt": null,
      "platforms": [
        [
          70,
          490,
          110,
          "start"
        ],
        [
          159,
          566,
          110,
          "biggest"
        ],
        [
          326,
          472,
          110,
          "large"
        ],
        [
          296,
          378,
          110,
          "medium"
        ],
        [
          452,
          428,
          110,
          "small"
        ],
        [
          587,
          418,
          110,
          "tiny"
        ]
      ],
      "route": [
        "biggest",
        "large",
        "medium",
        "small",
        "tiny"
      ]
    }
  ],
  "voiceLead": true,
  "cues": [
    {
      "goal": "hop-desc",
      "hint": "hop-hint",
      "hint2": "hop-help",
      "praise": "hop-win"
    },
    {
      "goal": "hop-asc",
      "hint": "hop-hint",
      "hint2": "hop-help",
      "praise": "hop-win"
    },
    {
      "goal": "hop-more",
      "hint": "hop-hint",
      "hint2": "hop-help",
      "praise": "hop-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:hop-ready__",
      "__IMG:hop-run__",
      "__IMG:hop-air__"
    ],
    "icons": {
      "biggest": "__IMG:fruit-biggest__",
      "large": "__IMG:fruit-large__",
      "medium": "__IMG:fruit-medium__",
      "small": "__IMG:fruit-small__",
      "tiny": "__IMG:fruit-tiny__"
    },
    "backdrop": "__IMG:harvest-hop-stage__",
    "sticker": "__IMG:harvest-sticker__"
  }
};

K.ready({title: "按大小跳过果园", img: config.art.backdrop});
K.game(K.gameTemplates.platformHop(config));
