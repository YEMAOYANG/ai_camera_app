const config = {
  "voiceLead": true,
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "spring-seeds",
          "group": "spring"
        },
        {
          "x": 3,
          "y": 3,
          "token": "winter-mittens",
          "group": "winter"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "spring-plot",
          "group": "spring"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "winter-snow",
          "group": "winter"
        }
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..#....#",
        "#.S.....#",
        "#.......#",
        "#########"
      ],
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "lotus",
          "group": "summer"
        },
        {
          "x": 4,
          "y": 4,
          "token": "autumn-leaf",
          "group": "autumn"
        },
        {
          "x": 3,
          "y": 3,
          "token": "orange-leaves",
          "group": "autumn"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "summer-pond",
          "group": "summer"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "autumn-path",
          "group": "autumn"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "autumn-tree",
          "group": "autumn"
        }
      ]
    },
    {
      "map": [
        "##########",
        "#........#",
        "#..#.....#",
        "#.S......#",
        "#....#...#",
        "#........#",
        "##########"
      ],
      "step": 0.19,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "spring-seeds",
          "group": "spring"
        },
        {
          "x": 7,
          "y": 4,
          "token": "lotus",
          "group": "summer"
        },
        {
          "x": 4,
          "y": 2,
          "token": "autumn-leaf",
          "group": "autumn"
        },
        {
          "x": 4,
          "y": 5,
          "token": "winter-mittens",
          "group": "winter"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "spring-plot",
          "group": "spring"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "summer-pond",
          "group": "summer"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "autumn-path",
          "group": "autumn"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "winter-snow",
          "group": "winter"
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-first",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-second",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-third",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:sort-cart__"
    ],
    "icons": {
      "spring-seeds": "__IMG:spring-seeds__",
      "spring-plot": "__IMG:spring-plot__",
      "winter-mittens": "__IMG:winter-mittens__",
      "winter-snow": "__IMG:winter-snow__",
      "lotus": "__IMG:lotus__",
      "summer-pond": "__IMG:summer-pond__",
      "autumn-leaf": "__IMG:autumn-leaf__",
      "autumn-path": "__IMG:autumn-path__",
      "orange-leaves": "__IMG:orange-leaves__",
      "autumn-tree": "__IMG:autumn-tree__"
    },
    "backdrop": "__IMG:garden-five-depot-background__",
    "sticker": "__IMG:reward-blossom__"
  }
};

K.ready({title: "给四季图整理小物件", img: config.art.backdrop});
K.game(K.gameTemplates.sortingDepot(config));
