K.ready({title:"百变姿态找同类"});
const config = {
  "title": "百变姿态找同类",
  "sub": "看右边的立体图形，控制小蛇吃下同一种图形。",
  "doneText": "不管怎么摆，你都能认出同类图形啦",
  "voiceLead": true,
  "art": {
    "backdrop": "__IMG:game-snake-bg__",
    "sticker": "__IMG:game-sticker__",
    "frames": [
      "__IMG:snake-head__",
      "__IMG:snake-body__",
      "__IMG:snake-tail__"
    ],
    "icons": {
      "cuboid-flat": "__IMG:cuboid-flat__",
      "cuboid-tall": "__IMG:cuboid-tall__",
      "cuboid-thin": "__IMG:cuboid-thin__",
      "cylinder-tall": "__IMG:cylinder-tall__",
      "cylinder-lying": "__IMG:cylinder-lying__",
      "cylinder-wide": "__IMG:cylinder-wide__",
      "cube-green": "__IMG:cube-green__",
      "cube-amber": "__IMG:cube-amber__",
      "cube-blue": "__IMG:cube-blue__",
      "sphere-red": "__IMG:sphere-red__",
      "sphere-blue": "__IMG:sphere-blue__"
    }
  },
  "levels": [
    {
      "start": "cuboid-flat",
      "seconds": 0.76,
      "groups": {
        "cuboid-flat": "cuboid",
        "cuboid-tall": "cuboid",
        "cuboid-thin": "cuboid",
        "cylinder-tall": "cylinder",
        "cylinder-lying": "cylinder",
        "cylinder-wide": "cylinder",
        "cube-green": "cube",
        "cube-amber": "cube",
        "cube-blue": "cube",
        "sphere-red": "sphere",
        "sphere-blue": "sphere"
      },
      "walls": [],
      "rounds": [
        {
          "relation": "match",
          "foods": [
            [5, 3, "cuboid-tall"],
            [7, 4, "cylinder-tall"]
          ]
        },
        {
          "relation": "match",
          "foods": [
            [3, 2, "cuboid-thin"],
            [7, 2, "sphere-red"]
          ]
        }
      ],
      "hints": [
        "长方体不管是平放还是竖着立起来，都是长方体。",
        "看清楚是不是每个面平平的、长长方方的，再转弯过去。"
      ]
    },
    {
      "start": "cylinder-tall",
      "seconds": 0.62,
      "groups": {
        "cuboid-flat": "cuboid",
        "cuboid-tall": "cuboid",
        "cuboid-thin": "cuboid",
        "cylinder-tall": "cylinder",
        "cylinder-lying": "cylinder",
        "cylinder-wide": "cylinder",
        "cube-green": "cube",
        "cube-amber": "cube",
        "cube-blue": "cube",
        "sphere-red": "sphere",
        "sphere-blue": "sphere"
      },
      "walls": [
        [4, 2]
      ],
      "rounds": [
        {
          "relation": "match",
          "foods": [
            [6, 3, "cylinder-lying"],
            [2, 4, "sphere-blue"]
          ]
        },
        {
          "relation": "match",
          "foods": [
            [2, 2, "cylinder-wide"],
            [7, 3, "cuboid-flat"]
          ]
        }
      ],
      "hints": [
        "圆柱放倒了或者变矮变粗，上下依然是两个平平的圆面。",
        "绕开中间的挡板，找亮起来的圆柱图形。"
      ]
    },
    {
      "start": "cube-green",
      "seconds": 0.50,
      "groups": {
        "cuboid-flat": "cuboid",
        "cuboid-tall": "cuboid",
        "cuboid-thin": "cuboid",
        "cylinder-tall": "cylinder",
        "cylinder-lying": "cylinder",
        "cylinder-wide": "cylinder",
        "cube-green": "cube",
        "cube-amber": "cube",
        "cube-blue": "cube",
        "sphere-red": "sphere",
        "sphere-blue": "sphere"
      },
      "walls": [
        [4, 2],
        [6, 3]
      ],
      "rounds": [
        {
          "relation": "match",
          "foods": [
            [5, 2, "cube-amber"],
            [7, 4, "cuboid-flat"],
            [2, 3, "cylinder-lying"]
          ]
        },
        {
          "relation": "match",
          "foods": [
            [3, 1, "cube-blue"],
            [7, 2, "cuboid-tall"],
            [5, 4, "sphere-red"]
          ]
        }
      ],
      "hints": [
        "正方体六个面大小都一样，别和长长方方的长方体弄混。",
        "放慢一点，亮起来的就是方方正正的正方体。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "goal0",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal1",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "goal2",
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ]
};
K.game(K.gameTemplates.compareSnake(config));
