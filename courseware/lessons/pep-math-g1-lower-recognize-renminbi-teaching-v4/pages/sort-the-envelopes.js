const pictures = {
  n5j: '__IMG:depot-n5j__', c1j: '__IMG:depot-c1j__',
  n5y: '__IMG:depot-n5y__', c1y: '__IMG:depot-c1y__',
  c5f: '__IMG:depot-c5f__', c2f: '__IMG:depot-c2f__', c1f: '__IMG:depot-c1f__',
  n1j: '__IMG:depot-n1j__', c5j: '__IMG:depot-c5j__',
  n10y: '__IMG:depot-n10y__', n20y: '__IMG:depot-n20y__',
};

const moves = [
  {
    map: ['########', '#......#', '#S.....#', '#......#', '########'],
    step: .37,
    items: [{x:2, y:2, token:'n5j', group:'jiao'}, {x:5, y:3, token:'n5y', group:'yuan'}],
    docks: [{x:3, y:2, sample:'c1j', group:'jiao'}, {x:3, y:3, sample:'c1y', group:'yuan'}],
  },
  {
    map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'],
    step: .31,
    items: [{x:3, y:3, token:'n5y', group:'yuan'}, {x:3, y:4, token:'c5f', group:'fen'},
      {x:5, y:2, token:'n1j', group:'jiao'}],
    docks: [{x:6, y:3, sample:'n10y', group:'yuan'}, {x:6, y:4, sample:'c2f', group:'fen'},
      {x:5, y:1, sample:'c5j', group:'jiao'}],
  },
  {
    map: ['##########', '#........#', '#........#', '#.S.#....#', '#....#...#', '#........#', '##########'],
    step: .25,
    items: [{x:4, y:2, token:'n20y', group:'yuan'}, {x:8, y:3, token:'c5j', group:'jiao'},
      {x:3, y:5, token:'c2f', group:'fen'}, {x:2, y:1, token:'c1y', group:'yuan'}],
    docks: [{x:7, y:2, sample:'n10y', group:'yuan'}, {x:8, y:4, sample:'n1j', group:'jiao'},
      {x:7, y:5, sample:'c1f', group:'fen'}, {x:5, y:1, sample:'n5y', group:'yuan'}],
  },
];

const title = '给零钱送对地方';
K.ready({title, sub:'推着钱牌走，把单位相同的钱归在一起。'});
const sorting = K.gameTemplates.sortingDepot({
  title,
  voiceLead:true,
  doneText:'元、角、分，各归各的地方。',
  art:{backdrop:'__IMG:reading-fair-table__', sticker:'__IMG:book-badge__',
    frames:['__IMG:book-cart__', '__IMG:book-cart-moving__'], icons:pictures},
  levels:moves.map(level => ({...level,
    labels:{n5j:'5角', c1j:'1角', n5y:'5元', c1y:'1元', c5f:'5分', c2f:'2分', c1f:'1分',
      n1j:'1角', c5j:'5角', n10y:'10元', n20y:'20元'},
    hints:['先找图牌上的单位。', '站在钱牌背后，朝同单位的盒子推。'],
  })),
  cues:['sort-open', 'sort-three-units', 'sort-new-route'].map(goal => ({
    goal, hint:'sort-look-at-unit', hint2:'sort-find-the-back', praise:'sort-finished',
  })),
});
sorting.onState = (_game, next) => {
  if (next.demo === false) K.$$('.teach-hl', K.stage()).forEach(node => node.classList.remove('teach-hl'));
};
const game = K.game(sorting);

function cellBounds(frame, cell) {
  const board = frame.data.w;
  if (frame.level !== 0 || !board) return null;
  const edge = board.s * .9;
  return {x:board.ox + (cell.x + .5) * board.s - edge / 2,
    y:board.oy + (cell.y + .5) * board.s - edge / 2, w:edge, h:edge};
}

game.follow('#example-note', frame => cellBounds(frame, moves[0].items[0]));
game.follow('#example-envelope', frame => cellBounds(frame, moves[0].docks[0]));
