K.ready({"title": "给会滚的图吹泡泡"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "levels": [
    {
      "rounds": [
        {
          "target": "cylinder-side",
          "cards": [
            "cylinder-side",
            "cylinder-standing"
          ]
        },
        {
          "target": "sphere",
          "cards": [
            "cube",
            "sphere"
          ]
        }
      ],
      "drift": 10,
      "pace": 0.65,
      "tolerance": 62
    },
    {
      "rounds": [
        {
          "target": "cylinder-standing",
          "cards": [
            "sphere",
            "cylinder-standing"
          ]
        },
        {
          "target": "sphere",
          "cards": [
            "cuboid",
            "sphere"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.77,
      "tolerance": 57
    },
    {
      "rounds": [
        {
          "target": "cylinder-side",
          "cards": [
            "cube",
            "cylinder-standing",
            "cylinder-side"
          ]
        },
        {
          "target": "cylinder-standing",
          "cards": [
            "sphere",
            "cylinder-standing",
            "cylinder-side"
          ]
        }
      ],
      "drift": 26,
      "pace": 0.89,
      "tolerance": 53
    }
  ],
  "cues": [
    {
      "goal": "pick-1-1",
      "steps": [
        "pick-1-1",
        "pick-1-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "pick-2-1",
      "steps": [
        "pick-2-1",
        "pick-2-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "pick-3-1",
      "steps": [
        "pick-3-1",
        "pick-3-2"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "art": {
    "backdrop": "__IMG:river__",
    "sticker": "__IMG:badge__",
    "frames": [
      "__IMG:boat__",
      "__IMG:boat-fire__"
    ],
    "icons": {
      "cylinder-standing": "__IMG:object-cylinder__",
      "cylinder-side": "__IMG:object-cylinder-side__",
      "cube": "__IMG:object-cube__",
      "cuboid": "__IMG:object-cuboid__",
      "sphere": "__IMG:object-sphere__"
    }
  }
};
K.game(K.gameTemplates.wordBubbles(config));
