const levels = [
  {
    "rounds": [
      {
        "target": "seven",
        "cards": [
          "seven",
          "nine"
        ]
      },
      {
        "target": "nine",
        "cards": [
          "seven",
          "nine"
        ]
      }
    ],
    "drift": 14,
    "pace": 0.62,
    "tolerance": 62
  },
  {
    "rounds": [
      {
        "target": "eight-half",
        "cards": [
          "five-half",
          "eight-half",
          "five"
        ]
      },
      {
        "target": "five-half",
        "cards": [
          "eight-half",
          "five",
          "five-half"
        ]
      }
    ],
    "drift": 26,
    "pace": 0.86,
    "tolerance": 56
  },
  {
    "rounds": [
      {
        "target": "eleven-half",
        "cards": [
          "five-half",
          "eleven-half",
          "nine"
        ]
      },
      {
        "target": "five",
        "cards": [
          "five",
          "five-half",
          "eight-half"
        ]
      },
      {
        "target": "eight-half",
        "cards": [
          "nine",
          "five-half",
          "eight-half"
        ]
      }
    ],
    "drift": 41,
    "pace": 1.12,
    "tolerance": 51
  }
];
const icons = {
  seven:'__IMG:seven__',nine:'__IMG:nine__',five:'__IMG:five__',
  'five-half':'__IMG:five-half__','eight-half':'__IMG:eight-half__','eleven-half':'__IMG:eleven-half__'
};
const art = {icons, backdrop:'__IMG:pond__', frames:['__IMG:boat__','__IMG:boat-active__']};
const cues = levels.map(({rounds}) => ({
  goal:rounds[0].target, steps:rounds.map(({target}) => target),
  hint:'hint', hint2:'retry', praise:'praise'
}));
K.ready({title:'吹泡泡找钟面',sub:'先听时刻，再移动小艇，瞄准钟面吹泡泡。'});
K.game(K.gameTemplates.wordBubbles({levels,art,cues,voiceLead:true,stepVoiceLead:true}));
