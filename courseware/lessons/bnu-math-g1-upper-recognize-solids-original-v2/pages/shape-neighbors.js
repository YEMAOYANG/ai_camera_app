K.ready({title:'找整体外形相同的一类',sub:'看参照物的整个立体形状，再转向同类物。'});
const groups = {'long-box':'cuboid','flat-box':'cuboid','cube-olive':'cube','cube-red':'cube',
  'cylinder-up':'cylinder','cylinder-side':'cylinder','sphere-peach':'sphere','sphere-jade':'sphere'};
const icons = {'long-box':'__IMG:long-box__','flat-box':'__IMG:flat-box__',
  'cube-olive':'__IMG:cube-olive__','cube-red':'__IMG:cube-red__',
  'cylinder-up':'__IMG:cylinder-up__','cylinder-side':'__IMG:cylinder-side__',
  'sphere-peach':'__IMG:sphere-peach__','sphere-jade':'__IMG:sphere-jade__'};
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
const hints=['看整个立体的形状。','先回安全起点，再比一比平面和曲面。'];
const match = foods => ({relation:'match',foods});
const levels = [
  {start:'cylinder-up',seconds:.88,rounds:[match([[5,3,'cylinder-side'],[2,2,'sphere-jade'],[7,2,'long-box']])]},
  {start:'cube-olive',seconds:.83,rounds:[match([[5,3,'cube-red'],[3,2,'flat-box'],[8,3,'cylinder-side']])]},
  {start:'sphere-jade',seconds:.79,rounds:[match([[5,3,'sphere-peach'],[2,2,'cube-olive']]),match([[5,2,'sphere-jade'],[8,3,'cylinder-up']])]},
].map(level=>({...level,groups,hints}));
const activity=K.gameTemplates.compareSnake({levels,art:{icons,backdrop:"__IMG:snake-backdrop__"},voiceLead:true,cues:levels.map(() => cue),
  doneText:'选到的东西和参照是同一类立体图形。'});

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
  const {w:world}=game.data;
  if (!world) return;
  const active=world.model.rounds[world.round];
  const food=[...(active?.foods ?? [])].map(([cell,token])=>({
    key:'cell-'+cell,token,x:194+(cell%10+.5)*80,y:96+(Math.floor(cell/10)+.5)*80
  }));
  updateReadingRail(game,[food,[{key:'reference',token:world.ref,x:1127,y:277}]]);
};
K.game(activity);
