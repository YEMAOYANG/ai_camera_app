K.ready({title:"听清再试",sub:"先看老师做一次。",img:"__IMG:field-scene__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "an",
          "cards": [
            "an",
            "en"
          ]
        },
        {
          "target": "en",
          "cards": [
            "an",
            "en"
          ]
        }
      ],
      "drift": 11,
      "pace": 0.65,
      "tolerance": 62,
      "hints": [
        "先听完录音。",
        "用船对准那张卡的下方。"
      ]
    },
    {
      "rounds": [
        {
          "target": "un",
          "cards": [
            "un",
            "ün",
            "in"
          ]
        },
        {
          "target": "ün",
          "cards": [
            "ün",
            "un",
            "en"
          ]
        },
        {
          "target": "in",
          "cards": [
            "in",
            "en",
            "an"
          ]
        }
      ],
      "drift": 25,
      "pace": 0.9,
      "tolerance": 55,
      "hints": [
        "先听完录音。",
        "用船对准那张卡的下方。"
      ]
    },
    {
      "rounds": [
        {
          "target": "yuan",
          "cards": [
            "yuan",
            "an",
            "yin"
          ]
        },
        {
          "target": "yin",
          "cards": [
            "in",
            "yin",
            "yun"
          ]
        },
        {
          "target": "yun",
          "cards": [
            "yun",
            "ün",
            "yin"
          ]
        },
        {
          "target": "en",
          "cards": [
            "an",
            "en",
            "un"
          ]
        }
      ],
      "drift": 38,
      "pace": 1.19,
      "tolerance": 48,
      "hints": [
        "先听完录音。",
        "用船对准那张卡的下方。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "verified-final-an-wav",
      "steps": [
        "verified-final-an-wav",
        "verified-final-en-wav"
      ],
      "hint": "listen-hint",
      "hint2": "aim-hint",
      "praise": "match-praise"
    },
    {
      "goal": "verified-final-un-wav",
      "steps": [
        "verified-final-un-wav",
        "verified-final-u-diaeresis-n-wav",
        "verified-final-in-wav"
      ],
      "hint": "listen-hint",
      "hint2": "aim-hint",
      "praise": "match-praise"
    },
    {
      "goal": "verified-whole-yuan-wav",
      "steps": [
        "verified-whole-yuan-wav",
        "verified-whole-yin-wav",
        "verified-whole-yun-wav",
        "verified-final-en-wav"
      ],
      "hint": "listen-hint",
      "hint2": "aim-hint",
      "praise": "match-praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:canal-background__",
    "frames": [
      "__IMG:canoe-rest__",
      "__IMG:canoe-moving__"
    ],
    "sticker": "__IMG:sticker__",
    "icons": {
      "an": "__IMG:symbol-1__",
      "en": "__IMG:symbol-2__",
      "in": "__IMG:symbol-3__",
      "un": "__IMG:symbol-4__",
      "ün": "__IMG:symbol-5__",
      "yuan": "__IMG:symbol-6__",
      "yin": "__IMG:symbol-7__",
      "yun": "__IMG:symbol-8__"
    }
  }
};
K.game(K.gameTemplates.wordBubbles(config));
