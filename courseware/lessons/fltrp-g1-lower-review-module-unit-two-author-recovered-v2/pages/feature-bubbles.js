const reviewPictures={"thin-man": "__IMG:thin-man__", "fat-man": "__IMG:fat-man__", "tall-woman": "__IMG:tall-woman__", "short-woman": "__IMG:short-woman__", "long-snake": "__IMG:long-snake__", "short-snake": "__IMG:short-snake__", "big-lion": "__IMG:big-lion__", "small-lion": "__IMG:small-lion__"};
const reviewLevels=[{"rounds": [{"target": "thin-man", "cards": ["thin-man", "fat-man"]}, {"target": "fat-man", "cards": ["thin-man", "fat-man"]}], "drift": 5, "pace": 0.52, "tolerance": 62, "hints": ["再听一遍，比较同一对图片。", "图漂慢了，听清特征再对准。"]}, {"rounds": [{"target": "tall-woman", "cards": ["tall-woman", "short-woman"]}, {"target": "short-woman", "cards": ["tall-woman", "short-woman"]}], "drift": 12, "pace": 0.68, "tolerance": 60, "hints": ["再听一遍，比较同一对图片。", "图漂慢了，听清特征再对准。"]}, {"rounds": [{"target": "long-snake", "cards": ["long-snake", "short-snake"]}, {"target": "short-snake", "cards": ["long-snake", "short-snake"]}], "drift": 18, "pace": 0.82, "tolerance": 58, "hints": ["再听一遍，比较同一对图片。", "图漂慢了，听清特征再对准。"]}, {"rounds": [{"target": "big-lion", "cards": ["big-lion", "small-lion"]}, {"target": "small-lion", "cards": ["big-lion", "small-lion"]}], "drift": 24, "pace": 0.94, "tolerance": 56, "hints": ["再听一遍，比较同一对图片。", "图漂慢了，听清特征再对准。"]}];
const reviewCues=[{"goal": "thin-man", "steps": ["thin-man", "fat-man"], "hint": "feature-hint", "hint2": "feature-help", "praise": "feature-praise"}, {"goal": "tall-woman", "steps": ["tall-woman", "short-woman"], "hint": "feature-hint", "hint2": "feature-help", "praise": "feature-praise"}, {"goal": "long-snake", "steps": ["long-snake", "short-snake"], "hint": "feature-hint", "hint2": "feature-help", "praise": "feature-praise"}, {"goal": "big-lion", "steps": ["big-lion", "small-lion"], "hint": "feature-hint", "hint2": "feature-help", "praise": "feature-praise"}];

K.ready({title:'听特征，开车吹泡泡',sub:'听清楚，移到图的下方，再吹泡泡。'});
const reviewOptions=K.gameTemplates.wordBubbles({
 voiceLead:true,stepVoiceLead:true,levels:reviewLevels,cues:reviewCues,
 art:{backdrop:'__IMG:park-story__',frames:['__IMG:bubble-cart__','__IMG:bubble-cart-pop__'],icons:reviewPictures,sticker:'__IMG:park-sticker__'},
 doneText:'每个泡泡都找到符合口令的图。'
});
reviewOptions.onState=(_game,state)=>{if(state.pause===false)for(const node of K.$$('.teach-hl'))node.classList.remove('teach-hl');};
const reviewGame=K.game(reviewOptions);

function installReviewFigures(game, icons, listChoices, earnedToken) {
  const doc=game.canvas.ownerDocument;
  const gallery=doc.getElementById('review-picture-pair');
  const earned=doc.getElementById('review-earned');
  const earnedImage=doc.getElementById('review-earned-image');
  const links=doc.getElementById('review-picture-links');
  const figures=new Map(), lines=new Map();
  for(const [token,src] of Object.entries(icons)) {
    const figure=doc.createElement('figure'),img=doc.createElement('img');
    img.src=src;img.alt='可选图 '+token;figure.append(img);
    figure.dataset.token=token;figure.hidden=true;gallery.append(figure);figures.set(token,figure);
    const line=doc.createElementNS('http://www.w3.org/2000/svg','line');
    links.append(line);lines.set(token,line);
  }
  game.follow(gallery,frame=>{
    const world=frame.data.w,board=frame.canvas.getBoundingClientRect();
    const visible=world && frame.state!=='ready' && !doc.querySelector('#gcard:not(.gone)');
    const choices=visible?listChoices(frame):[];
    gallery.hidden=!choices.length;links.style.display=gallery.hidden?'none':'block';earned.hidden=true;
    for(const [token,fig] of figures)fig.hidden=!choices.some(row=>row.token===token);
    for(const [token,line] of lines)line.style.display=choices.some(row=>row.token===token)?'':'none';
    if(!choices.length)return null;
    const scale=board.width/1280;
    const fieldTop=board.top+112*scale;
    const height=Math.min(72,Math.max(38,fieldTop-7));
    const box={x:board.left+2,y:Math.max(3,fieldTop-height-4),w:board.width-4,h:height};
    gallery.style.gridTemplateColumns='repeat('+choices.length+',minmax(0,1fr))';
    gallery.style.left=box.x+'px';gallery.style.top=box.y+'px';gallery.style.width=box.w+'px';gallery.style.height=box.h+'px';
    links.setAttribute('viewBox','0 0 '+innerWidth+' '+innerHeight);
    choices.forEach((row,index)=>{
      const line=lines.get(row.token);
      for(const [name,value] of Object.entries({x1:box.x+box.w*(index+.5)/choices.length,y1:box.y+box.h,x2:board.left+row.x*scale,y2:board.top+row.y*scale}))line.setAttribute(name,String(value));
    });
    const token=earnedToken(frame),index=choices.findIndex(row=>row.token===token);
    if(index>=0 && icons[token]) {
      const width=(box.w-4*(choices.length-1))/choices.length;
      Object.assign(earned.style,{left:(box.x+index*(width+4))+'px',top:box.y+'px',width:width+'px',height:box.h+'px'});
      if(earnedImage.getAttribute('src')!==icons[token])earnedImage.src=icons[token];
      earned.dataset.token=token;earned.hidden=false;
    }
    return box;
  });
  doc.body.append(gallery,links,earned);
}

if(typeof document!=='undefined')installReviewFigures(reviewGame,reviewPictures,frame=>{
 const w=frame.data.w,l=frame.data.level,pair=l.rounds[0].cards;
 const gap=pair.length===2?310:238;
 return pair.map((token,index)=>({token,x:640+(index-(pair.length-1)/2)*gap+Math.sin(w.t*l.pace+index*1.48+w.round*.9)*l.drift,y:250}));
},frame=>frame.data.w?.caught?.token??null);
