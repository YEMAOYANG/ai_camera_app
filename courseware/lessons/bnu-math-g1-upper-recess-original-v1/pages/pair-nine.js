K.ready({"title": "开弹珠找凑九伙伴", "sub": "看发射数，找合起来正好九的伙伴。"});
K.game(K.gameTemplates.magnetMarbles({
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:recess-marble-backdrop__",
    "sticker": "__IMG:recess-marble-reward__",
    "frames": [
      "__IMG:recess-marble__"
    ]
  },
  "levels": [
    {
      "total": 9,
      "speed": 386,
      "drift": 0,
      "targetWidth": 144,
      "targetHeight": 108,
      "queue": [
        2,
        4,
        1
      ],
      "targets": [
        {
          "x": 330,
          "value": 5
        },
        {
          "x": 486,
          "value": 8
        },
        {
          "x": 640,
          "value": 7
        },
        {
          "x": 815,
          "value": 3
        }
      ]
    },
    {
      "total": 9,
      "speed": 465,
      "drift": 9,
      "targetWidth": 137,
      "targetHeight": 105,
      "queue": [
        5,
        3,
        7
      ],
      "targets": [
        {
          "x": 330,
          "value": 2
        },
        {
          "x": 485,
          "value": 4
        },
        {
          "x": 647,
          "value": 8
        },
        {
          "x": 813,
          "value": 6
        }
      ]
    },
    {
      "total": 9,
      "speed": 545,
      "drift": 16,
      "targetWidth": 130,
      "targetHeight": 100,
      "queue": [
        6,
        2,
        4,
        8
      ],
      "targets": [
        {
          "x": 318,
          "value": 3
        },
        {
          "x": 474,
          "value": 7
        },
        {
          "x": 628,
          "value": 1
        },
        {
          "x": 785,
          "value": 5
        },
        {
          "x": 940,
          "value": 4
        }
      ]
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
