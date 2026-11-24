
// Read-only enlargements of pictures that this game already makes public.
function pencilCompactSpace(board, utilityRight, width, height) {
  if (!(width >= 420 && height >= 182 && board.width / 1280 < .36)) return null;
  const sideWidth=Math.min(58,board.left-utilityRight-4), headHeight=Math.min(40,board.top-4);
  if(sideWidth<30||headHeight<24)return null;
  return {side:{left:utilityRight,top:4,width:sideWidth,height:height-8},
    head:{left:board.left,top:2,width:board.width,height:headHeight}};
}
function pencilPictureRows(box,count) {
  const gap=3,height=(box.height-gap*(count-1))/count;
  return Array.from({length:count},(_,i)=>({left:box.left,top:box.top+i*(height+gap),width:box.width,height}));
}
function pencilPictureColumns(box,count) {
  const gap=3,width=(box.width-gap*(count-1))/count;
  return Array.from({length:count},(_,i)=>({left:box.left+i*(width+gap),top:box.top,width,height:box.height}));
}
function pencilUtilityRight(board) {
  const boxes=[...document.querySelectorAll('.arc-music,.arc-voice')].map(el=>el.getBoundingClientRect())
    .filter(r=>r.width>0&&r.height>0&&r.right<board.left);
  return boxes.length?Math.max(...boxes.map(r=>r.right))+4:62;
}
function pencilPicturesActive() {
  return ['ready','finish','gcard'].every(id=>{const node=document.getElementById(id);return !node||node.classList.contains('gone');});
}
function pencilPicture(id,alt) {
  const image=document.createElement('img');image.id=id;image.alt=alt;image.hidden=true;
  image.setAttribute('data-semantic-diagram','public-science-picture');
  Object.assign(image.style,{position:'fixed',boxSizing:'border-box',pointerEvents:'none',zIndex:'6',
    objectFit:'contain',padding:'2px',background:'#fff9e9',border:'1px solid #6b7656',borderRadius:'4px'});
  document.body.append(image);return image;
}
function pencilShowPicture(image,box,url,active,docked=false) {
  const visible=!!(active&&box&&url);
  const key=visible?[box.left,box.top,box.width,box.height,url,!!docked].join('|'):'hidden';
  if(image.__pencilPictureKey===key)return;image.__pencilPictureKey=key;
  image.hidden=!visible;if(image.hidden)return;
  if(image.getAttribute('src')!==url)image.setAttribute('src',url);
  Object.assign(image.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',
    borderColor:docked?'#3f8059':'#6b7656'});
  image.dataset.docked=String(docked);
}
function pencilMoveAnchor(id) {
  const marker=document.getElementById(id),parent=marker.parentElement,style=marker.getAttribute('style');
  return picture=>{
    if(picture&&!picture.hidden){
      const box=picture.getBoundingClientRect();if(marker.parentElement!==document.body)document.body.append(marker);
      Object.assign(marker.style,{position:'fixed',pointerEvents:'none',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
    }else if(marker.parentElement!==parent){
      parent.append(marker);if(style===null)marker.removeAttribute('style');else marker.setAttribute('style',style);
    }
  };
}

function pencilSortPictureModel(game) {
  const d=game.data;if(!d?.level||!d?.w?.state)return {parts:[],purposes:[]};
  const positions=d.w.state.items,cols=d.level.map[0].length;
  return {parts:d.level.items.map((item,index)=>({token:item.token,docked:positions[index]<0})),
    purposes:d.level.docks.map(dock=>({token:dock.sample,docked:positions.includes(-1-(dock.y*cols+dock.x))}))};
}
function pencilInstallSortPictures(options) {
  if(typeof document==='undefined')return;
  const art={
    'part-tall':'__IMG:part-tall__','use-tall':'__IMG:use-tall__',
    'part-low':'__IMG:part-low__','use-low':'__IMG:use-low__',
    'part-base':'__IMG:part-base__','use-base':'__IMG:use-base__',
    'part-divider':'__IMG:part-divider__','use-divider':'__IMG:use-divider__',
    'part-tray':'__IMG:part-tray__','use-tray':'__IMG:use-tray__',
  };
  const player=pencilPicture('pencil-sort-player','搬运小车');
  const parts=Array.from({length:4},(_,i)=>pencilPicture('pencil-sort-part-'+i,'本关部件放大图'));
  const purposes=Array.from({length:4},(_,i)=>pencilPicture('pencil-sort-purpose-'+i,'本关用途放大图'));
  const prior=options.drawTop;
  options.drawTop=(game,context)=>{
    prior?.(game,context);
    const board=K.stage().getBoundingClientRect(),space=pencilCompactSpace(board,pencilUtilityRight(board),innerWidth,innerHeight);
    const model=pencilSortPictureModel(game),active=!!space&&pencilPicturesActive()&&model.parts.length>0;
    const rows=space?pencilPictureRows(space.side,model.parts.length+1):[];
    const columns=space?pencilPictureColumns(space.head,model.purposes.length):[];
    pencilShowPicture(player,rows[0],'__IMG:parts-cart__',active);
    parts.forEach((picture,i)=>pencilShowPicture(picture,rows[i+1],art[model.parts[i]?.token],active,model.parts[i]?.docked));
    purposes.forEach((picture,i)=>pencilShowPicture(picture,columns[i],art[model.purposes[i]?.token],active,model.purposes[i]?.docked));
  };
}

const part = (token, group, x, y) => ({token, group, x, y});
const dock = (group, x, y) => ({group, x, y, sample: 'use-'+group});
const hints = ['再看这个部件。它是用来围住、托住，还是隔开？', '比一比亮起来的用途图，再把部件推过去。'];
const levels = [
  {
    map: ['########', '#......#', '#.S....#', '#......#', '########'],
    step: .31,
    items: [part('part-tall','tall',3,2), part('part-base','base',3,3)],
    docks: [dock('tall',5,2), dock('base',5,3)],
  },
  {
    map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'],
    step: .26,
    items: [part('part-divider','divider',4,2), part('part-tray','tray',4,4), part('part-low','low',3,3)],
    docks: [dock('divider',6,2), dock('tray',7,4), dock('low',6,3)],
  },
  {
    map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
    step: .22,
    items: [part('part-low','low',4,3), part('part-base','base',7,4),
      part('part-divider','divider',4,2), part('part-tray','tray',4,5)],
    docks: [dock('low',7,3), dock('base',8,4), dock('divider',8,2), dock('tray',7,5)],
  },
];
const title = '把部件送到用途图';
K.ready({title, sub:'认出部件的用途，再把它推到那张图。'});
const options = K.gameTemplates.sortingDepot({
  title, doneText:'每个部件都找到了能帮忙的地方。', voiceLead:true,
  art:{
    backdrop:'__IMG:sort-workbench__', sticker:'__IMG:green-mark__',
    frames:['__IMG:parts-cart__'],
    icons:{
      'part-tall':'__IMG:part-tall__', 'use-tall':'__IMG:use-tall__',
      'part-base':'__IMG:part-base__', 'use-base':'__IMG:use-base__',
      'part-divider':'__IMG:part-divider__', 'use-divider':'__IMG:use-divider__',
      'part-tray':'__IMG:part-tray__', 'use-tray':'__IMG:use-tray__',
      'part-low':'__IMG:part-low__', 'use-low':'__IMG:use-low__',
    },
  },
  levels:levels.map(level=>({...level,hints})),
  cues:['sort-first','sort-next','sort-mixed'].map(goal=>({goal,hint:'sort-hint',hint2:'sort-help',praise:'sort-praise'})),
});
pencilInstallSortPictures(options);
const game = K.game(options);
game.follow('#parts-first-dock', () => {
  const w=game.data.w;
  if(!w||game.level!==0)return null;
  const {x,y}=levels[0].docks[0];
  return {x:w.ox+x*w.s,y:w.oy+y*w.s,w:w.s,h:w.s};
});
