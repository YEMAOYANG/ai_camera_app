K.ready({"title": "送进两个鱼篮"});
K.game(K.gameTemplates.orchardCatch({
  "voiceLead": true,
  "levels": [
    {
      "capacity": [
        2,
        3
      ],
      "batches": [
        [
          2,
          0
        ],
        [
          3,
          1
        ]
      ],
      "seconds": 6.3,
      "catchRadius": 132
    },
    {
      "capacity": [
        4,
        2
      ],
      "batches": [
        [
          2,
          2
        ],
        [
          2,
          0
        ],
        [
          2,
          1
        ]
      ],
      "seconds": 5.9,
      "catchRadius": 127
    },
    {
      "capacity": [
        3,
        4
      ],
      "batches": [
        [
          2,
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
      "seconds": 5.4,
      "catchRadius": 122
    },
    {
      "capacity": [
        4,
        6
      ],
      "batches": [
        [
          3,
          0
        ],
        [
          2,
          1
        ],
        [
          1,
          2
        ],
        [
          2,
          1
        ],
        [
          2,
          0
        ]
      ],
      "seconds": 5.0,
      "catchRadius": 117
    }
  ],
  "cues": [
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal-1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:snow__",
    "sticker": "__IMG:penguin__",
    "frames": [
      "__IMG:cart__"
    ],
    "icons": {
      "fruit": "__IMG:fish__"
    }
  },
  "doneText": "全都安顿好啦。"
}));
