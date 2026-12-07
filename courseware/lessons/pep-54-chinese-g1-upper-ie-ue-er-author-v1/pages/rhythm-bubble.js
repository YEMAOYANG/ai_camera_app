K.ready({"title": "听声音找到图片和音卡", "sub": "听老师的目标，再用箭头找到或合成对应的图卡。"});

const activity = K.gameTemplates.wordBubbles({
  "levels": [
    {
      "rounds": [
        {
          "target": "earphones",
          "cards": [
            "earphones",
            "moon"
          ]
        },
        {
          "target": "moon",
          "cards": [
            "earphones",
            "moon"
          ]
        }
      ],
      "drift": 15,
      "pace": 0.6,
      "tolerance": 62
    },
    {
      "rounds": [
        {
          "target": "plum",
          "cards": [
            "plum",
            "snow",
            "night"
          ]
        },
        {
          "target": "snow",
          "cards": [
            "plum",
            "snow",
            "night"
          ]
        }
      ],
      "drift": 31,
      "pace": 1.0,
      "tolerance": 56
    },
    {
      "rounds": [
        {
          "target": "night",
          "cards": [
            "night",
            "moon",
            "snow"
          ]
        },
        {
          "target": "stream",
          "cards": [
            "school-road",
            "stream",
            "moon"
          ]
        },
        {
          "target": "school-road",
          "cards": [
            "stream",
            "moon",
            "school-road"
          ]
        }
      ],
      "drift": 47,
      "pace": 1.4,
      "tolerance": 50
    }
  ],
  "art": {
    "backdrop": "__IMG:bubble-coast__",
    "icons": {
      "moon": "__IMG:moon__",
      "earphones": "__IMG:earphones__",
      "plum": "__IMG:plum__",
      "snow": "__IMG:snow__",
      "night": "__IMG:night__",
      "stream": "__IMG:stream__",
      "school-road": "__IMG:school-road__"
    }
  },
  "cues": [
    {
      "goal": "earphones",
      "steps": [
        "earphones",
        "moon"
      ],
      "hint": "listen-hint",
      "hint2": "listen-help",
      "praise": "listen-praise"
    },
    {
      "goal": "plum",
      "steps": [
        "plum",
        "snow"
      ],
      "hint": "listen-hint",
      "hint2": "listen-help",
      "praise": "listen-praise"
    },
    {
      "goal": "night",
      "steps": [
        "night",
        "stream",
        "school-road"
      ],
      "hint": "listen-hint",
      "hint2": "listen-help",
      "praise": "listen-praise"
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": true,
  "doneText": "声音和图配好了。"
});

K.game(activity);
