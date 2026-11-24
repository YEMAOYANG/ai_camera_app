K.ready({ title: '试用结果找评价格', sub: '看发生的事，再把结果推到相应评价格。' });

const icons = {
  loose: '__IMG:unstable__',
  hidden: '__IMG:height__',
  extra: '__IMG:capacity__',
  mixed: '__IMG:organization__',
  stability: '__IMG:stable-dock__',
  height: '__IMG:height-dock__',
  capacity: '__IMG:capacity-dock__',
  organization: '__IMG:organization-dock__',
};
const item = (x, y, token, group) => ({ x, y, token, group });
const dock = (x, y, group) => ({ x, y, sample: group, group });
const map = [
  '#########',
  '#.......#',
  '#.S.....#',
  '#.......#',
  '#.......#',
  '#########',
];
const hints = ['看图里先发生什么，再推卡。', '试用现象要和评价格的小图对上。'];
const cue = goal => ({ goal, hint: 'sort-hint', hint2: 'sort-help', praise: 'sort-praise' });
K.game(K.gameTemplates.sortingDepot({
  voiceLead: true,
  doneText: '每条试用结果都送到了相应的评价格。',
  art: { backdrop: '__IMG:bench__', frames: ['__IMG:sort-cart__', '__IMG:sort-cart-push__'],
    sticker: '__IMG:notice-sticker__', icons },
  cues: ['sort-first', 'sort-second', 'sort-third'].map(cue),
  levels: [
    { map, step: .31, hints,
      items: [item(3, 2, 'hidden', 'height'), item(3, 4, 'loose', 'stability')],
      docks: [dock(6, 2, 'height'), dock(6, 4, 'stability')] },
    { map, step: .27, hints,
      items: [item(3, 2, 'extra', 'capacity'), item(3, 4, 'mixed', 'organization')],
      docks: [dock(7, 4, 'organization'), dock(7, 3, 'capacity')] },
    { map, step: .24, hints,
      items: [item(3, 2, 'loose', 'stability'), item(3, 3, 'hidden', 'height'),
        item(3, 4, 'mixed', 'organization')],
      docks: [dock(7, 2, 'stability'), dock(6, 3, 'height'), dock(7, 4, 'organization')] },
  ],
}));
