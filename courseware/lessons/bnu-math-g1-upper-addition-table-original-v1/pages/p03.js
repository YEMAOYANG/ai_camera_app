K.ready({"title": "看和，把算式送到对应托盘", "img": "__IMG:card-workshop__"});
K.game(K.gameTemplates.sortingDepot({
  "art": {
    "backdrop": "__IMG:depot-room__",
    "frames": [
      "__IMG:card-cart__"
    ],
    "icons": {
      "add-0-4": "__IMG:add-0-4__",
      "add-1-6": "__IMG:add-1-6__",
      "add-3-5": "__IMG:add-3-5__",
      "add-4-2": "__IMG:add-4-2__",
      "add-5-0": "__IMG:add-5-0__",
      "add-6-3": "__IMG:add-6-3__",
      "number-4": "__IMG:number-4__",
      "number-5": "__IMG:number-5__",
      "number-6": "__IMG:number-6__",
      "number-7": "__IMG:number-7__",
      "number-8": "__IMG:number-8__",
      "number-9": "__IMG:number-9__"
    }
  },
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.33,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "add-4-2",
          "group": "sum-6"
        },
        {
          "x": 3,
          "y": 3,
          "token": "add-1-6",
          "group": "sum-7"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "number-6",
          "group": "sum-6"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "number-7",
          "group": "sum-7"
        }
      ],
      "hints": [
        "先算整张卡的结果。",
        "找和的托盘，再站到算式卡的背面。"
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.29,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "add-3-5",
          "group": "sum-8"
        },
        {
          "x": 3,
          "y": 3,
          "token": "add-5-0",
          "group": "sum-5"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "number-8",
          "group": "sum-8"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "number-5",
          "group": "sum-5"
        }
      ],
      "hints": [
        "先算整张卡的结果。",
        "找和的托盘，再站到算式卡的背面。"
      ]
    },
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.26,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "add-0-4",
          "group": "sum-4"
        },
        {
          "x": 3,
          "y": 3,
          "token": "add-6-3",
          "group": "sum-9"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "number-4",
          "group": "sum-4"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "number-9",
          "group": "sum-9"
        }
      ],
      "hints": [
        "先算整张卡的结果。",
        "找和的托盘，再站到算式卡的背面。"
      ]
    }
  ]
}));
