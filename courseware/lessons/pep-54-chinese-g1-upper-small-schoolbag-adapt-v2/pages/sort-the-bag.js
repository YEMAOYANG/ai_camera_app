K.ready({"title": "文具小车送到站", "sub": "听做什么，先拿工具，再开车送到图上需要的位置。", "img": "__IMG:opening-desk__"});

K.game(K.gameTemplates.listenDelivery({
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "icons": {
      "ruler": "__IMG:ruler__",
      "eraser": "__IMG:eraser__",
      "pencilcase": "__IMG:pencilcase__",
      "pencil": "__IMG:pencil__",
      "sharpener": "__IMG:sharpener__",
      "notebook": "__IMG:notebook__",
      "task-line": "__IMG:task-line__",
      "task-erase": "__IMG:task-erase__",
      "task-pens": "__IMG:task-pens__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "ruler",
          4
        ],
        [
          "eraser",
          6
        ]
      ],
      "drop": [
        [
          "task-line",
          4
        ],
        [
          "task-erase",
          6
        ]
      ],
      "orders": [
        [
          "ruler",
          "task-line"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.7,
          "spacing": 5.7,
          "phase": 1
        }
      ],
      "step": 0.34,
      "hints": [
        "先想这件文具的用处，等路空开再走。",
        "路慢下来了。看亮起来的站台，也可以重听。"
      ]
    },
    {
      "pickup": [
        [
          "ruler",
          2
        ],
        [
          "pencilcase",
          4
        ],
        [
          "eraser",
          8
        ]
      ],
      "drop": [
        [
          "task-line",
          2
        ],
        [
          "task-pens",
          4
        ],
        [
          "task-erase",
          8
        ]
      ],
      "orders": [
        [
          "pencilcase",
          "task-pens"
        ],
        [
          "eraser",
          "task-erase"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1,
          "spacing": 4.9,
          "phase": 1.1
        },
        {
          "row": 3,
          "speed": 1.18,
          "spacing": 5.2,
          "phase": 1.7
        }
      ],
      "step": 0.28,
      "hints": [
        "先想这件文具的用处，等路空开再走。",
        "路慢下来了。看亮起来的站台，也可以重听。"
      ]
    },
    {
      "pickup": [
        [
          "ruler",
          1
        ],
        [
          "pencilcase",
          4
        ],
        [
          "eraser",
          7
        ]
      ],
      "drop": [
        [
          "task-line",
          7
        ],
        [
          "task-pens",
          1
        ],
        [
          "task-erase",
          4
        ]
      ],
      "orders": [
        [
          "eraser",
          "task-erase"
        ],
        [
          "ruler",
          "task-line"
        ],
        [
          "pencilcase",
          "task-pens"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.5,
          "spacing": 4.6,
          "phase": 1.7
        },
        {
          "row": 2,
          "speed": 1.63,
          "spacing": 4.8,
          "phase": 1.9
        },
        {
          "row": 3,
          "speed": -1.3,
          "spacing": 4.5,
          "phase": 0.6
        }
      ],
      "step": 0.23,
      "hints": [
        "先想这件文具的用处，等路空开再走。",
        "路慢下来了。看亮起来的站台，也可以重听。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "take-ruler",
      "steps": [
        "take-ruler",
        "give-ruler"
      ],
      "hint": "ride-hint",
      "hint2": "ride-help",
      "praise": "ride-praise"
    },
    {
      "goal": "take-pencilcase",
      "steps": [
        "take-pencilcase",
        "give-pencilcase",
        "take-eraser",
        "give-eraser"
      ],
      "hint": "ride-hint",
      "hint2": "ride-help",
      "praise": "ride-praise"
    },
    {
      "goal": "take-eraser",
      "steps": [
        "take-eraser",
        "give-eraser",
        "take-ruler",
        "give-ruler",
        "take-pencilcase",
        "give-pencilcase"
      ],
      "hint": "ride-hint",
      "hint2": "ride-help",
      "praise": "ride-praise"
    }
  ],
  "doneText": "每件文具送到用得上的地方。"
}));
