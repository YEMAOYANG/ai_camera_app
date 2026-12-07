K.ready({"title": "文具泡泡艇", "sub": "听名字，移动小艇，用泡泡碰实物图。", "img": "__IMG:opening-desk__"});

const activityConfig = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "icons": {
      "ruler": "__IMG:ruler__",
      "eraser": "__IMG:eraser__",
      "pencilcase": "__IMG:pencilcase__",
      "pencil": "__IMG:pencil__",
      "sharpener": "__IMG:sharpener__",
      "notebook": "__IMG:notebook__"
    }
  },
  "levels": [
    {
      "rounds": [
        {
          "target": "ruler",
          "cards": [
            "ruler",
            "eraser"
          ]
        },
        {
          "target": "eraser",
          "cards": [
            "ruler",
            "eraser"
          ]
        }
      ],
      "drift": 18,
      "pace": 0.65,
      "tolerance": 62,
      "hints": [
        "点喇叭，听清词尾。",
        "对准亮图，等泡泡发出去。"
      ]
    },
    {
      "rounds": [
        {
          "target": "notebook",
          "cards": [
            "pencilcase",
            "notebook",
            "sharpener"
          ]
        },
        {
          "target": "pencilcase",
          "cards": [
            "sharpener",
            "notebook",
            "pencilcase"
          ]
        }
      ],
      "drift": 37,
      "pace": 1,
      "tolerance": 55,
      "hints": [
        "点喇叭，听清词尾。",
        "对准亮图，等泡泡发出去。"
      ]
    },
    {
      "rounds": [
        {
          "target": "sharpener",
          "cards": [
            "pencil",
            "sharpener",
            "pencilcase"
          ]
        },
        {
          "target": "pencil",
          "cards": [
            "pencilcase",
            "sharpener",
            "pencil"
          ]
        },
        {
          "target": "pencilcase",
          "cards": [
            "pencilcase",
            "pencil",
            "sharpener"
          ]
        }
      ],
      "drift": 52,
      "pace": 1.5,
      "tolerance": 48,
      "hints": [
        "点喇叭，听清词尾。",
        "对准亮图，等泡泡发出去。"
      ]
    }
  ],
  "cues": [
    {
      "goal": "ruler",
      "steps": [
        "ruler",
        "eraser"
      ],
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-praise"
    },
    {
      "goal": "notebook",
      "steps": [
        "notebook",
        "pencilcase"
      ],
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-praise"
    },
    {
      "goal": "sharpener",
      "steps": [
        "sharpener",
        "pencil",
        "pencilcase"
      ],
      "hint": "bubble-hint",
      "hint2": "bubble-help",
      "praise": "bubble-praise"
    }
  ],
  "doneText": "听到工具的名字，泡泡找到了对应的实物。"
};

const activity = K.gameTemplates.wordBubbles(activityConfig);
const teachingImages = new Set(Object.values(activityConfig.art.icons).map(url => new URL(url, document.baseURI).href));
const drawActivity = activity.draw;

// Keep the template's real item positions. At the lowest viewport only
// increase the drawing of the already-registered lesson pictures.
activity.draw = function drawLargeTeachingPictures(game, context) {
  const canvasWidth = game.canvas.getBoundingClientRect().width;
  if (canvasWidth >= 340) return drawActivity(game, context);
  const scale = 1.97;
  const display = new Proxy(context, {
    get(target, key) {
      if (key === 'drawImage') return (picture, ...args) => {
        if (args.length === 4 && teachingImages.has(picture.src) && Math.max(args[2], args[3]) >= 33) {
          const [left, top, width, height] = args;
          target.drawImage(picture, left - width * (scale - 1) / 2,
            top - height * (scale - 1) / 2, width * scale, height * scale);
        } else target.drawImage(picture, ...args);
      };
      const value = target[key];
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, key, value) { target[key] = value; return true; }
  });
  return drawActivity(game, display);
};
K.game(activity);
