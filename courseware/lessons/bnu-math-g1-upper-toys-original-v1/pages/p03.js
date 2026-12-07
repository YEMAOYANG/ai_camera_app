K.ready({"title": "圆点碰数字", "sub": "听老师示范，再玩。", "img": "__IMG:toy-room__"});
K.game(K.gameTemplates.magnetMarbles({
  "art": {
    "icons": {
      "D1": "__IMG:dots-1__",
      "D2": "__IMG:dots-2__",
      "D3": "__IMG:dots-3__",
      "D4": "__IMG:dots-4__",
      "D5": "__IMG:dots-5__"
    }
  },
  "levels": [
    {
      "targets": [
        {
          "x": 375,
          "value": 2
        },
        {
          "x": 640,
          "value": 3
        },
        {
          "x": 905,
          "value": 4
        }
      ],
      "queue": [
        "D3"
      ],
      "pairs": [
        [
          "D1",
          1
        ],
        [
          "D2",
          2
        ],
        [
          "D3",
          3
        ],
        [
          "D4",
          4
        ],
        [
          "D5",
          5
        ]
      ],
      "speed": 485,
      "drift": 0,
      "targetWidth": 150,
      "targetHeight": 116
    },
    {
      "targets": [
        {
          "x": 375,
          "value": 1
        },
        {
          "x": 640,
          "value": 4
        },
        {
          "x": 905,
          "value": 5
        }
      ],
      "queue": [
        "D1",
        "D5"
      ],
      "pairs": [
        [
          "D1",
          1
        ],
        [
          "D2",
          2
        ],
        [
          "D3",
          3
        ],
        [
          "D4",
          4
        ],
        [
          "D5",
          5
        ]
      ],
      "speed": 485,
      "drift": 0,
      "targetWidth": 150,
      "targetHeight": 116
    },
    {
      "targets": [
        {
          "x": 375,
          "value": 5
        },
        {
          "x": 640,
          "value": 2
        },
        {
          "x": 905,
          "value": 4
        }
      ],
      "queue": [
        "D4",
        "D2"
      ],
      "pairs": [
        [
          "D1",
          1
        ],
        [
          "D2",
          2
        ],
        [
          "D3",
          3
        ],
        [
          "D4",
          4
        ],
        [
          "D5",
          5
        ]
      ],
      "speed": 485,
      "drift": 0,
      "targetWidth": 150,
      "targetHeight": 116
    }
  ]
}));
