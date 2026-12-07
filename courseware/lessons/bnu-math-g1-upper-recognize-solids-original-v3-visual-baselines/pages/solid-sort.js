K.ready({title:'把立体物推到同类样品旁', sub:'先看外形是哪一类，再把物品推给同类样品。'});
const item = (x,y,token,group) => ({x,y,token,group});
const dock = (x,y,sample,group) => ({x,y,sample,group});
const cue = {goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
const levels = [
  {map:['########','#......#','#....S.#','#......#','#......#','########'],
   items:[item(5,3,'cylinder-side','cylinder'),item(2,3,'sphere-jade','sphere')],
   docks:[dock(5,4,'cylinder-up','cylinder'),dock(2,4,'sphere-peach','sphere')],step:.28},
  {map:['########','#..S...#','#......#','#...#..#','#......#','########'],
   items:[item(2,2,'long-box','cuboid'),item(5,3,'cube-red','cube')],
   docks:[dock(2,4,'flat-box','cuboid'),dock(5,4,'cube-olive','cube')],step:.25},
  {map:['#########','#..S....#','#.....#.#','#.......#','#.......#','#########'],
   items:[item(2,2,'cube-olive','cube'),item(4,2,'cylinder-up','cylinder'),item(6,3,'sphere-peach','sphere')],
   docks:[dock(2,4,'cube-red','cube'),dock(4,4,'cylinder-side','cylinder'),dock(7,3,'sphere-jade','sphere')],step:.22},
];
const icons = {'long-box':'__IMG:long-box__','flat-box':'__IMG:flat-box__',
  'cube-olive':'__IMG:cube-olive__','cube-red':'__IMG:cube-red__',
  'cylinder-up':'__IMG:cylinder-up__','cylinder-side':'__IMG:cylinder-side__',
  'sphere-peach':'__IMG:sphere-peach__','sphere-jade':'__IMG:sphere-jade__'};
const activity=K.gameTemplates.sortingDepot({levels,art:{icons,backdrop:"__IMG:sort-backdrop__"},voiceLead:true,cues:levels.map(() => cue)});

function updateReadingRail(game, rows) {
  let rail = document.querySelector('.solid-reading-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'solid-reading-rail';
    rail.setAttribute('aria-hidden','true');
    rail.append(document.createElement('canvas'));
    document.body.append(rail);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth, height = window.innerHeight;
  rail.hidden = width > 640 || height > 360 || frame.width < 160 || game.state !== 'play';
  if (rail.hidden) return;
  const wires = rail.firstElementChild;
  if (wires.width !== width || wires.height !== height) {
    wires.width = width;
    wires.height = height;
  }
  const pen = wires.getContext('2d');
  pen.clearRect(0,0,width,height);
  pen.strokeStyle = '#526352';
  const active = new Set();
  const cardWidth=58, cardHeight=34, gap=6;
  for (const [row, values] of rows.entries()) {
    const ordered = [...values].sort((a,b) => a.x-b.x || a.y-b.y);
    const left = Math.round(frame.left+(frame.width-ordered.length*cardWidth-(ordered.length-1)*gap)/2);
    const y = row === 0 ? 2 : height-cardHeight-3;
    for (const [index, card] of ordered.entries()) {
      const id = 'solid-shape-rail-'+card.key;
      active.add(id);
      let im = document.getElementById(id);
      if (!im) {
        im=document.createElement('img');
        im.id=id;
        im.alt='';
        rail.append(im);
      }
      if (im.getAttribute('src') !== icons[card.token]) im.src=icons[card.token];
      const x = left+index*(cardWidth+gap);
      Object.assign(im.style,{left:x+'px',top:y+'px'});
      pen.beginPath();
      pen.moveTo(x+cardWidth/2,row===0 ? y+cardHeight : y);
      pen.lineTo(frame.left+card.x*frame.width/1280,frame.top+card.y*frame.height/720);
      pen.stroke();
    }
  }
  for (const image of rail.querySelectorAll('img')) if (!active.has(image.id)) image.remove();
}

const drawGame=activity.draw;
activity.draw=(game,canvas)=>{
  drawGame(game,canvas);
  const {w:world,level}=game.data;
  if (!world || !level) return;
  const columns=level.map[0].length;
  const position=(key,token,col,row)=>({key,token,x:world.ox+(col+.5)*world.s,y:world.oy+(row+.5)*world.s});
  const items=world.state.items.flatMap((cell,i)=>cell<0 ? [] :
    [position('item-'+i,level.items[i].token,cell%columns,Math.floor(cell/columns))]);
  const docks=level.docks.map(({sample,x,y},i)=>position('dock-'+i,sample,x,y));
  updateReadingRail(game,[items,docks]);
};
K.game(activity);
