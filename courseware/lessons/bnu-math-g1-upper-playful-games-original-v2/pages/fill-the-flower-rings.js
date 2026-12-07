K.ready({"title": "接花填满两个花圈", "sub": "接住整束花，让每边的空位刚好填满。"});
K.game(K.gameTemplates.orchardCatch({
  "voiceLead": true,
  "art": {
    "icons": {
      "fruit": "__IMG:flower__"
    },
    "sticker": "__IMG:two-games-reward__",
    "backdrop": "__IMG:flower-garden-backdrop__",
    "frames": [
      "__IMG:flower-cart__"
    ]
  },
  "levels": [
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
          4,
          2
        ],
        [
          1,
          0
        ]
      ],
      "seconds": 4.6,
      "catchRadius": 125
    },
    {
      "capacity": [
        3,
        3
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
        ]
      ],
      "seconds": 4,
      "catchRadius": 110
    },
    {
      "capacity": [
        5,
        5
      ],
      "batches": [
        [
          3,
          0
        ],
        [
          4,
          2
        ],
        [
          2,
          1
        ],
        [
          1,
          2
        ]
      ],
      "seconds": 3.55,
      "catchRadius": 100,
      "wind": 36
    }
  ],
  "cues": [
    {
      "goal": "count-four",
      "hint": "count-hint",
      "hint2": "count-help",
      "praise": "count-done"
    },
    {
      "goal": "count-three",
      "hint": "count-hint",
      "hint2": "count-help",
      "praise": "count-done"
    },
    {
      "goal": "count-five",
      "hint": "count-hint",
      "hint2": "count-help",
      "praise": "count-done"
    }
  ],
  "doneText": "两个花圈都刚好。"
}));
