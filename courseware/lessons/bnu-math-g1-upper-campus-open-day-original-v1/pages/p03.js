K.ready({"title": "看参照，把纸飞机送到位", "sub": "听示范，再轮到你。", "img": "__IMG:open-classroom__"});
K.game(K.gameTemplates.windCourier({
  "art": {
    "backdrop": "__IMG:shelf-wall__",
    "frames": [
      "__IMG:paper-glider__"
    ]
  },
  "levels": [
    {
      "speed": 150,
      "tolerance": 61,
      "legs": [
        {
          "ref": 1,
          "shift": -1
        },
        {
          "ref": 1,
          "shift": 1
        }
      ],
      "hints": [
        "先找带旗的参照台。",
        "把飞机慢下来，找正确高度。"
      ]
    },
    {
      "speed": 177,
      "tolerance": 52,
      "legs": [
        {
          "ref": 0,
          "shift": 1
        },
        {
          "ref": 2,
          "shift": -1
        },
        {
          "ref": 1,
          "shift": -1
        }
      ],
      "hints": [
        "先找带旗的参照台。",
        "把飞机慢下来，找正确高度。"
      ]
    },
    {
      "speed": 198,
      "tolerance": 46,
      "legs": [
        {
          "ref": 1,
          "shift": 1
        },
        {
          "ref": 2,
          "shift": -1
        },
        {
          "ref": 0,
          "shift": 1
        }
      ],
      "hints": [
        "先找带旗的参照台。",
        "把飞机慢下来，找正确高度。"
      ]
    }
  ]
}));
