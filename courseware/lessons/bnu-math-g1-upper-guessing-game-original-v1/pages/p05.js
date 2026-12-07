K.ready({"title": "接一串，看看哪边还放得下", "img": "__IMG:button-shop__"});
K.game(K.gameTemplates.orchardCatch({
  "art": {
    "backdrop": "__IMG:orchard-background__",
    "icons": {
      "fruit": "__IMG:single-fruit__"
    },
    "frames": [
      "__IMG:fruit-cart__"
    ]
  },
  "levels": [
    {
      "capacity": [
        2,
        4
      ],
      "batches": [
        [
          2,
          1
        ],
        [
          4,
          2
        ]
      ],
      "seconds": 6.3,
      "catchRadius": 137,
      "hints": [
        "先看篮里还有几格。",
        "这一串要完整放进同一个篮。"
      ]
    },
    {
      "capacity": [
        3,
        3
      ],
      "batches": [
        [
          1,
          0
        ],
        [
          2,
          1
        ],
        [
          3,
          2
        ]
      ],
      "seconds": 5.4,
      "catchRadius": 128,
      "hints": [
        "先看篮里还有几格。",
        "这一串要完整放进同一个篮。"
      ]
    },
    {
      "capacity": [
        1,
        5
      ],
      "batches": [
        [
          1,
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
      "seconds": 4.65,
      "catchRadius": 109,
      "hints": [
        "先看篮里还有几格。",
        "这一串要完整放进同一个篮。"
      ]
    }
  ]
}));
