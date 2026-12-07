K.ready({title:"把泡泡送到声音卡",sub:"听准再吹泡泡。",img:"__IMG:child-parent-reading__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:quiet-pond__",
    "frames": [
      "__IMG:boat__",
      "__IMG:boat-row__"
    ],
    "sticker": "__IMG:garden-sticker__",
    "icons": {
      "z": "__IMG:letter-z__",
      "zh": "__IMG:letter-zh__",
      "c": "__IMG:letter-c__",
      "ch": "__IMG:letter-ch__",
      "s": "__IMG:letter-s__",
      "sh": "__IMG:letter-sh__"
    }
  },
  "levels": [
    {
      "rounds": [
        {
          "cards": [
            "z",
            "zh"
          ],
          "target": "zh"
        },
        {
          "cards": [
            "zh",
            "z"
          ],
          "target": "z"
        }
      ],
      "drift": 10,
      "pace": 0.65,
      "tolerance": 61,
      "hints": [
        "重新听同一个声音。",
        "从卡下方吹泡泡。"
      ]
    },
    {
      "rounds": [
        {
          "cards": [
            "c",
            "ch"
          ],
          "target": "c"
        },
        {
          "cards": [
            "sh",
            "s",
            "ch"
          ],
          "target": "sh"
        },
        {
          "cards": [
            "ch",
            "c",
            "zh"
          ],
          "target": "ch"
        }
      ],
      "drift": 25,
      "pace": 0.92,
      "tolerance": 54,
      "hints": [
        "重新听同一个声音。",
        "从卡下方吹泡泡。"
      ]
    },
    {
      "rounds": [
        {
          "cards": [
            "z",
            "zh",
            "s"
          ],
          "target": "z"
        },
        {
          "cards": [
            "c",
            "ch",
            "z"
          ],
          "target": "ch"
        },
        {
          "cards": [
            "s",
            "sh",
            "z"
          ],
          "target": "s"
        },
        {
          "cards": [
            "s",
            "sh",
            "ch"
          ],
          "target": "sh"
        }
      ],
      "drift": 42,
      "pace": 1.19,
      "tolerance": 47,
      "hints": [
        "重新听同一个声音。",
        "从卡下方吹泡泡。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "verified-initial-zh-wav",
      "steps": [
        "verified-initial-zh-wav",
        "verified-initial-z-wav"
      ],
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise"
    },
    {
      "goal": "verified-initial-c-wav",
      "steps": [
        "verified-initial-c-wav",
        "verified-initial-sh-wav",
        "verified-initial-ch-wav"
      ],
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise"
    },
    {
      "goal": "verified-initial-z-wav",
      "steps": [
        "verified-initial-z-wav",
        "verified-initial-ch-wav",
        "verified-initial-s-wav",
        "verified-initial-sh-wav"
      ],
      "hint": "sound-hint",
      "hint2": "sound-help",
      "praise": "sound-praise"
    }
  ]
};
K.game(K.gameTemplates.wordBubbles(config));
