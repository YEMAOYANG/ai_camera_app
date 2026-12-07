K.ready({"title": "听线索找读书办法", "sub": "听线索，用左右箭头对准相符的图，再吹泡泡。"});

const activity = K.gameTemplates.wordBubbles({
  "levels": [
    {
      "rounds": [
        {
          "target": "read-together",
          "cards": [
            "read-together",
            "tell-friend"
          ]
        },
        {
          "target": "tell-friend",
          "cards": [
            "read-together",
            "tell-friend"
          ]
        }
      ],
      "drift": 16,
      "pace": 0.65,
      "tolerance": 62
    },
    {
      "rounds": [
        {
          "target": "reading-corner",
          "cards": [
            "reading-corner",
            "return-book",
            "read-together"
          ]
        },
        {
          "target": "return-book",
          "cards": [
            "reading-corner",
            "return-book",
            "tell-friend"
          ]
        }
      ],
      "drift": 32,
      "pace": 0.96,
      "tolerance": 56
    },
    {
      "rounds": [
        {
          "target": "echo-read",
          "cards": [
            "tell-friend",
            "take-turns",
            "echo-read"
          ]
        },
        {
          "target": "take-turns",
          "cards": [
            "take-turns",
            "echo-read",
            "ask-adult"
          ]
        },
        {
          "target": "ask-adult",
          "cards": [
            "echo-read",
            "ask-adult",
            "take-turns"
          ]
        }
      ],
      "drift": 48,
      "pace": 1.37,
      "tolerance": 49
    }
  ],
  "art": {
    "backdrop": "__IMG:reading-desk__",
    "frames": [
      "__IMG:book-rover__",
      "__IMG:book-rover-active__"
    ],
    "icons": {
      "read-together": "__IMG:read-together__",
      "tell-friend": "__IMG:tell-friend__",
      "reading-corner": "__IMG:reading-corner__",
      "return-book": "__IMG:return-book__",
      "echo-read": "__IMG:echo-read__",
      "take-turns": "__IMG:take-turns__",
      "ask-adult": "__IMG:ask-adult__"
    }
  },
  "cues": [
    {
      "goal": "read-together",
      "steps": [
        "read-together",
        "tell-friend"
      ],
      "hint": "find-clue",
      "hint2": "find-clue-again",
      "praise": "pick-yes"
    },
    {
      "goal": "reading-corner",
      "steps": [
        "reading-corner",
        "return-book"
      ],
      "hint": "find-clue",
      "hint2": "find-clue-again",
      "praise": "pick-yes"
    },
    {
      "goal": "echo-read",
      "steps": [
        "echo-read",
        "take-turns",
        "ask-adult"
      ],
      "hint": "find-clue",
      "hint2": "find-clue-again",
      "praise": "pick-yes"
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "听到的读书办法都找到图了。"
});

K.game(activity);
