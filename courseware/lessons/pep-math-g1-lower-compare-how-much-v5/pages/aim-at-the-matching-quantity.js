K.ready({title:'发射到合适的数量', sub:'听清参照、方向和远近，再瞄准发射。'});

const orders = {
  first:{clues:[[26,'more','far']]},
  'near-less':{clues:[[65,'less','near']]},
  'near-more':{clues:[[41,'more','near']]},
  'between-up':{clues:[[34,'more','far'],[90,'less','near']]},
  'between-down':{clues:[[57,'less','far'],[12,'more','near']]},
};
const quantities = {
  72:'__IMG:target-72__', 30:'__IMG:target-30__', 19:'__IMG:target-19__',
  61:'__IMG:target-61__', 21:'__IMG:target-21__', 45:'__IMG:target-45__', 83:'__IMG:target-83__',
  86:'__IMG:target-86__', 36:'__IMG:target-36__', 92:'__IMG:target-92__',
  15:'__IMG:target-15__', 56:'__IMG:target-56__', 9:'__IMG:target-9__',
};
const hints=['先找每条参照，检查在左边还是右边。','方向都对以后，再比较哪些候选明显近、哪些明显远。'];
const cues={hint:'aim-hint',hint2:'aim-help',praise:'aim-praise'};

function level(queue, targets, speed, drift, targetWidth) {
  const accepted={};
  for (const key of queue) {
    const {clues}=orders[key];
    // Far and near describe this choice set. First keep the values on the
    // requested side of every reference, then compare their actual gaps.
    const candidates=targets.map(([value])=>value)
      .filter(value=>clues.every(([ref,side])=>side==='more'?value>ref:value<ref));
    if (candidates.length<2) throw new Error('comparison needs at least two directional candidates');
    const byDistance=candidates.filter(value=>clues.every(([ref,,span])=>{
      const gap=Math.abs(value-ref);
      return candidates.every(other=>value===other || (span==='near'?gap<Math.abs(other-ref):gap>Math.abs(other-ref)));
    }));
    if (byDistance.length!==1) throw new Error('comparison needs one clear target');
    accepted[key]=byDistance[0];
  }
  return {
    queue,targets:targets.map(([value,x])=>({value,x})),
    matches:(key,value)=>accepted[key]===value,
    hints,speed,drift,targetWidth,targetHeight:108,symbol:'seed',
  };
}
const game=K.game(K.gameTemplates.magnetMarbles({
  voiceLead:true,
  stepVoiceLead:true,
  doneText:'每一条比较都检查过了，数量单收好了。',
  art:{
    backdrop:'__IMG:aim-backdrop__',
    frames:['__IMG:seed-marble__'],
    sticker:'__IMG:sprout-sticker__',
    icons:{...quantities,seed:'__IMG:sprout-sticker__',
      first:'__IMG:sprout-sticker__','near-less':'__IMG:sprout-sticker__','near-more':'__IMG:sprout-sticker__',
      'between-up':'__IMG:sprout-sticker__','between-down':'__IMG:sprout-sticker__'},
  },
  cues:[
    {...cues,goal:'aim-first',steps:['aim-first']},
    {...cues,goal:'aim-near-less',steps:['aim-near-less','aim-near-more']},
    {...cues,goal:'aim-between-up',steps:['aim-between-up','aim-between-down']},
  ],
  levels:[
    level(['first'],[[19,480],[30,640],[72,800]],452,0,146),
    level(['near-less','near-more'],[[21,460],[61,580],[83,700],[45,820]],468,3,108),
    level(['between-up','between-down'],[[92,319],[36,447],[15,575],[56,705],[86,833],[9,961]],484,4,116),
  ],
}));

const panel=K.$('#current-clue');
const result=K.$('#chosen-quantity');
document.body.append(panel);

function clueDiagram([ref,side,span],origin) {
  const length=span==='near'?14:40;
  const from=origin+(side==='more'?49:49+length), to=origin+(side==='more'?49+length:49);
  const tail=to-Math.sign(to-from)*5;
  return `<path d="M${origin+8} 9l5 4-5 4-5-4Z" fill="#2b624d"/>
    <text x="${origin+28}" y="19" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="750" fill="#203f34">${ref}</text>
    <path d="M${from} 13H${to}M${tail} 9L${to} 13L${tail} 17" fill="none" stroke="#995139" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
}

game.follow(result,current=>{
  const {w,level}=current.data;
  const visible=w && ['play','between'].includes(current.state);
  panel.hidden=!visible;
  const src=visible && quantities[w.locked?.value];
  result.hidden=!src;
  if (!visible) return null;
  const board=current.canvas.getBoundingClientRect();
  const above=board.top>=34;
  const width=Math.round(Math.min(214,board.width-(above?4:64)));
  const left=Math.round(board.left+(board.width-width)/2),top=Math.round(board.top+(above?-32:3));
  const bounds=`${left},${top},${width}`;
  if (panel.dataset.bounds!==bounds) {
    panel.dataset.bounds=bounds;
    Object.assign(panel.style,{left:`${left}px`,top:`${top}px`,width:`${width}px`,height:'29px'});
  }
  const key=level.queue[Math.min(w.i,level.queue.length-1)];
  if (panel.dataset.order!==key) {
    const {clues}=orders[key];
    panel.dataset.order=key;
    panel.setAttribute('aria-label',clues.map(([ref,side,span])=>`比${ref}${side==='more'?'多':'少'}${span==='near'?'一些':'得多'}`).join('；'));
    const contents=clues.length===1?clueDiagram(clues[0],47):clueDiagram(clues[0],5)+clueDiagram(clues[1],101);
    panel.innerHTML=`<svg viewBox="0 0 198 27" aria-hidden="true">${contents}</svg>`;
  }
  if (!src) return null;
  if (result.getAttribute('src')!==src) result.setAttribute('src',src);
  return {x:1000,y:363,w:220,h:142};
});
