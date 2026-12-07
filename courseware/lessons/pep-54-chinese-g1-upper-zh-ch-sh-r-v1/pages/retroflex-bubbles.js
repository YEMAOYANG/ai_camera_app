K.ready({"title": "听准声音，瞄准卡片", "sub": "录音播完后再开小船。", "img": "__IMG:study-three-scenes__"});
const config = {
  "art": {
    "backdrop": "__IMG:drift-park__",
    "frames": [
      "__IMG:raft__",
      "__IMG:raft-row__"
    ],
    "sticker": "__IMG:learning-sticker__",
    "icons": {
      "zh": "__IMG:glyph-1__",
      "ch": "__IMG:glyph-2__",
      "sh": "__IMG:glyph-3__",
      "r": "__IMG:glyph-4__",
      "zhi": "__IMG:glyph-5__",
      "chi": "__IMG:glyph-6__",
      "shi": "__IMG:glyph-7__",
      "ri": "__IMG:glyph-8__"
    }
  },
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "cards": [
            "zh",
            "zhi"
          ],
          "target": "zh"
        },
        {
          "cards": [
            "zhi",
            "zh"
          ],
          "target": "zhi"
        }
      ],
      "drift": 10,
      "pace": 0.65,
      "tolerance": 61,
      "hints": [
        "先重听，再找相配的卡片。",
        "看清小船与卡片之间的位置。"
      ]
    },
    {
      "rounds": [
        {
          "cards": [
            "chi",
            "ch"
          ],
          "target": "ch"
        },
        {
          "cards": [
            "shi",
            "sh",
            "ri"
          ],
          "target": "shi"
        },
        {
          "cards": [
            "ri",
            "r",
            "sh"
          ],
          "target": "r"
        }
      ],
      "drift": 25,
      "pace": 0.94,
      "tolerance": 55,
      "hints": [
        "先重听，再找相配的卡片。",
        "看清小船与卡片之间的位置。"
      ]
    },
    {
      "rounds": [
        {
          "cards": [
            "shi",
            "sh",
            "r"
          ],
          "target": "sh"
        },
        {
          "cards": [
            "zhi",
            "ri",
            "r"
          ],
          "target": "ri"
        },
        {
          "cards": [
            "sh",
            "ch",
            "chi"
          ],
          "target": "chi"
        },
        {
          "cards": [
            "zh",
            "zhi",
            "ch"
          ],
          "target": "zh"
        }
      ],
      "drift": 42,
      "pace": 1.18,
      "tolerance": 46,
      "hints": [
        "先重听，再找相配的卡片。",
        "看清小船与卡片之间的位置。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "initial-zh-verified-wav",
      "steps": [
        "initial-zh-verified-wav",
        "whole-zhi-verified-wav"
      ],
      "hint": "listen-hint",
      "hint2": "steer-hint",
      "praise": "sound-praise"
    },
    {
      "goal": "initial-ch-verified-wav",
      "steps": [
        "initial-ch-verified-wav",
        "whole-shi-verified-wav",
        "initial-r-verified-wav"
      ],
      "hint": "listen-hint",
      "hint2": "steer-hint",
      "praise": "sound-praise"
    },
    {
      "goal": "initial-sh-verified-wav",
      "steps": [
        "initial-sh-verified-wav",
        "whole-ri-verified-wav",
        "whole-chi-verified-wav",
        "initial-zh-verified-wav"
      ],
      "hint": "listen-hint",
      "hint2": "steer-hint",
      "praise": "sound-praise"
    }
  ]
};
K.game(K.gameTemplates.wordBubbles(config));
