K.ready({title:"听清音节，再动手",sub:"看一看示范，再试一试。",img:"__IMG:river-word-scene__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:river-visit__",
    "frames": [
      "__IMG:river-boat__",
      "__IMG:river-boat-moving__"
    ],
    "sticker": "__IMG:sounds-sticker__",
    "icons": {
      "āo": "__IMG:symbol-1__",
      "ōu": "__IMG:symbol-5__",
      "óu": "__IMG:symbol-6__",
      "iú": "__IMG:symbol-10__",
      "áo": "__IMG:symbol-2__",
      "ǎo": "__IMG:symbol-3__",
      "ǒu": "__IMG:symbol-7__",
      "iǔ": "__IMG:symbol-11__",
      "ào": "__IMG:symbol-4__",
      "iù": "__IMG:symbol-12__",
      "òu": "__IMG:symbol-8__",
      "iū": "__IMG:symbol-9__"
    }
  },
  "levels": [
    {
      "rounds": [
        {
          "target": "āo",
          "cards": [
            "āo",
            "ōu"
          ]
        },
        {
          "target": "ōu",
          "cards": [
            "āo",
            "ōu"
          ]
        }
      ],
      "drift": 11,
      "pace": 0.64,
      "tolerance": 61,
      "hints": [
        "听完再动。",
        "看小船有没有对准卡片下方。"
      ]
    },
    {
      "rounds": [
        {
          "target": "iú",
          "cards": [
            "óu",
            "iú",
            "áo"
          ]
        },
        {
          "target": "ǎo",
          "cards": [
            "ǎo",
            "ǒu",
            "iǔ"
          ]
        },
        {
          "target": "ǒu",
          "cards": [
            "iǔ",
            "ǎo",
            "ǒu"
          ]
        }
      ],
      "drift": 25,
      "pace": 0.9,
      "tolerance": 54,
      "hints": [
        "听完再动。",
        "看小船有没有对准卡片下方。"
      ]
    },
    {
      "rounds": [
        {
          "target": "iù",
          "cards": [
            "ào",
            "iù",
            "òu"
          ]
        },
        {
          "target": "ào",
          "cards": [
            "āo",
            "ǎo",
            "ào"
          ]
        },
        {
          "target": "óu",
          "cards": [
            "iū",
            "óu",
            "òu"
          ]
        },
        {
          "target": "iǔ",
          "cards": [
            "ǒu",
            "iǔ",
            "iù"
          ]
        }
      ],
      "drift": 40,
      "pace": 1.17,
      "tolerance": 48,
      "hints": [
        "听完再动。",
        "看小船有没有对准卡片下方。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "verified-rime-ao1-wav",
      "steps": [
        "verified-rime-ao1-wav",
        "verified-rime-ou1-wav"
      ],
      "hint": "hear-hint",
      "hint2": "aim-hint",
      "praise": "sound-praise"
    },
    {
      "goal": "verified-rime-iu2-wav",
      "steps": [
        "verified-rime-iu2-wav",
        "verified-rime-ao3-wav",
        "verified-rime-ou3-wav"
      ],
      "hint": "hear-hint",
      "hint2": "aim-hint",
      "praise": "sound-praise"
    },
    {
      "goal": "verified-rime-iu4-wav",
      "steps": [
        "verified-rime-iu4-wav",
        "verified-rime-ao4-wav",
        "verified-rime-ou2-wav",
        "verified-rime-iu3-wav"
      ],
      "hint": "hear-hint",
      "hint2": "aim-hint",
      "praise": "sound-praise"
    }
  ]
};
K.game(K.gameTemplates.wordBubbles(config));
