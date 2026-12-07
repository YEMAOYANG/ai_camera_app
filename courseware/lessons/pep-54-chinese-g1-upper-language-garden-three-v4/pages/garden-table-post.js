K.ready({title:"按课表送课卡",sub:"听老师说时间，再查表开车。",img:"__IMG:child-parent-reading__"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:daycourse-road__",
    "frames": [
      "__IMG:mail-car__",
      "__IMG:mail-car-moving__",
      "__IMG:road-cart__"
    ],
    "sticker": "__IMG:garden-sticker__",
    "icons": {
      "chinese-card": "__IMG:chinese-card__",
      "chinese-dock": "__IMG:chinese-dock__",
      "math-card": "__IMG:math-card__",
      "math-dock": "__IMG:math-dock__",
      "art-card": "__IMG:art-card__",
      "art-dock": "__IMG:art-dock__",
      "pe-card": "__IMG:pe-card__",
      "pe-dock": "__IMG:pe-dock__",
      "music-card": "__IMG:music-card__",
      "music-dock": "__IMG:music-dock__"
    }
  },
  "levels": [
    {
      "pickup": [
        [
          "math-card",
          2
        ],
        [
          "pe-card",
          4
        ],
        [
          "chinese-card",
          7
        ]
      ],
      "drop": [
        [
          "math-dock",
          7
        ],
        [
          "pe-dock",
          2
        ],
        [
          "chinese-dock",
          4
        ]
      ],
      "orders": [
        [
          "math-card",
          "math-dock"
        ],
        [
          "pe-card",
          "pe-dock"
        ]
      ],
      "lanes": [
        {
          "row": 2,
          "speed": 0.7,
          "spacing": 5.8,
          "phase": 1.1
        }
      ],
      "step": 0.36,
      "hints": [
        "先找星期列，再看节次。",
        "重听时间，想想课表上的那张图。"
      ]
    },
    {
      "pickup": [
        [
          "math-card",
          2
        ],
        [
          "art-card",
          4
        ],
        [
          "chinese-card",
          7
        ]
      ],
      "drop": [
        [
          "math-dock",
          7
        ],
        [
          "art-dock",
          2
        ],
        [
          "chinese-dock",
          4
        ]
      ],
      "orders": [
        [
          "math-card",
          "math-dock"
        ],
        [
          "art-card",
          "art-dock"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -0.8,
          "spacing": 5.2,
          "phase": 1.3
        },
        {
          "row": 3,
          "speed": 1.1,
          "spacing": 5.2,
          "phase": 1.7
        }
      ],
      "step": 0.29,
      "hints": [
        "先找星期列，再看节次。",
        "重听时间，想想课表上的那张图。"
      ]
    },
    {
      "pickup": [
        [
          "music-card",
          2
        ],
        [
          "math-card",
          4
        ],
        [
          "art-card",
          7
        ]
      ],
      "drop": [
        [
          "music-dock",
          7
        ],
        [
          "math-dock",
          2
        ],
        [
          "art-dock",
          4
        ]
      ],
      "orders": [
        [
          "music-card",
          "music-dock"
        ],
        [
          "math-card",
          "math-dock"
        ],
        [
          "art-card",
          "art-dock"
        ]
      ],
      "lanes": [
        {
          "row": 1,
          "speed": -1.25,
          "spacing": 4.9,
          "phase": 1.2
        },
        {
          "row": 2,
          "speed": 1.4,
          "spacing": 5,
          "phase": 2
        },
        {
          "row": 3,
          "speed": -1.2,
          "spacing": 5.1,
          "phase": 0.7
        }
      ],
      "step": 0.23,
      "hints": [
        "先找星期列，再看节次。",
        "重听时间，想想课表上的那张图。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "find-1-1",
      "steps": [
        "find-1-1",
        "send-to-same",
        "find-1-2",
        "send-to-same"
      ],
      "hint": "table-hint",
      "hint2": "table-help",
      "praise": "table-praise"
    },
    {
      "goal": "find-2-1",
      "steps": [
        "find-2-1",
        "send-to-same",
        "find-2-2",
        "send-to-same"
      ],
      "hint": "table-hint",
      "hint2": "table-help",
      "praise": "table-praise"
    },
    {
      "goal": "find-3-1",
      "steps": [
        "find-3-1",
        "send-to-same",
        "find-3-2",
        "send-to-same",
        "find-3-3",
        "send-to-same"
      ],
      "hint": "table-hint",
      "hint2": "table-help",
      "praise": "table-praise"
    }
  ],
  "doneText": "听清时间，查好课表，再送课程卡。"
};
const schedule = {
  "days": [
    "周一",
    "周二",
    "周三",
    "周四",
    "周五"
  ],
  "rows": [
    {
      "id": "am1",
      "label": "上午第一节",
      "subjects": [
        "chinese",
        "math",
        "art",
        "pe",
        "music"
      ]
    },
    {
      "id": "am2",
      "label": "上午第二节",
      "subjects": [
        "pe",
        "chinese",
        "math",
        "music",
        "art"
      ]
    },
    {
      "id": "pm1",
      "label": "下午第一节",
      "subjects": [
        "art",
        "music",
        "pe",
        "chinese",
        "math"
      ]
    }
  ],
  "subjects": {
    "chinese": "打开的书和铅笔",
    "math": "计数用具与数字卡",
    "art": "画笔和调色盘",
    "pe": "足球和跑步的小朋友",
    "music": "孩子敲手鼓"
  }
};
const anchor = document.getElementById('course-table');
const table = document.createElement('table');
function addHeading(row, label) {
  const cell = document.createElement('th');
  cell.textContent = label;
  row.append(cell);
}
const header = table.insertRow();
header.id = 'garden-schedule-weekday';
addHeading(header, '');
schedule.days.forEach(label => addHeading(header, label));
for (const period of schedule.rows) {
  const row = table.insertRow();
  row.id = 'garden-schedule-row-' + period.id;
  addHeading(row, period.label);
  for (const [column, subject] of period.subjects.entries()) {
    const cell = row.insertCell();
    const pictogram = document.createElement('img');
    pictogram.id = 'garden-schedule-' + period.id + '-' + (column + 1);
    pictogram.alt = schedule.subjects[subject];
    pictogram.src = config.art.icons[subject + '-card'];
    cell.appendChild(pictogram);
  }
}
anchor.appendChild(table);
const parent = anchor.parentNode;
const activity = K.gameTemplates.listenDelivery(config);
const drawStock = activity.draw;
activity.draw = function drawWithSchedule(game, context) {
  const compact = innerWidth >= 330 && innerWidth <= 550 && innerHeight >= 185 && innerHeight <= 270 && ['play','between'].includes(game.state);
  document.body.classList.toggle('garden-table-compact', compact);
  const host = compact ? document.body : parent;
  if (anchor.parentNode !== host) host.append(anchor);
  return drawStock(game, context);
};
K.game(activity);
