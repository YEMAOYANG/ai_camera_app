K.ready({"title": "把声母与韵母滑合", "sub": "听老师的目标，再用箭头找到或合成对应的图卡。"});

const activity = K.gameTemplates.slideMerge({
  "levels": [
    {
      "board": [
        [
          null,
          null,
          null,
          null
        ],
        [
          "x",
          null,
          "ie-up",
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "x",
          "ie-up",
          "xie-up"
        ]
      ],
      "targets": [
        "xie-up"
      ],
      "seconds": 0.34
    },
    {
      "board": [
        [
          null,
          null,
          null,
          null
        ],
        [
          "j",
          null,
          "ue-up",
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "j",
          "ue-up",
          "jue-up"
        ]
      ],
      "targets": [
        "jue-up"
      ],
      "seconds": 0.3
    },
    {
      "board": [
        [
          null,
          "l",
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          "ue-down",
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "l",
          "ue-down",
          "lue-down"
        ]
      ],
      "targets": [
        "lue-down"
      ],
      "seconds": 0.27
    },
    {
      "board": [
        [
          "q",
          null,
          "ie-flat",
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          "l",
          null,
          "ue-down",
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "q",
          "ie-flat",
          "qie-flat"
        ],
        [
          "l",
          "ue-down",
          "lue-down"
        ]
      ],
      "targets": [
        "qie-flat",
        "lue-down"
      ],
      "seconds": 0.24
    }
  ],
  "art": {
    "backdrop": "__IMG:letter-track-setting__",
    "icons": {
      "x": "__IMG:x__",
      "q": "__IMG:q__",
      "j": "__IMG:j__",
      "l": "__IMG:l__",
      "ie-up": "__IMG:ie-up__",
      "ie-flat": "__IMG:ie-flat__",
      "ue-up": "__IMG:ue-up__",
      "ue-down": "__IMG:ue-down__",
      "xie-up": "__IMG:xie-up__",
      "qie-flat": "__IMG:qie-flat__",
      "jue-up": "__IMG:jue-up__",
      "lue-down": "__IMG:lue-down__"
    }
  },
  "cues": [
    {
      "goal": "xie-up",
      "steps": [
        "xie-up"
      ],
      "hint": "blend-hint",
      "hint2": "blend-help",
      "praise": "blend-praise"
    },
    {
      "goal": "jue-up",
      "steps": [
        "jue-up"
      ],
      "hint": "blend-hint",
      "hint2": "blend-help",
      "praise": "blend-praise"
    },
    {
      "goal": "lue-down",
      "steps": [
        "lue-down"
      ],
      "hint": "blend-hint",
      "hint2": "blend-help",
      "praise": "blend-praise"
    },
    {
      "goal": "qie-flat",
      "steps": [
        "qie-flat",
        "lue-down"
      ],
      "hint": "blend-hint",
      "hint2": "blend-help",
      "praise": "blend-praise"
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "字片拼合好了。"
});

K.game(activity);
