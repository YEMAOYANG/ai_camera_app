// The route remains the approved v1 mechanic. Only already collected cards
// become a public written number; resetting the game empties both cells.
function rwTakenCards(game) {
  const world=game.data?.w, level=game.data?.level;
  if(!world||!level||!Number.isInteger(world.i))return [];
  const cards=[];
  for(let i=0;i<Math.min(2,Math.max(0,world.i));i++)cards.push(level.route[i]);
  return cards;
}
function rwMazeNeighbor(game) {
  const world=game.data?.w;if(!world?.map)return null;
  const direction={right:[1,0],left:[-1,0],up:[0,-1],down:[0,1]}[world.dir]??[0,0];
  const standing=world.map[world.y]?.[world.x];
  const ahead=world.map[world.y+direction[1]]?.[world.x+direction[0]];
  return /^\d$/.test(standing??'')?standing:/^\d$/.test(ahead??'')?ahead:null;
}
function rwOverlaysClear(root) {
  return ['ready','finish','gcard'].every(id=>{
    const node=root.getElementById(id);return !node||node.classList.contains('gone');
  });
}
function rwMazeBoxes(board,width,height,utilityRight) {
  if(board.width/1280<.36){
    const side=Math.min(60,board.left-utilityRight-7),head=Math.min(38,board.top-4);
    if(side<32||head<22)return null;
    return {quantity:{left:utilityRight+3,top:3,width:side,height:Math.min(110,height-70)},
      nearby:{left:utilityRight+3,top:height-63,width:side,height:56},
      places:{left:board.left,top:2,width:board.width,height:head}};
  }
  const scale=board.width/1280;
  return {quantity:{left:board.left+30*scale,top:board.top+160*scale,width:220*scale,height:250*scale},
    nearby:{left:board.left+30*scale,top:board.top+440*scale,width:220*scale,height:100*scale},
    places:{left:board.left+30*scale,top:board.top+70*scale,width:220*scale,height:70*scale}};
}
const rwMazeLevels=[
  {number:30,map:['########','#S3....#','#.#.#0.#','#....E.#','########'],route:['3','0'],step:.35},
  {number:72,map:['#########','#7....2.#','#.#.#.#.#','#...S...#','#.....E.#','#########'],route:['7','2'],step:.29},
  {number:27,map:['#########','#2....7.#','#.#...#.#','#...S...#','#..E....#','#########'],route:['2','7'],step:.26},
  {number:58,map:['##########','#5..+...8#','#.#.#.#..#','#...S....#','#.....E..#','##########'],route:['5','8'],step:.23},
  {number:85,map:['##########','#8..+...5#','#.#...#..#','#...S....#','#E..+....#','##########'],route:['8','5'],step:.22},
].map(level=>({...level,listenOnly:true,hints:['先核对数卡的位置，再试着走到拱门。','看亮起的那张卡，它要填当前空着的数位。']}));
const rwCounterPictures={30:'__IMG:counter-30__',72:'__IMG:counter-72__',27:'__IMG:counter-27__',58:'__IMG:counter-58__',85:'__IMG:counter-85__'};
const rwDigitPictures={};
for(const [digit,url] of [['0','__IMG:digit-0__'],['1','__IMG:digit-1__'],['2','__IMG:digit-2__'],['3','__IMG:digit-3__'],['4','__IMG:digit-4__'],['5','__IMG:digit-5__'],['6','__IMG:digit-6__'],['7','__IMG:digit-7__'],['8','__IMG:digit-8__'],['9','__IMG:digit-9__']])rwDigitPictures[digit]=url;
const title='按数位取数卡';
K.ready({title,sub:'先取十位，再取个位；两格齐了才到拱门。'});
const options=K.gameTemplates.bubbleMaze({title,doneText:'取到的两张卡和珠图对上了。',voiceLead:true,stepVoiceLead:true,
  art:{backdrop:'__IMG:maze-garden__',sticker:'__IMG:postal-rosette__',frames:['__IMG:maze-car__','__IMG:maze-car__'],icons:rwDigitPictures},
  levels:rwMazeLevels,cues:rwMazeLevels.map(level=>({goal:'maze-'+level.number+'-tens',steps:['maze-'+level.number+'-tens','maze-'+level.number+'-ones','maze-exit'],hint:'maze-hint',hint2:'maze-help',praise:'maze-praise'}))});
const rwQuantity=document.getElementById('maze-quantity'),rwPlaces=document.getElementById('maze-place-board'),rwNearCard=document.getElementById('maze-nearby');
// These coordinates are physical iframe pixels. The game's logical #play
// is transformed, so its descendants cannot be the fixed-position container.
document.body.append(rwQuantity,rwPlaces,rwNearCard);
const rwCells=[...rwPlaces.querySelectorAll('b')];
const rwOriginalTop=options.drawTop;
const rwArch=new Image();rwArch.src='__IMG:postal-arch__';
options.drawTop=(game,context)=>{
  rwOriginalTop?.(game,context);
  const world=game.data?.w;
  if(world&&rwArch.complete&&rwArch.naturalWidth){
    const row=world.map.findIndex(row=>row.includes('E'));
    if(row>=0){const col=world.map[row].indexOf('E');context.drawImage(rwArch,world.ox+col*67+6,world.oy+row*67+4,55,59);}
  }
  const board=K.stage().getBoundingClientRect();
  const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(node=>node.getBoundingClientRect()).filter(r=>r.width>0&&r.right<board.left);
  const right=utilities.length?Math.max(...utilities.map(r=>r.right)):58;
  const boxes=rwMazeBoxes(board,innerWidth,innerHeight,right);
  const active=!!boxes&&!!game.data?.level&&rwOverlaysClear(document);
  const nearby=rwMazeNeighbor(game);rwPlaces.hidden=!active;
  const url=game.data?.level?rwCounterPictures[game.data.level.number]:null;
  if(url&&rwQuantity.getAttribute('src')!==url)rwQuantity.src=url;
  if(nearby!==null&&rwNearCard.getAttribute('src')!==rwDigitPictures[nearby])rwNearCard.src=rwDigitPictures[nearby];
  rwQuantity.hidden=!active||!rwQuantity.complete||!rwQuantity.naturalWidth;
  rwNearCard.hidden=!active||nearby===null||!rwNearCard.complete||!rwNearCard.naturalWidth;
  if(!active)return;
  for(const [node,box] of [[rwQuantity,boxes.quantity],[rwPlaces,boxes.places],[rwNearCard,boxes.nearby]])Object.assign(node.style,Object.fromEntries(Object.entries(box).map(([key,value])=>[key,value+'px'])));
  const cards=rwTakenCards(game);rwCells.forEach((cell,index)=>{cell.textContent=cards[index]??'';});
};
K.game(options);
K.$('button[data-arc-input="right"]').id='maze-right';
