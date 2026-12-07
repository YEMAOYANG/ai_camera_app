K.ready({"title": "把八个分进两篮", "sub": "两只篮子都要装得刚刚好。"});
K.game(K.gameTemplates.orchardCatch({
  "voiceLead": true,
  "art": {
    "icons": {
      "fruit": "__IMG:recess-count-token__"
    },
    "backdrop": "__IMG:recess-court-backdrop__",
    "sticker": "__IMG:recess-court-reward__",
    "frames": [
      "__IMG:recess-court-cart__"
    ]
  },
  "levels": [
    {
      "capacity": [
        3,
        5
      ],
      "batches": [
        [
          3,
          1
        ],
        [
          3,
          0
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 5.0,
      "catchRadius": 130
    },
    {
      "capacity": [
        2,
        6
      ],
      "batches": [
        [
          4,
          1
        ],
        [
          2,
          0
        ],
        [
          2,
          2
        ]
      ],
      "seconds": 4.5,
      "catchRadius": 122
    },
    {
      "capacity": [
        4,
        4
      ],
      "batches": [
        [
          3,
          1
        ],
        [
          1,
          0
        ],
        [
          2,
          2
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 4.0,
      "catchRadius": 113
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
  ]
}));
