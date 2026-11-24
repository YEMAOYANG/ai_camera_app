K.ready({title:'把余下的灯配到一起',sub:'看从十格里送走九盏后还剩多少，再移动落块。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:fourteen-before__';},{once:true});

const sources={
  'n-11':'__IMG:tile-state-11__','n-12':'__IMG:tile-state-12__','n-13':'__IMG:tile-state-13__',
  'n-14':'__IMG:tile-state-14__','n-15':'__IMG:tile-state-15__',
  'r-2':'__IMG:tile-left-2__','r-3':'__IMG:tile-left-3__','r-4':'__IMG:tile-left-4__',
  'r-5':'__IMG:tile-left-5__','r-6':'__IMG:tile-left-6__',
};
const views=Object.fromEntries(Object.entries(sources).map(([key,src])=>{
  const image=new Image();image.src=src;return [key,image];
}));
const remainder=key=>'r-'+(Number(key.slice(2))-9);
const pairs=Object.keys(sources).filter(key=>key.startsWith('n-')).map(key=>[key,remainder(key)]);
const hints=['划掉的已经送走，不用再数进去。','十格留着的一盏，要和外面的散灯合着数。'];
const cue={hint:'tiles-hint',hint2:'tiles-help',praise:'tiles-praise'};
const options=K.gameTemplates.fallingTiles({
  art:{backdrop:'__IMG:lantern-workbench__',sticker:'__IMG:paper-spark__',icons:sources},
  voiceLead:true,cues:[{...cue,goal:'tiles-first'},{...cue,goal:'tiles-second'},{...cue,goal:'tiles-third'}],
  levels:[
    {bottom:['r-2',null,null,'r-4',null,null],pieces:['n-11','n-13'],interval:2.4,pairs,hints,symbol:'−9'},
    {bottom:[null,'r-6',null,'r-3',null,null],pieces:['n-12','n-15'],interval:2.1,pairs,hints,symbol:'−9'},
    {bottom:['r-5',null,'r-2',null,'r-6',null],pieces:['n-15','n-14','n-11'],interval:1.78,pairs,hints,symbol:'−9'},
  ],doneText:'同量图都配好啦！',
});
function panel(context,key,x,y,width,height){
  const image=views[key];
  if(!image?.complete||!image.naturalWidth)return;
  context.fillStyle='#2e5343';
  K.draw.rr(context,x,y,width,height,14);context.fill();
  const scale=Math.min((width-12)/image.naturalWidth,(height-12)/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}
options.drawTop=(game,context)=>{
  const {level,progress}=game.data;
  if(!level)return;
  if(!game.auto||game.state==='play')panel(context,level.pieces[progress],45,222,169,156);
  if(progress)panel(context,remainder(level.pieces[progress-1]),1078,419,157,142);
};
// Enlarge the currently public pictures outside the scaled world. A result
// comes from an observed board removal, never from calculating the right pair.
function fallingLampView(game, previous, teacherColumn=null){
  const {w,level,progress=0}=game.data||{};
  if(!w||!level)return {active:null,neighbor:null,result:null,history:null};
  const counts={};
  for(const row of w.board)for(const key of row)if(key!==null)counts[key]=(counts[key]||0)+1;
  const same=previous?.world===w;
  let pair=same?previous.pair:null;
  if(same&&progress===previous.progress+1&&w.i===previous.index+1){
    const removed=Object.keys(previous.counts).filter(key=>
      previous.counts[key]-(counts[key]||0)===1&&key.startsWith('r-'));
    if(removed.length===1)pair={question:previous.active,result:removed[0]};
  }
  const finishing=pair&&((game.auto&&game.state==='between')||w.delay>0);
  const active=finishing?pair.question:level.pieces[w.i]||null;
  const column=game.auto&&Number.isInteger(teacherColumn)?teacherColumn:w.x;
  const candidates=[];
  w.board.forEach((row,y)=>row.forEach((key,x)=>{
    if(typeof key==='string'&&key.startsWith('r-'))candidates.push({key,x,y});
  }));
  candidates.sort((a,b)=>Math.abs(a.x-column)-Math.abs(b.x-column)||b.y-a.y||a.x-b.x);
  const selected=finishing?null:candidates[0]||null;
  return {active,neighbor:selected?.key||null,result:pair?.result||null,selected,
    history:{world:w,counts,index:w.i,progress,active:level.pieces[w.i]||null,pair}};
}
function installFallingLampForeground(options){
  if(typeof document==='undefined'||!document.body)return;
  const style=document.createElement('style');
  style.textContent='body > .lamp-picture-view{position:fixed;box-sizing:border-box;z-index:6;pointer-events:none;'+
    'background:#fff2d5;border:2px solid #365f4b;border-radius:7px}'+
    'body > .lamp-picture-view[hidden]{display:none!important}'+
    'body > .lamp-picture-anchor{position:fixed;z-index:7;pointer-events:none}';
  document.head.append(style);
  function make(id){
    const canvas=document.createElement('canvas');canvas.width=192;canvas.height=180;
    canvas.id=id;canvas.className='lamp-picture-view';canvas.setAttribute('role','img');
    canvas.setAttribute('data-registered-picture-view','lamp-quantity');canvas.hidden=true;
    Object.assign(canvas.style,{width:'96px',height:'90px'});document.body.append(canvas);return canvas;
  }
  const active=make('lamp-active-public'),neighbor=make('lamp-neighbor-public'),result=make('lamp-paired-public');
  neighbor.style.borderColor='#2c7085';
  function anchor(id){
    const element=K.$('#'+id),parent=element.parentElement,css=element.getAttribute('style');
    return canvas=>{
      if(canvas&&!canvas.hidden){
        const r=canvas.getBoundingClientRect();if(element.parentElement!==document.body)document.body.append(element);
        element.classList.add('lamp-picture-anchor');Object.assign(element.style,{left:r.left+'px',top:r.top+'px',
          width:r.width+'px',height:r.height+'px',transform:'none'});
      }else if(element.parentElement!==parent){
        parent.append(element);element.classList.remove('lamp-picture-anchor');
        if(css===null)element.removeAttribute('style');else element.setAttribute('style',css);
      }
    };
  }
  const moveActive=anchor('ten-tray-view'),moveNeighbor=anchor('first-remainder-base'),moveResult=anchor('remainder-proof');
  function paint(canvas,key,label){
    const image=views[key];if(!image?.complete||!image.naturalWidth)return false;
    const c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,192,180);c.setTransform(2,0,0,2,0,0);
    const scale=Math.min(88/image.naturalWidth,82/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    c.drawImage(image,(96-w)/2,(90-h)/2,w,h);canvas.setAttribute('aria-label',label);return true;
  }
  let history=null,lastLeft=null;
  const drawTop=options.drawTop;
  options.drawTop=function(game,c){
    const board=K.stage().getBoundingClientRect(),scale=board.width/1280;
    const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(b=>b.getBoundingClientRect())
      .filter(r=>r.width>0&&r.height>0&&r.right<board.left);
    if(utilities.length)lastLeft=Math.max(...utilities.map(r=>r.right))+4;
    const left=lastLeft??Math.max(4,board.left-60),right=innerWidth-154;
    const compact=innerWidth>=420&&innerHeight>=188&&scale<.36&&left+96<=board.left+253*scale&&right>=board.left+1041*scale;
    const clear=['#ready','#finish','#gcard'].every(id=>{const node=K.$(id);return !node||node.classList.contains('gone');});
    const visible=compact&&clear&&['play','between'].includes(game.state);
    const teacher=K.$('#first-remainder-base');
    const view=fallingLampView(game,history,game.auto&&teacher.classList.contains('teach-hl')?0:null);history=view.history;
    if(!compact)drawTop?.call(this,game,c);
    const panels=[[active,view.active,left,4,'当前落块里的灯'],
      [neighbor,view.neighbor,left,98,'蓝框底座里的灯数'],
      [result,view.result,right,(innerHeight-90)/2,'刚刚配好的底座灯数']];
    for(const [canvas,key,x,y,label] of panels){
      Object.assign(canvas.style,{left:x+'px',top:y+'px'});canvas.hidden=!visible||!key||!paint(canvas,key,label);
    }
    if(visible&&view.selected&&scale>0){
      c.save();c.lineWidth=2/scale;c.strokeStyle='#2c7085';
      c.strokeRect(430+view.selected.x*70+3,106+view.selected.y*70+3,64,64);c.restore();
    }
    moveActive(active.hidden?null:active);moveNeighbor(neighbor.hidden?null:neighbor);moveResult(result.hidden?null:result);
  };
}
installFallingLampForeground(options);
K.game(options);
K.$('[data-arc-input=action]').id='drop-lamp-tile';
const setState=K.onState;
K.onState=(state,content)=>{
  setState(state,content);
  if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');
};
