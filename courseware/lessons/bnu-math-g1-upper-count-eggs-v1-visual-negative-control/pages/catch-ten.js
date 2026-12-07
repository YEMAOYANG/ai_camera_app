K.ready({"title": "接进两个篮，合起来是十", "sub": "接住整束，让两篮刚好装满。"});
K.game(K.gameTemplates.orchardCatch({
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:egg-garden-backdrop__",
    "sticker": "__IMG:egg-game-star__",
    "frames": [
        "__IMG:egg-catch-cart__"
    ],
    "icons": {
      "fruit": "__IMG:egg-token__"
    }
  },
  "levels": [
    {
      "capacity": [
        5,
        5
      ],
      "batches": [
        [
          4,
          1
        ],
        [
          1,
          0
        ],
        [
          3,
          2
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 4.7,
      "catchRadius": 130
    },
    {
      "capacity": [
        5,
        5
      ],
      "batches": [
        [
          2,
          2
        ],
        [
          3,
          0
        ],
        [
          1,
          1
        ],
        [
          4,
          0
        ]
      ],
      "seconds": 4.1,
      "catchRadius": 116
    },
    {
      "capacity": [
        6,
        4
      ],
      "batches": [
        [
          3,
          0
        ],
        [
          2,
          2
        ],
        [
          3,
          1
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 3.7,
      "catchRadius": 105,
      "wind": 25
    }
  ],
  "cues": [
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "doneText": "每个空位都放好了一枚蛋。"
}));
