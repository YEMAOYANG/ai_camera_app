const config = {
  title: '把同家的字母运回站',
  sub: '看字身和没变的点，从卡片背后推。',
  voiceLead: true,
  art: {
    backdrop: '__IMG:game-backdrop__',
    sticker: '__IMG:game-sticker__',
    frames: ['__IMG:rover-neutral__', '__IMG:rover-move__'],
    icons: {
      u: '__IMG:g-u__', i: '__IMG:g-i__', umlaut: '__IMG:g-umlaut__',
      u2: '__IMG:g-u2__', u3: '__IMG:g-u3__', u4: '__IMG:g-u4__',
      umlaut2: '__IMG:g-umlaut2__', umlaut3: '__IMG:g-umlaut3__',
      umlaut4: '__IMG:g-umlaut4__', i2: '__IMG:g-i2__',
    },
  },
  levels: [
    {
      map: ['########', '#......#', '#.S....#', '#......#', '########'],
      step: 0.30,
      items: [
        {x:3,y:2,token:'u3',group:'u'}, {x:3,y:3,token:'umlaut3',group:'umlaut'},
      ],
      docks: [
        {x:5,y:2,sample:'u',group:'u'}, {x:5,y:3,sample:'umlaut',group:'umlaut'},
      ],
    },
    {
      map: ['#########', '#.......#', '#.......#', '#.S.....#', '#.......#', '#########'],
      step: 0.25,
      items: [
        {x:4,y:2,token:'umlaut2',group:'umlaut'}, {x:3,y:3,token:'i2',group:'i'},
        {x:4,y:4,token:'u2',group:'u'},
      ],
      docks: [
        {x:6,y:2,sample:'umlaut',group:'umlaut'}, {x:6,y:3,sample:'i',group:'i'},
        {x:7,y:4,sample:'u',group:'u'},
      ],
    },
    {
      map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
      step: 0.20,
      items: [
        {x:4,y:3,token:'u4',group:'u'}, {x:7,y:4,token:'u2',group:'u'},
        {x:4,y:2,token:'i2',group:'i'}, {x:4,y:5,token:'umlaut4',group:'umlaut'},
      ],
      docks: [
        {x:7,y:3,sample:'u',group:'u'}, {x:8,y:4,sample:'u',group:'u'},
        {x:8,y:2,sample:'i',group:'i'}, {x:7,y:5,sample:'umlaut',group:'umlaut'},
      ],
    },
  ],
};
config.cues = ['goal-one', 'goal-two', 'goal-three'].map(goal => ({
  goal, hint: 'sort-hint', hint2: 'sort-help', praise: 'sort-praise',
}));

K.ready({title: config.title, sub: config.sub});
K.game(K.gameTemplates.sortingDepot(config));
