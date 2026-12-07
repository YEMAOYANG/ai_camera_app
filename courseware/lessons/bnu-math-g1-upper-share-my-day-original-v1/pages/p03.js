K.ready({"title": "把读过的记录送到对应篮", "img": "__IMG:route-start__"});
K.game(K.gameTemplates.sortingDepot({
  "art": {
    "icons": {
      "correct-dock": "__IMG:keep-dock__",
      "review-dock": "__IMG:fix-dock__",
      "clock-8-30": "__IMG:clock-8-30__",
      "bad-eight-half": "__IMG:bad-eight-half__",
      "clock-9-30": "__IMG:clock-9-30__",
      "bad-nine-half": "__IMG:bad-nine-half__",
      "clock-4-30": "__IMG:clock-4-30__",
      "bad-four-half": "__IMG:bad-four-half__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#.......#",
        "#.S.....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "clock-8-30",
          "group": "accurate"
        },
        {
          "x": 3,
          "y": 4,
          "token": "bad-eight-half",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 3,
          "sample": "correct-dock",
          "group": "accurate"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "review-dock",
          "group": "revise"
        }
      ],
      "hints": [
        "把两根针都对一遍。",
        "短针在两个数之间吗？"
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#.S.....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "clock-9-30",
          "group": "accurate"
        },
        {
          "x": 3,
          "y": 4,
          "token": "bad-nine-half",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 4,
          "sample": "correct-dock",
          "group": "accurate"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "review-dock",
          "group": "revise"
        }
      ],
      "hints": [
        "把两根针都对一遍。",
        "短针在两个数之间吗？"
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#.S.....#",
        "#.......#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "step": 0.32,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "clock-4-30",
          "group": "accurate"
        },
        {
          "x": 3,
          "y": 4,
          "token": "bad-four-half",
          "group": "revise"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 3,
          "sample": "correct-dock",
          "group": "accurate"
        },
        {
          "x": 6,
          "y": 2,
          "sample": "review-dock",
          "group": "revise"
        }
      ],
      "hints": [
        "把两根针都对一遍。",
        "短针在两个数之间吗？"
      ]
    }
  ]
}));
