const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "rope-pair-long",
          "cards": [
            "rope-pair-short",
            "rope-pair-long"
          ]
        },
        {
          "target": "rope-pair-short",
          "cards": [
            "rope-pair-short",
            "rope-pair-long"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.7,
      "tolerance": 61
    },
    {
      "rounds": [
        {
          "target": "rope-pair-same",
          "cards": [
            "rope-pair-long",
            "rope-pair-same",
            "rope-pair-short"
          ]
        },
        {
          "target": "jump-pair-far",
          "cards": [
            "jump-pair-near",
            "jump-pair-far"
          ]
        },
        {
          "target": "jump-pair-near",
          "cards": [
            "jump-pair-far",
            "jump-pair-near"
          ]
        }
      ],
      "drift": 28,
      "pace": 0.97,
      "tolerance": 56
    },
    {
      "rounds": [
        {
          "target": "height-pair-tall",
          "cards": [
            "height-pair-short",
            "height-pair-tall"
          ]
        },
        {
          "target": "height-pair-short",
          "cards": [
            "height-pair-tall",
            "height-pair-short"
          ]
        },
        {
          "target": "rope-pair-long",
          "cards": [
            "rope-pair-short",
            "rope-pair-long",
            "rope-pair-same"
          ]
        }
      ],
      "drift": 44,
      "pace": 1.2,
      "tolerance": 50
    }
  ],
  "cues": [
    {
      "goal": "rope-long",
      "steps": [
        "rope-long",
        "rope-short"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "rope-same",
      "steps": [
        "rope-same",
        "jump-far",
        "jump-near"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "height-tall",
      "steps": [
        "height-tall",
        "height-short",
        "rope-long"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "frames": [
      "__IMG:bubbles-boat__"
    ],
    "sticker": "__IMG:play-sticker__",
    "backdrop": "__IMG:pond-background__",
    "icons": {
      "height-pair-short": "__IMG:height-pair-short__",
      "height-pair-tall": "__IMG:height-pair-tall__",
      "jump-pair-far": "__IMG:jump-pair-far__",
      "jump-pair-near": "__IMG:jump-pair-near__",
      "rope-pair-long": "__IMG:rope-pair-long__",
      "rope-pair-same": "__IMG:rope-pair-same__",
      "rope-pair-short": "__IMG:rope-pair-short__"
    }
  }
};
K.ready({title: "开船找合适的比较图"});
K.game(K.gameTemplates.wordBubbles(config));
