/** Exact reviewed legacy formal programs. Runtime-only state codecs preserve
 * the original lesson bytes, widget APIs, interactions and assessment authority. */
import { CHECKPOINT_VALUE_CODEC } from './activity-checkpoint-common-adapters';

type FormalProfile = {
  read: string; write: string; render: string; validate: string; init: string;
  place: string; skip: string[]; text: string[]; prepare: string;
  sourceSha256: string; scene: string; rewrite?: {before:string;after:string};
};

const FORMAL_PROFILES: FormalProfile[] = [
  {
    "read": "({state})",
    "write": "Object.assign(state,values.state);",
    "render": "updateVisuals();",
    "validate": "return checkpointExact(values.state,['currentMouth','mouthShapeIndex'])&&['open','round','flat'].includes(values.state.currentMouth)&&values.state.mouthShapeIndex===['open','round','flat'].indexOf(values.state.currentMouth);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "63144ed54da9d7a3410498a981ad37dec63e272221add3fb33edc5800943b2f7",
    "scene": "点口形,看它读什么"
  },
  {
    "read": "({gameActive:window.gameActive,score:window.score,currentRound:window.currentRound,currentMouthLetter:window.currentMouthLetter,order:window.order,isPaused:window.isPaused,completedRoundLetters:window.completedRoundLetters,lastAnswerCorrect:window.lastAnswerCorrect,roundStartTime:window.roundStartTime===null?null:String(window.roundStartTime),lastLetter:document.querySelector('.letter-btn.wrong-highlight,.letter-btn.correct-highlight')?.dataset.letter||null})",
    "write": "window.gameActive=values.gameActive;window.score=values.score;window.currentRound=values.currentRound;window.currentMouthLetter=values.currentMouthLetter;window.order=values.order;window.isPaused=values.isPaused;window.completedRoundLetters=values.completedRoundLetters;window.lastAnswerCorrect=values.lastAnswerCorrect;window.roundStartTime=values.roundStartTime===null?null:Number(values.roundStartTime);",
    "render": "updateScoreDisplay();updateRoundIndicator();mouthSvgWrapper.innerHTML=mouthSvgs[window.currentMouthLetter||'a'];enableLetterButtons(window.gameActive&&!window.isPaused&&window.lastAnswerCorrect!==true);if(window.gameActive&&window.lastAnswerCorrect===true)checkpointAdvance(window.currentRound);if(values.lastLetter){const b=document.getElementById('letter-'+values.lastLetter);b.classList.add(values.lastAnswerCorrect?'correct-highlight':'wrong-highlight');}",
    "validate": "return [null,'a','o','e'].includes(values.lastLetter)&&typeof values.gameActive==='boolean'&&typeof values.isPaused==='boolean'&&checkpointInteger(values.score,0,45)&&checkpointInteger(values.currentRound,1,4)&&(values.currentMouthLetter===null||['a','o','e'].includes(values.currentMouthLetter))&&checkpointPermutation(values.order,['a','o','e'])&&Array.isArray(values.completedRoundLetters)&&values.completedRoundLetters.length<=3&&new Set(values.completedRoundLetters).size===values.completedRoundLetters.length&&values.completedRoundLetters.every(x=>['a','o','e'].includes(x))&&[null,true,false].includes(values.lastAnswerCorrect)&&(values.roundStartTime===null||/^\\d{10,16}$/.test(values.roundStartTime));",
    "init": "const checkpointTimers=new Set();function checkpointSchedule(fn,ms){const timer=window.setTimeout(()=>{checkpointTimers.delete(timer);fn();},ms);checkpointTimers.add(timer);return timer;}function checkpointAdvance(round){checkpointSchedule(()=>{if(!window.gameActive||window.currentRound!==round||window.lastAnswerCorrect!==true)return;if(window.isPaused){checkpointAdvance(round);return;}window.currentRound++;if(window.currentRound>window.totalRounds)finishGame();else loadCurrentRound();},700);}",
    "place": "dom-ready",
    "skip": [
      "letter-a",
      "letter-o",
      "letter-e"
    ],
    "text": [
      "feedbackLine",
      "resultMessage"
    ],
    "prepare": "for(const timer of checkpointTimers)clearTimeout(timer);checkpointTimers.clear();",
    "sourceSha256": "7e7475e272b84b8d15d4f0a57cf9b791faa3b429537352d18e59b65ea4205456",
    "scene": "口形配对小游戏"
  },
  {
    "read": "({index,matched,solved})",
    "write": "index=values.index;matched=values.matched;solved=values.solved;",
    "render": "draw();",
    "validate": "return checkpointInteger(values.index,0,3)&&checkpointInteger(values.matched,0,4)&&typeof values.solved==='boolean';",
    "init": "",
    "place": "global",
    "skip": [],
    "text": [
      "feedback"
    ],
    "prepare": "",
    "sourceSha256": "bcd4a2e987a86ddd7df6845e3b5bec92cc3416e07ff6af704c7cd9cd3ac719aa",
    "scene": "给大写字母找到小写伙伴"
  },
  {
    "read": "({target,selected,found})",
    "write": "target=values.target;selected=values.selected;found=values.found;",
    "render": "selectTarget(target);",
    "validate": "return ['r','k'].includes(values.target)&&(values.selected===null||Object.hasOwn(words,values.selected))&&values.found instanceof Set&&[...values.found].every(x=>['r','k'].includes(x));",
    "init": "",
    "place": "global",
    "skip": [],
    "text": [
      "feedback"
    ],
    "prepare": "",
    "sourceSha256": "9c5153d74ba6cf2cea5b77f4d933227e914b3575a3a15c1e2248a64b4b971f3a",
    "scene": "跟着读一读，听单词开头"
  },
  {
    "read": "({state:{n:state.n,running:state.running,paused:state.running?true:state.paused,ended:state.ended,animSpeed:state.animSpeed}})",
    "write": "Object.assign(state,values.state,{animFrame:null});",
    "render": "updateUIFromState();drawCanvas();",
    "validate": "return checkpointInteger(values.state.n,0,20)&&['running','paused','ended'].every(k=>typeof values.state[k]==='boolean')&&Number.isFinite(values.state.animSpeed)&&values.state.animSpeed>0&&values.state.animSpeed<=20;",
    "init": "",
    "place": "iife",
    "skip": [
      "main-btn",
      "state-label",
      "state-dot"
    ],
    "text": [],
    "prepare": "if(state.animFrame!==null)cancelAnimationFrame(state.animFrame);",
    "sourceSha256": "cad5bfaa7c77e605fadb472317fd18d186044795b43fd9991f1c930bec9dbde4",
    "scene": "顺着数轴走一走"
  },
  {
    "read": "({state:{tens:state.tens,ones:state.ones,running:state.running,paused:state.running?true:state.paused,ended:state.ended}})",
    "write": "Object.assign(state,values.state,{autoTimer:null});",
    "render": "updateDisplayAndCanvas();",
    "validate": "return checkpointInteger(values.state.tens,0,2)&&checkpointInteger(values.state.ones,0,values.state.tens===2?0:9)&&['running','paused','ended'].every(k=>typeof values.state[k]==='boolean');",
    "init": "",
    "place": "iife",
    "skip": [
      "mainBtn"
    ],
    "text": [],
    "prepare": "if(state.autoTimer!==null)clearInterval(state.autoTimer);",
    "sourceSha256": "beb272dacf36b34b69751024887539fbecc92612014a343a65ee501535b75f6f",
    "scene": "十位和个位的家"
  },
  {
    "read": "({round,score,pair,locked})",
    "write": "round=values.round;score=values.score;pair=values.pair;locked=values.locked;",
    "render": "if(pair){left.textContent=pair[0];right.textContent=pair[1];}elRound.textContent=round;elScore.textContent=score;",
    "validate": "return checkpointInteger(values.round,1,10000)&&checkpointInteger(values.score,0,50)&&values.score%10===0&&Array.isArray(values.pair)&&values.pair.length===2&&values.pair.every(x=>checkpointInteger(x,0,20))&&typeof values.locked==='boolean';",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "feedback"
    ],
    "prepare": "",
    "sourceSha256": "e1c307b4cffda5e23871ddc753f7122983cba9cab995d9ab19f563fe23bab4fd",
    "scene": "两个数比一比"
  },
  {
    "read": "({state})",
    "write": "state=values.state;",
    "render": "render();",
    "validate": "return checkpointExact(values.state,['time','verb'])&&Object.hasOwn(TIMES,values.state.time)&&Object.hasOwn(VERBS,values.state.verb);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "result",
      "reason"
    ],
    "prepare": "",
    "sourceSha256": "36c79fcc0bfca1c329e6879df3d8d33bca870cdbb4b8e56b70fb28d1b74b8213",
    "scene": "时间词开关:看动词怎么变"
  },
  {
    "read": "({placements,bank,selected})",
    "write": "placements=values.placements;bank=values.bank;selected=values.selected;",
    "render": "render();",
    "validate": "const ids=cards.map(c=>c.id);const occupied=values.placements.filter(x=>x!==null);const placedIds=occupied.map(x=>x.id);return Array.isArray(values.placements)&&values.placements.length===FRAMES.length&&occupied.every(x=>checkpointExact(x,['id','verb','form','tense'])&&cards.some(c=>c.id===x.id&&c.verb===x.verb&&c.form===x.form&&c.tense===x.tense))&&new Set(placedIds).size===placedIds.length&&Array.isArray(values.bank)&&checkpointPermutation([...placedIds,...values.bank],ids)&&(values.selected===null||values.bank.includes(values.selected));",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "feedbackBox",
      "boardStatus"
    ],
    "prepare": "",
    "sourceSha256": "f789cae4bcfc0221a33e956874370e2647d3e99dc191d03922a9ffbe4bbd6b7b",
    "scene": "时间词裁判:把动词送对家"
  },
  {
    "read": "({currentAction,currentTime,active:animTarget===1,cameraPosition:camera.position.toArray().map(x=>Number(x.toFixed(6))),cameraTarget:controls.target.toArray().map(x=>Number(x.toFixed(6)))})",
    "write": "currentAction=values.currentAction;currentTime=values.currentTime;",
    "render": "if(values.active)activateAction(currentAction);else {idleReset();updateResultUI();}controls.enableDamping=false;camera.position.fromArray(values.cameraPosition);controls.target.fromArray(values.cameraTarget);controls.update();controls.enableDamping=true;",
    "validate": "return Object.hasOwn(ACTIONS,values.currentAction)&&values.currentTime==='yesterday'&&typeof values.active==='boolean'&&[values.cameraPosition,values.cameraTarget].every(a=>Array.isArray(a)&&a.length===3&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1000));",
    "init": "",
    "place": "scene-ready",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "b0139f79f8a4ad1498256fab74f9257b687ff7f58442303b811b5459929fac46",
    "scene": "3D 昨天小店:看动作变过去式"
  },
  {
    "read": "({numerator,denominator})",
    "write": "numerator=values.numerator;denominator=values.denominator;",
    "render": "syncInputs();updateModel();",
    "validate": "return checkpointInteger(values.denominator,1,1000)&&checkpointInteger(values.numerator,1,values.denominator);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "92b992031d9a8f5834e3769cfa3897c100a06560724a93f708897a231690bade",
    "scene": "拖动分子分母，看分数变百分数"
  },
  {
    "read": "({target,targetIndex,currentNum,currentDen,rotateValue,splitMode,selectedCube})",
    "write": "target=values.target;targetIndex=values.targetIndex;currentNum=values.currentNum;currentDen=values.currentDen;rotateValue=values.rotateValue;splitMode=values.splitMode;selectedCube=values.selectedCube;",
    "render": "rotateSlider.value=rotateValue;updateAll();if(values.selectedCube>=0)selectCube(values.selectedCube);",
    "validate": "return checkpointInteger(values.targetIndex,0,1000000)&&targets.some(t=>t.n===values.target.n&&t.d===values.target.d)&&checkpointInteger(values.currentDen,MIN_DEN,MAX_DEN)&&checkpointInteger(values.currentNum,0,values.currentDen)&&Number.isFinite(values.rotateValue)&&values.rotateValue>=0&&values.rotateValue<=360&&typeof values.splitMode==='boolean'&&checkpointInteger(values.selectedCube,-1,values.currentDen-1);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "game-reason"
    ],
    "prepare": "",
    "sourceSha256": "d04dd44907940c1ffe4563a7d07e95228be231ea3c00d903225a2bb70d982dbe",
    "scene": "3D分块塔：拼出目标分数"
  },
  {
    "read": "({state})",
    "write": "Object.assign(state,values.state);",
    "render": "update();",
    "validate": "return checkpointExact(values.state,['mode','rotationY','pitch','zoom'])&&Object.hasOwn(modes,values.state.mode)&&finiteRange(values.state.rotationY,-.8,.8)&&finiteRange(values.state.pitch,-1.5,1.5)&&finiteRange(values.state.zoom,.8,1.3);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "05c92e4a46d9a3d8166e163940cba1040cf70034ed7336877941bdf5a713228a",
    "scene": "3D 行动台：同一个我，不同的角色"
  },
  {
    "read": "({words:Object.fromEntries(Object.keys(DATA).map(key=>[key,document.getElementById('word-'+key).textContent]))})",
    "write": "for(const [key,word]of Object.entries(values.words))document.getElementById('word-'+key).textContent=word;",
    "render": "",
    "validate": "return checkpointExact(values.words,Object.keys(DATA))&&Object.entries(values.words).every(([key,word])=>word==='＿'||Array.from(document.querySelectorAll('.tile')).some(node=>node.dataset.row===key&&((node.dataset.cap==='true'&&node.dataset.word===DATA[key].correct&&node.dataset.word.length>1)?node.dataset.word[0].toUpperCase()+node.dataset.word.slice(1):node.dataset.word)===word));",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "result"
    ],
    "prepare": "",
    "sourceSha256": "7e317f8295510029213a8103372f6068b565b91262ccc16dedeeefa46ac2dbe4",
    "scene": "代词安检门：把对的词放进去"
  },
  {
    "read": "({current})",
    "write": "current=values.current;",
    "render": "render();",
    "validate": "return checkpointExact(values.current,['n','d','c'])&&!!findCombo(values.current.n,values.current.d,values.current.c);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "2be45fd21db887a65835dcf044ed0dcc90aafd56f92bfa82778fdf4f23054599",
    "scene": "摆一摆：每份量 × 份数 = 总量"
  },
  {
    "read": "({state,rx,ry,dist})",
    "write": "state=values.state;rx=values.rx;ry=values.ry;dist=values.dist;",
    "render": "buildScene();updateDisplays();draw();",
    "validate": "return checkpointExact(values.state,['n','d','r'])&&checkpointInteger(values.state.n,1,20)&&checkpointInteger(values.state.d,1,20)&&checkpointInteger(values.state.r,1,10)&&[values.rx,values.ry,values.dist].every(Number.isFinite)&&Math.abs(values.rx)<=1.4&&Math.abs(values.ry)<100000&&values.dist>=3&&values.dist<=30;",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "85dad5ac18f28f2f51b3ca285e42351ec893dad21e154639ab89e6737a8547d3",
    "scene": "转一转：把几份相同的分数块叠成总量"
  },
  {
    "read": "({gameState:window.gameState})",
    "write": "window.gameState=values.gameState;",
    "render": "updateSlot();if(window.gameState.totalOptions.length)renderAnswerButtons(window.gameState.totalOptions);else clearAnswerOptions();setButtonsDisabled(window.gameState.answered);",
    "validate": "const s=values.gameState;return checkpointExact(s,['selectedFraction','selectedCount','blocks','answered','totalOptions','correctTotal'])&&(s.selectedFraction===null||FRACTIONS.includes(s.selectedFraction))&&(s.selectedCount===null||COUNTS.includes(s.selectedCount))&&Array.isArray(s.blocks)&&s.blocks.length<=(s.selectedCount||0)&&s.blocks.every(x=>x===s.selectedFraction)&&typeof s.answered==='boolean'&&Array.isArray(s.totalOptions)&&s.totalOptions.length<=8&&s.totalOptions.every(x=>typeof x==='string'&&x.length<30)&&(s.correctTotal===null||typeof s.correctTotal==='string');",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "feedbackBox"
    ],
    "prepare": "",
    "sourceSha256": "a802e6bf3ae3a579127b9d55706066a0323dacad1f614d800c2986c37c351ea9",
    "scene": "拼一拼：凑出总量"
  },
  {
    "read": "({index,choice:checkpointRole})",
    "write": "index=values.index;checkpointRole=values.choice;",
    "render": "render();if(checkpointRole!==null)checkpointOriginalChoose(checkpointRole);else clear();",
    "validate": "return checkpointInteger(values.index,0,states.length-1)&&[null,'subject','object'].includes(values.choice);",
    "init": "let checkpointRole=null;const checkpointOriginalChoose=choose;choose=function(role){checkpointRole=role;return checkpointOriginalChoose(role);};const checkpointOriginalGo=go;go=function(i){checkpointRole=null;return checkpointOriginalGo(i);};const checkpointOriginalReset=resetDone;resetDone=function(){checkpointRole=states[0].correct;return checkpointOriginalReset();};window.game.go=go;window.game.choose=choose;",
    "place": "iife",
    "skip": [],
    "text": [
      "result-text",
      "reason"
    ],
    "prepare": "",
    "sourceSha256": "21b8ba2c68902c5235315d58b0b334ee568051283655f213007c4cdd1995ee49",
    "scene": "选位游戏：先判断，再选代词"
  },
  {
    "read": "({yaw,pitch,dist})",
    "write": "yaw=values.yaw;pitch=values.pitch;dist=values.dist;",
    "render": "render();",
    "validate": "return [values.yaw,values.pitch,values.dist].every(Number.isFinite)&&Math.abs(values.yaw)<100000&&Math.abs(values.pitch)<2&&values.dist>=8&&values.dist<=30;",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "89ccb04ad51a096ff82ec83c87bd88e6702de8655bd35b28b9259a24bb502e6c",
    "scene": "转一转：看谁问候谁"
  },
  {
    "read": "({presetId:PRESETS.find(p=>buttons[p.id].getAttribute('aria-pressed')==='true')?.id||DEFAULT_ID})",
    "write": "setPreset(values.presetId);",
    "render": "",
    "validate": "return PRESETS.some(p=>p.id===values.presetId);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [],
    "prepare": "",
    "sourceSha256": "5456e61ee6a345de88484e6400ccf81c0efe206a04f902cfc009f733a25b5073",
    "scene": "分数条探索器：每份量×份数=总量"
  },
  {
    "read": "({state:{cupsCount:state.cupsCount,rotationY:state.rotationY,progress:state.progress,selected:state.selected,pouring:false}})",
    "write": "Object.assign(state,values.state);",
    "render": "status();draw();",
    "validate": "return checkpointExact(values.state,['cupsCount','rotationY','progress','selected','pouring'])&&validCount(values.state.cupsCount)&&validYaw(values.state.rotationY)&&Number.isFinite(values.state.progress)&&values.state.progress>=0&&values.state.progress<=1&&checkpointInteger(values.state.selected,-1,values.state.cupsCount-1)&&values.state.pouring===false;",
    "init": "",
    "place": "iife",
    "skip": [
      "pour",
      "pour-status"
    ],
    "text": [],
    "prepare": "stopAnimation();",
    "sourceSha256": "cbc93bec725a66ebc720a390d34ff39f6384cf549e43c3880641c2f2a5c0e736",
    "scene": "3D倒水：3杯2/5升是多少？",
    "rewrite": {
      "before": "startTime=performance.now();status();",
      "after": "startTime=performance.now()-state.progress*1500;status();"
    }
  },
  {
    "read": "({selectedUnit,selectedN,targetFraction})",
    "write": "selectedUnit=values.selectedUnit;selectedN=values.selectedN;targetFraction=values.targetFraction;",
    "render": "targetLabel.textContent=formatFraction(targetFraction.numerator,targetFraction.denominator);updateSelectionUI();renderGroupStacks();",
    "validate": "return (values.selectedUnit===null||checkpointExact(values.selectedUnit,['numerator','denominator'])&&unitButtons.some(b=>Number(b.dataset.num)===values.selectedUnit.numerator&&Number(b.dataset.den)===values.selectedUnit.denominator))&&(values.selectedN===null||[1,2,3,4].includes(values.selectedN))&&checkpointExact(values.targetFraction,['numerator','denominator'])&&[1,2,3,4,6,8,9,12].includes(values.targetFraction.numerator)&&values.targetFraction.denominator===7;",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "game-result",
      "game-explain"
    ],
    "prepare": "",
    "sourceSha256": "258355a9fe163630dae8feef5db118a2c0b6cff6077d718b99b7e17dfa20eb20",
    "scene": "凑总量小作坊：拼出目标总量"
  },
  {
    "read": "({selectedIndex,classified})",
    "write": "selectedIndex=values.selectedIndex;classified=values.classified;",
    "render": "updateSelection();",
    "validate": "return checkpointInteger(values.selectedIndex,0,3)&&Array.isArray(values.classified)&&values.classified.length===4&&values.classified.every((x,i)=>x===null||x===SENTENCES[i].type);",
    "init": "",
    "place": "global",
    "skip": [],
    "text": [
      "result"
    ],
    "prepare": "",
    "sourceSha256": "6829991db654e6d3a9e9ee23d5b3e91b57632c44b1845e474445690b7aa04d1e",
    "scene": "信息分拣站：事实还是观点"
  },
  {
    "read": "({currentIndex,selectedId,correctChosen,wrongChosen})",
    "write": "currentIndex=values.currentIndex;selectedId=values.selectedId;correctChosen=values.correctChosen;wrongChosen=values.wrongChosen;",
    "render": "renderPassage(currentIndex);updateArrow(values.correctChosen);",
    "validate": "return checkpointInteger(values.currentIndex,0,passages.length-1)&&[null,'sen-1','sen-2'].includes(values.selectedId)&&typeof values.correctChosen==='boolean'&&typeof values.wrongChosen==='boolean'&&!(values.correctChosen&&values.wrongChosen)&&(!values.correctChosen||values.selectedId==='sen-2')&&(!values.wrongChosen||values.selectedId==='sen-1');",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "result"
    ],
    "prepare": "",
    "sourceSha256": "9c77aadbe7889f38a66996265405bb008cfa13d22814a5c5082e2a043fda7bf9",
    "scene": "证据放大镜：那句话起了什么作用"
  },
  {
    "read": "({cardStates})",
    "write": "cardStates=values.cardStates;",
    "render": "updateProgress();",
    "validate": "return checkpointExact(values.cardStates,['card1','card2','card3'])&&Object.values(values.cardStates).every(v=>checkpointExact(v,['answered','correct'])&&typeof v.answered==='boolean'&&typeof v.correct==='boolean'&&(!v.correct||v.answered));",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "separate-result"
    ],
    "prepare": "",
    "sourceSha256": "cc95f8a1d68a92e8cfbd1fb51011408eb0a28bfcd321419368f304ff3a07f8bd",
    "scene": "分类游戏：句子送进哪只箱子"
  },
  {
    "read": "({step:steps.findIndex(id=>document.getElementById(id).classList.contains('active'))+1})",
    "write": "if(values.step)show(values.step);else reset();",
    "render": "",
    "validate": "return checkpointInteger(values.step,0,3);",
    "init": "",
    "place": "iife",
    "skip": [],
    "text": [
      "separate-result"
    ],
    "prepare": "",
    "sourceSha256": "33e12c44f59f62ee2c1d1a30dadeb6805af18a3aa378ef1403da3ca29a47ec19",
    "scene": "看证据：一句话的两种身份"
  }
];

const REVIEWED_FORMAL_PROGRAMS: Record<string, number> = {
  "8819:2ab9a2a0:9c1f193c": 0,
  "18128:d871dab2:1a443110": 1,
  "1302:89ae9473:3c12e9a7": 2,
  "1481:5d4d71ea:8cfdd606": 3,
  "12816:4817585b:cb5b83f5": 4,
  "12333:62770413:42766295": 5,
  "2227:333cbeff:84efaf13": 6,
  "5828:111c1a47:268d703f": 7,
  "7400:de3e15df:1597a853": 8,
  "27111:259c24f6:bff11ca6": 9,
  "5476:38e3f458:7cc97e32": 10,
  "9030:7c333710:9b66de5c": 11,
  "8918:293909ab:d522b2d7": 12,
  "1958:e3391e8e:fb063f36": 13,
  "3745:6e3742b2:e1387320": 14,
  "6471:c5282fdd:7b801af5": 15,
  "10161:69ae5c5a:ccaca64e": 16,
  "3500:7c6adffb:9609365": 17,
  "6922:fbea9238:b695cc5e": 18,
  "3022:71afae31:cd9169f9": 19,
  "11014:2c3b28f2:623e612e": 20,
  "17269:a842b7b2:3bb2f81c": 21,
  "2235:5e06ea6e:4c65b02e": 22,
  "10385:b7eb1639:8d5225cb": 23,
  "8754:55373dc1:958c83eb": 24,
  "1156:f81b18f0:914bd482": 25
};

function programSignature(source: string): string {
  const value = source.replace(/(['"])(?:\/api\/classroom-media\/|data:(?:image|audio)\/|blob:)[^'"\r\n]*\1/g,
    '"MIRA_MEDIA"').replace(/\r\n/g, '\n').trim();
  let first = 2166136261, second = 2246822507;
  for (let index = 0; index < value.length; index++) {
    first = Math.imul(first ^ value.charCodeAt(index), 16777619) >>> 0;
    second = Math.imul(second ^ value.charCodeAt(index), 3266489917) >>> 0;
  }
  return `${value.length}:${first.toString(16)}:${second.toString(16)}`;
}

export function patchFormalActivityCheckpointAdapters(html: string): string {
  if (html.includes('window.miraActivityCheckpoint')) return html;
  const matches = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(match => !/\bsrc\s*=/i.test(match[1]) && Object.hasOwn(REVIEWED_FORMAL_PROGRAMS, programSignature(match[2])));
  if (matches.length !== 1) return html;
  const script = matches[0], signature = programSignature(script[2]);
  const profile = FORMAL_PROFILES[REVIEWED_FORMAL_PROGRAMS[signature]];
  let source = script[2];
  const contract = formalContract(profile, signature);
  if(profile.rewrite){
    if(source.split(profile.rewrite.before).length!==2)return html;
    source=source.replace(profile.rewrite.before,profile.rewrite.after);
  }
  if (profile.place === 'dom-ready') {
    // This program owns a delayed transition after an accepted answer. Keep
    // its timer handles local and cancellable; they are never durable state.
    source = source.replace(/\bsetTimeout\(/g, 'checkpointSchedule(');
    const end = source.lastIndexOf('});');
    if (end < 0) return html;
    source = source.slice(0, end) + contract + source.slice(end);
  } else if (profile.place === 'scene-ready') {
    const anchor = '                animate();';
    if (source.split(anchor).length !== 2) return html;
    source = source.replace(anchor, () => contract + anchor);
  } else if (profile.place === 'global') {
    source += contract;
  } else {
    const closing = /\}\)\(\);\s*$/.exec(source);
    if (!closing) return html;
    source = source.slice(0, closing.index) + contract + source.slice(closing.index);
  }
  return html.slice(0, script.index) + script[0].replace(script[2], () => source)
    + html.slice(script.index! + script[0].length);
}

function formalContract(profile: FormalProfile, signature: string): string {
  return `\n/* mira-activity-checkpoint-adapter:formal:v1 */\n${profile.init}\n(function(){
    ${CHECKPOINT_VALUE_CODEC}
    const checkpointSchema=${JSON.stringify('mira.activity-checkpoint.formal.' + signature + '.v1')};
    const checkpointInteger=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
    const checkpointPermutation=(value,allowed)=>Array.isArray(value)&&value.length===allowed.length
      &&new Set(value).size===value.length&&value.every(item=>allowed.includes(item));
    const readDomain=()=>${profile.read};
    const writeDomain=values=>{${profile.write}};
    const renderDomain=values=>{${profile.render}};
    const prepareRestore=()=>{${profile.prepare}};
    const initialDomain=checkpointDecode(checkpointEncode(readDomain()));
    const initialKeys=Object.keys(initialDomain);
    const knownIds=new Set(Array.from(document.querySelectorAll('[id]'),node=>node.id));
    const skipped=new Set(${JSON.stringify(profile.skip)});
    const textIds=new Set(${JSON.stringify(profile.text)});
    const styleNames=['display','opacity','visibility','transform','color','background-color','border-color','pointer-events'];
    function selectorFor(node){
      const parts=[];let current=node;
      while(current&&!current.id&&current!==document.body){
        const parent=current.parentElement;if(!parent)return null;
        parts.unshift(Array.from(parent.children).indexOf(current)+1);current=parent;
      }
      if(!current||!current.id||!knownIds.has(current.id)||skipped.has(current.id))return null;
      return [current.id,parts];
    }
    function findNode(id,path){
      let node=document.getElementById(id);
      for(const index of path){if(!node)return null;node=node.children[index-1];}
      return node;
    }
    function captureView(){
      const result=[],seen=new Set();
      for(const node of document.querySelectorAll('[id],button,input,select,textarea')){
        if(['SCRIPT','STYLE','META','LINK','IMG','AUDIO','VIDEO','SOURCE','CANVAS','SVG'].includes(node.tagName)
          ||!document.body.contains(node)||skipped.has(node.id))continue;
        const selector=selectorFor(node);if(!selector)continue;
        const key=JSON.stringify(selector);if(seen.has(key))continue;seen.add(key);
        const text=(node.childElementCount===0||textIds.has(node.id)&&!node.querySelector('[id],button,input,select,textarea,svg,canvas'))?(node.textContent||'').slice(0,1500):null;
        const styles=styleNames.flatMap(name=>{const value=node.style?.getPropertyValue(name);return value?[[name,value]]:[];});
        result.push([selector[0],selector[1],node.getAttribute('class')||'',!!node.hidden,
          typeof node.disabled==='boolean'?node.disabled:null,node.getAttribute('aria-pressed'),
          ['INPUT','SELECT','TEXTAREA'].includes(node.tagName)?node.value:null,text,styles]);
      }
      return result;
    }
    function validView(view){
      if(!Array.isArray(view)||view.length>256)return false;
      const seen=new Set();
      return view.every(row=>{
        if(!Array.isArray(row)||row.length!==9||!knownIds.has(row[0])||skipped.has(row[0])
          ||!Array.isArray(row[1])||row[1].length>12||!row[1].every(x=>checkpointInteger(x,1,256))
          ||typeof row[2]!=='string'||row[2].length>300||typeof row[3]!=='boolean'
          ||!(row[4]===null||typeof row[4]==='boolean')||![null,'true','false','mixed'].includes(row[5])
          ||!(row[6]===null||typeof row[6]==='string'&&row[6].length<128)
          ||!(row[7]===null||typeof row[7]==='string'&&row[7].length<=1500)
          ||!Array.isArray(row[8])||row[8].length>styleNames.length
          ||!row[8].every(pair=>Array.isArray(pair)&&pair.length===2&&styleNames.includes(pair[0])
            &&typeof pair[1]==='string'&&pair[1].length<180&&!/url|expression|[<>]/i.test(pair[1])))return false;
        const key=JSON.stringify([row[0],row[1]]);if(seen.has(key))return false;seen.add(key);
        const node=findNode(row[0],row[1]);
        return !!node&&document.body.contains(node)&&!['SCRIPT','STYLE','IMG','AUDIO','VIDEO','SOURCE','CANVAS','SVG'].includes(node.tagName);
      });
    }
    function applyView(view){
      for(const [id,path,classes,hidden,disabled,pressed,value,text,styles]of view){
        const node=findNode(id,path);if(!node)continue;
        if(classes)node.setAttribute('class',classes);else node.removeAttribute('class');
        node.hidden=hidden;
        if(disabled!==null&&typeof node.disabled==='boolean')node.disabled=disabled;
        if(pressed!==null)node.setAttribute('aria-pressed',pressed);else node.removeAttribute('aria-pressed');
        if(value!==null&&['INPUT','SELECT','TEXTAREA'].includes(node.tagName))node.value=value;
        if(text!==null&&(node.childElementCount===0||textIds.has(id)&&path.length===0&&!node.querySelector('[id],button,input,select,textarea,svg,canvas'))){
          node.textContent=text;if(textIds.has(id)&&text.includes('\\n'))node.style.whiteSpace='pre-line';
        }
        for(const name of styleNames)node.style?.removeProperty(name);
        for(const [name,content]of styles)node.style?.setProperty(name,content);
      }
    }
    function validDomain(values){
      if(!checkpointExact(values,initialKeys))return false;
      ${profile.validate}
    }
    window.miraActivityCheckpoint=Object.freeze({version:1,
      capture(){return {schemaVersion:checkpointSchema,bindings:checkpointEncode(readDomain()),view:captureView()};},
      restore(snapshot){
        try{
          if(!checkpointExact(snapshot,['schemaVersion','bindings','view'])||snapshot.schemaVersion!==checkpointSchema)return false;
          const values=checkpointDecode(snapshot.bindings);if(!validDomain(values))return false;
          const previous=checkpointDecode(checkpointEncode(readDomain())),view=captureView();
          prepareRestore();
          try{
            writeDomain(values);renderDomain(values);writeDomain(values);
            if(!validView(snapshot.view))throw new Error('checkpoint_view');
            applyView(snapshot.view);return true;
          }catch(error){writeDomain(previous);renderDomain(previous);writeDomain(previous);applyView(view);return false;}
        }catch(error){return false;}
      }
    });
  })();\n`;
}
