import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import { buildCompleteScene, type GeneratedSceneContent } from '@openmaic/generation';
import type { PPTElement, QuizQuestion, WidgetConfigBase } from '@openmaic/dsl';
import { AGENT_COLOR_PALETTE, AGENT_DEFAULT_AVATARS } from '@/lib/constants/agent-defaults';
import { normalizeMiraSampleTeacherAvatar } from '@/lib/mira/sample-teacher-identity';
import { buildVideoManifestFromOutlines } from '@/lib/media/video-manifest';
import {
  CLASSROOMS_DIR,
  persistClassroom,
  writeJsonFileAtomic,
} from '@/lib/server/classroom-storage';
import { generateTTSForClassroom } from '@/lib/server/classroom-media-generation';
import {
  assertMiraSampleClassroomStructure,
  ensureMiraSampleSceneActions,
  type MiraSampleStructuralPlan,
} from '@/lib/server/mira-sample-structural-policy';
import {
  getMiraTeacherName,
  getMiraTeacherVoiceConfig,
  getMiraTtsPolicy,
} from '@/lib/server/mira-tts-policy';
import type { Action, LegacySpeechAction } from '@/lib/types/action';
import type { Scene, Stage } from '@/lib/types/stage';

export const MIRA_SAMPLE_DETERMINISTIC_POLICY_VERSION =
  'mira-sample-deterministic-classroom.v1' as const;
export const MIRA_SAMPLE_DETERMINISTIC_RECOVERY_KIND =
  'mira_sample_deterministic_no_llm_v1' as const;
export const MIRA_SAMPLE_DETERMINISTIC_RECOVERY_MODE = 'deterministic_no_llm' as const;

export interface MiraSampleDeterministicProgress {
  step:
    | 'initializing'
    | 'generating_outlines'
    | 'generating_scenes'
    | 'generating_tts'
    | 'persisting'
    | 'completed';
  progress: number;
  message: string;
  scenesGenerated: number;
  totalScenes?: number;
}

export interface MiraSampleDeterministicReceipt {
  schemaVersion: 'mira.openmaic.deterministic-classroom-receipt.v1';
  kind: typeof MIRA_SAMPLE_DETERMINISTIC_RECOVERY_KIND;
  mode: typeof MIRA_SAMPLE_DETERMINISTIC_RECOVERY_MODE;
  policyVersion: typeof MIRA_SAMPLE_DETERMINISTIC_POLICY_VERSION;
  canonicalSpecSha256: string;
  calls: {
    llm: 0;
    webSearch: 0;
    imageGeneration: 0;
    videoGeneration: 0;
    tts: 10;
  };
  contentSha256: string;
  artifactSha256: string;
  audio: Array<{ actionId: string; relativePath: string; bytes: number; sha256: string }>;
  tts: {
    providerId: string;
    modelId: string;
    voiceId: string;
    speechCount: 10;
    fallbackUsed: false;
  };
}

export interface MiraSampleDeterministicResult {
  id: string;
  url: string;
  stage: Stage;
  scenes: Scene[];
  scenesCount: number;
  createdAt: string;
  deterministicReceipt: MiraSampleDeterministicReceipt;
}

export interface GenerateOptions {
  baseUrl: string;
  classroomId?: string;
  storageDirectory?: string;
  onProgress?: (progress: MiraSampleDeterministicProgress) => Promise<void> | void;
  onTtsAttempted?: (attempted: number) => Promise<void> | void;
  onTtsProgress?: (completed: number) => Promise<void> | void;
}

function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

function textElement(
  id: string,
  content: string,
  left: number,
  top: number,
  width: number,
  height: number,
  options: {
    color?: string;
    fill?: string;
    fontSize?: number;
    textType?: 'title' | 'subtitle' | 'content';
  } = {},
): PPTElement {
  const fontSize = options.fontSize || 28;
  return {
    id,
    type: 'text',
    content: `<p style="font-size:${fontSize}px;line-height:1.35;margin:0">${content}</p>`,
    left,
    top,
    width,
    height,
    rotate: 0,
    defaultFontName: 'Microsoft YaHei',
    defaultColor: options.color || '#20304a',
    fill: options.fill,
    lineHeight: 1.35,
    paragraphSpace: 0,
    textType: options.textType || 'content',
    vAlign: 'middle',
  };
}

function numberChips(prefix: string, values: readonly number[], top: number): PPTElement[] {
  return values.map((value, index) =>
    textElement(`${prefix}-${value}`, `<strong>${value}</strong>`, 92 + index * 82, top, 62, 62, {
      color: index % 2 === 0 ? '#154b5b' : '#6f3b18',
      fill: index % 2 === 0 ? '#dff6f3' : '#fff0d9',
      fontSize: 30,
    }),
  );
}

function slideContent(order: number): GeneratedSceneContent {
  const commonTitle = (title: string, kicker: string): PPTElement[] => [
    textElement(`slide-${order}-kicker`, kicker, 72, 44, 856, 38, {
      color: '#2e7d75',
      fontSize: 18,
      textType: 'subtitle',
    }),
    textElement(`slide-${order}-title`, `<strong>${title}</strong>`, 72, 88, 856, 82, {
      color: '#18324a',
      fontSize: 42,
      textType: 'title',
    }),
  ];

  if (order === 1) {
    return {
      elements: [
        ...commonTitle('数一数身边的物品', '20以内数感探索 · 热身观察'),
        textElement('slide-1-task', '请按顺序点数：不漏数，也不重复。', 72, 190, 856, 64, {
          fill: '#eef8f6',
          fontSize: 26,
        }),
        ...numberChips('slide-1-chip', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 300),
        textElement(
          'slide-1-rule',
          '<strong>最后数到几，总数就是几。</strong>',
          180,
          410,
          640,
          72,
          {
            color: '#8b4b16',
            fill: '#fff5e8',
            fontSize: 30,
          },
        ),
      ],
      background: { type: 'solid', color: '#fbfdfc' },
      remark: '开场只做点数观察，不直接进入测验。',
    };
  }
  if (order === 2) {
    return {
      elements: [
        ...commonTitle('十和几个组成十几', '把十连方和单个方块放在一起'),
        textElement('slide-2-ten', '<strong>1个十</strong><br/>■■■■■■■■■■', 90, 210, 400, 120, {
          color: '#14596b',
          fill: '#e2f5f7',
          fontSize: 30,
        }),
        textElement('slide-2-ones', '<strong>2个一</strong><br/>■ ■', 530, 210, 370, 120, {
          color: '#8a4e12',
          fill: '#fff0da',
          fontSize: 30,
        }),
        textElement('slide-2-equation', '<strong>10 + 2 = 12</strong>', 260, 390, 480, 80, {
          color: '#4d347e',
          fill: '#f0eafb',
          fontSize: 38,
        }),
      ],
      background: { type: 'solid', color: '#fbfdfc' },
      remark: '用一组完整的十和若干个一解释十几。',
    };
  }
  if (order === 4) {
    return {
      elements: [
        ...commonTitle('数轴上的前后邻居', '从左到右，数字越来越大'),
        textElement(
          'slide-4-line-a',
          '0 ─ 1 ─ 2 ─ 3 ─ 4 ─ 5 ─ 6 ─ 7 ─ 8 ─ 9 ─ 10',
          70,
          190,
          860,
          70,
          {
            color: '#275a70',
            fill: '#e8f6fa',
            fontSize: 25,
          },
        ),
        textElement(
          'slide-4-line-b',
          '10 ─ 11 ─ 12 ─ 13 ─ 14 ─ 15 ─ 16 ─ 17 ─ 18 ─ 19 ─ 20',
          70,
          275,
          860,
          70,
          {
            color: '#4b4a86',
            fill: '#f0eefa',
            fontSize: 23,
          },
        ),
        textElement(
          'slide-4-neighbor',
          '例如：14 的前一个数是 13，后一个数是 15。',
          110,
          380,
          780,
          68,
          {
            color: '#7c4519',
            fill: '#fff2df',
            fontSize: 26,
          },
        ),
        textElement('slide-4-rule', '相邻两个数相差 1。', 260, 475, 480, 40, {
          color: '#3c2d72',
          fontSize: 24,
        }),
      ],
      background: { type: 'solid', color: '#fbfdfc' },
    };
  }
  if (order === 6) {
    return {
      elements: [
        ...commonTitle('谁多谁少', '两种方法都能比较20以内的数'),
        textElement(
          'slide-6-match',
          '<strong>方法一：一一对应</strong><br/>有剩余的一组更多。',
          80,
          210,
          400,
          150,
          {
            color: '#14596b',
            fill: '#e2f5f7',
            fontSize: 28,
          },
        ),
        textElement(
          'slide-6-axis',
          '<strong>方法二：看数轴</strong><br/>右边的数更大。',
          520,
          210,
          400,
          150,
          {
            color: '#814812',
            fill: '#fff0da',
            fontSize: 28,
          },
        ),
        textElement(
          'slide-6-example',
          '<strong>17 &gt; 14</strong>，因为17在14的右边。',
          220,
          410,
          560,
          78,
          {
            color: '#4d347e',
            fill: '#f0eafb',
            fontSize: 32,
          },
        ),
      ],
      background: { type: 'solid', color: '#fbfdfc' },
    };
  }
  return {
    elements: [
      ...commonTitle('数感小结', '今天掌握了四种20以内数感方法'),
      textElement('slide-10-a', '① 按顺序数数量', 100, 205, 360, 82, {
        fill: '#e2f5f7',
        fontSize: 27,
      }),
      textElement('slide-10-b', '② 看十和一的组成', 540, 205, 360, 82, {
        fill: '#fff0da',
        fontSize: 27,
      }),
      textElement('slide-10-c', '③ 在数轴上找顺序', 100, 325, 360, 82, {
        fill: '#f0eafb',
        fontSize: 27,
      }),
      textElement('slide-10-d', '④ 比较谁大谁小', 540, 325, 360, 82, {
        fill: '#edf5df',
        fontSize: 27,
      }),
      textElement('slide-10-close', '请说出一种你会用的方法。', 230, 462, 540, 55, {
        color: '#2e6d65',
        fontSize: 25,
      }),
    ],
    background: { type: 'solid', color: '#fbfdfc' },
  };
}

function quizContent(order: number): GeneratedSceneContent {
  const questions: QuizQuestion[] =
    order === 8
      ? [
          {
            id: 'guided-count',
            type: 'single',
            question: '一个十和3个一组成哪个数？',
            options: [
              { label: '10', value: 'A' },
              { label: '13', value: 'B' },
              { label: '30', value: 'C' },
            ],
            answer: ['B'],
            analysis: '一个十是10，再加3个一，就是13。',
            hasAnswer: true,
            points: 1,
          },
          {
            id: 'guided-neighbor',
            type: 'single',
            question: '16后面的一个数是？',
            options: [
              { label: '15', value: 'A' },
              { label: '17', value: 'B' },
              { label: '18', value: 'C' },
            ],
            answer: ['B'],
            analysis: '相邻两个数相差1，16后面是17。',
            hasAnswer: true,
            points: 1,
          },
          {
            id: 'guided-compare',
            type: 'single',
            question: '14和19，哪个数更大？',
            options: [
              { label: '14', value: 'A' },
              { label: '19', value: 'B' },
              { label: '一样大', value: 'C' },
            ],
            answer: ['B'],
            analysis: '19在数轴上更靠右，所以19更大。',
            hasAnswer: true,
            points: 1,
          },
        ]
      : [
          {
            id: 'independent-compose',
            type: 'single',
            question: '1个十和8个一组成哪个数？',
            options: [
              { label: '8', value: 'A' },
              { label: '18', value: 'B' },
              { label: '20', value: 'C' },
            ],
            answer: ['B'],
            analysis: '完成后检查：10和8合起来是18。',
            hasAnswer: true,
            points: 1,
          },
          {
            id: 'independent-order',
            type: 'single',
            question: '下面哪组数字是从小到大排列？',
            options: [
              { label: '12、15、18', value: 'A' },
              { label: '18、15、12', value: 'B' },
              { label: '15、12、18', value: 'C' },
            ],
            answer: ['A'],
            analysis: '12小于15，15小于18。',
            hasAnswer: true,
            points: 1,
          },
          {
            id: 'independent-explain',
            type: 'short_answer',
            question: '用一句话说说：为什么17比14大？',
            commentPrompt: '学生可用数轴位置或一一对应解释，意思正确即可。',
            hasAnswer: false,
            points: 1,
          },
        ];
  return { questions };
}

const SIMULATION_CONFIG: WidgetConfigBase = {
  type: 'simulation',
  concept: '20以内数量与十框表示同步变化',
  description: '拖动数量滑杆，观察数字、十框和十与一的组成同步变化。',
  variables: [{ name: 'count', label: '数量', min: 1, max: 20, default: 12, step: 1, unit: '个' }],
  presets: [
    { name: '一个十', variables: { count: 10 } },
    { name: '十二', variables: { count: 12 } },
    { name: '二十', variables: { count: 20 } },
  ],
};

const GAME_CONFIG: WidgetConfigBase = {
  type: 'game',
  gameType: 'puzzle',
  description: '拖动数字卡片，把每一关的数字从小到大排好。',
  gameConfig: {
    controls: ['drag-card', 'drop-slot', 'submit', 'retry'],
    targets: [
      { id: 'slot-1', type: 'number-slot' },
      { id: 'slot-2', type: 'number-slot' },
      { id: 'slot-3', type: 'number-slot' },
    ],
    initialConditions: { score: 0, level: 1, progress: 0 },
    successCondition: '三个数字从小到大排列后提交',
    levels: [
      { id: 'level-1', numbers: '7,3,5' },
      { id: 'level-2', numbers: '14,11,18' },
      { id: 'level-3', numbers: '20,16,19' },
    ],
  },
  scoring: { completionPoints: 10, retryPenalty: 0 },
  achievements: [
    { id: 'first-win', name: '顺序小能手', description: '完成第一关数字排序。' },
    { id: 'all-clear', name: '火车总调度', description: '完成全部三关。' },
  ],
};

const VISUALIZATION_CONFIG: WidgetConfigBase = {
  type: 'visualization3d',
  visualizationType: 'geometry',
  description: '旋转、缩放并切换11到20，观察一个十连方和若干个位方块。',
  objects: [
    { id: 'ten-rod', type: 'box', name: '十连方' },
    { id: 'ones-group', type: 'box', name: '个位方块组' },
  ],
  interactions: [
    { type: 'drag', target: 'model', action: 'rotate' },
    { type: 'wheel', target: 'camera', action: 'zoom' },
    { type: 'slider', target: 'ones-group', param: 'count' },
    { type: 'button', target: 'model', action: 'reset' },
  ],
};

function widgetConfigScript(config: WidgetConfigBase): string {
  return `<script type="application/json" id="widget-config">${JSON.stringify(config)}</script>`;
}

function simulationHtml(): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font-family:"Microsoft YaHei",sans-serif;background:#f5fbfa;color:#17324a}.app{max-width:900px;margin:auto;padding:28px}h1{margin:0 0 8px;font-size:30px}.hint{color:#47706d}.panel{margin-top:20px;padding:22px;background:#fff;border:2px solid #cce9e4;border-radius:20px}.control{display:flex;align-items:center;gap:16px}input{flex:1;accent-color:#2e9187}output{min-width:72px;padding:10px 14px;border-radius:14px;background:#e5f7f3;font-size:28px;font-weight:700;text-align:center}.frames{display:flex;gap:18px;flex-wrap:wrap;margin:24px 0}.ten{display:grid;grid-template-columns:repeat(5,42px);gap:7px;padding:12px;border-radius:14px;background:#eaf4ff}.dot{width:42px;height:42px;border-radius:10px;background:#4ca89d;box-shadow:inset 0 -4px rgba(0,0,0,.08)}.dot.empty{background:#dfe8ea}.ones{display:flex;gap:7px;flex-wrap:wrap;align-content:flex-start;max-width:230px}.ones .dot{background:#f2a85b}.result{font-size:24px;font-weight:700;color:#5b3e82}.presets{display:flex;gap:10px;flex-wrap:wrap}.presets button{border:0;border-radius:999px;padding:10px 17px;background:#eef0fb;color:#423873;font-size:16px;cursor:pointer}.presets button:hover{background:#dfdcf7}</style></head><body><main class="app"><h1>数量变一变</h1><p class="hint">拖动滑杆，看看数字、十框和方块怎样一起变化。</p><section class="panel"><div class="control"><label for="count">数量</label><input id="count" data-var="count" type="range" min="1" max="20" step="1" value="12"><output id="value-output" for="count">12</output></div><div class="frames"><div id="ten-frame" class="ten"></div><div id="ones" class="ones"></div></div><p id="result" class="result" aria-live="polite"></p><div class="presets"><button data-count="10">一个十</button><button data-count="12">十二</button><button data-count="20">二十</button></div></section></main>${widgetConfigScript(SIMULATION_CONFIG)}<script>
const count=document.getElementById('count');const output=document.getElementById('value-output');const frame=document.getElementById('ten-frame');const ones=document.getElementById('ones');const result=document.getElementById('result');
function makeDot(filled){const dot=document.createElement('span');dot.className=filled?'dot':'dot empty';return dot}
function renderCount(){const value=Number(count.value);output.textContent=String(value);frame.innerHTML='';ones.innerHTML='';for(let i=0;i<10;i+=1)frame.appendChild(makeDot(i<Math.min(value,10)));for(let i=10;i<value;i+=1)ones.appendChild(makeDot(true));const tens=Math.floor(value/10);const units=value%10;result.textContent=value===20?'20是2个十。':value>=10?value+'是'+tens+'个十和'+units+'个一。':value+'是'+units+'个一。';}
count.addEventListener('input',function(){renderCount()});document.querySelectorAll('[data-count]').forEach(function(button){button.addEventListener('click',function(){count.value=button.dataset.count;renderCount()})});renderCount();
</script></body></html>`;
}

function gameHtml(): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font-family:"Microsoft YaHei",sans-serif;background:#fff8ed;color:#29364a}.app{max-width:900px;margin:auto;padding:28px}h1{margin:0}.hud{display:flex;gap:12px;margin:16px 0}.pill{padding:8px 14px;border-radius:999px;background:#fff;border:1px solid #f1d2a5}.yard,.train{display:flex;gap:14px;min-height:108px;padding:18px;margin:16px 0;border-radius:18px}.yard{background:#fff}.train{background:#e8f5f3;border:2px dashed #68aa9f}.card,.slot{display:grid;place-items:center;width:92px;height:72px;border-radius:16px;font-size:30px;font-weight:800;border:0}.card{background:#f5ad58;color:#492d0e;cursor:pointer;box-shadow:0 7px 0 #d58632}.card.selected{outline:5px solid #5a55a5;transform:translateY(-4px)}.slot{background:#fff;border:2px dashed #8bbab4;cursor:pointer}.actions{display:flex;gap:12px}.actions button{border:0;border-radius:13px;padding:12px 20px;font-size:17px;cursor:pointer}.submit{background:#2e9187;color:#fff}.retry{background:#e9e6f7;color:#443b72}.status{min-height:34px;margin-top:18px;font-size:21px;font-weight:700}</style></head><body><main class="app"><h1>数字小火车</h1><p>可以拖动，也可以先点数字卡片、再点车厢。请按从小到大排好。</p><div class="hud"><span class="pill">关卡 <strong id="level">1</strong>/3</span><span class="pill">得分 <strong id="score">0</strong></span><span class="pill">进度 <strong id="progress">0</strong>%</span></div><div id="yard" class="yard"></div><div id="train" class="train"><button type="button" class="slot" data-slot="0" aria-label="第1节车厢">1</button><button type="button" class="slot" data-slot="1" aria-label="第2节车厢">2</button><button type="button" class="slot" data-slot="2" aria-label="第3节车厢">3</button></div><div class="actions"><button id="submit" class="submit">提交检查</button><button id="retry" class="retry">重新挑战</button></div><div id="game-status" class="status" aria-live="polite"></div></main>${widgetConfigScript(GAME_CONFIG)}<script>
const levels=[[7,3,5],[14,11,18],[20,16,19]];let level=1;let score=0;let progress=0;let dragged=null;let selected=null;const yard=document.getElementById('yard');const slots=[...document.querySelectorAll('.slot')];const status=document.getElementById('game-status');
function selectCard(card){document.querySelectorAll('.card').forEach(function(item){item.classList.remove('selected');item.setAttribute('aria-pressed','false')});selected=card;if(card){card.classList.add('selected');card.setAttribute('aria-pressed','true');status.textContent='已选中数字'+card.dataset.value+'，请点一个车厢。'}}
function bindCard(card){card.addEventListener('dragstart',function(){dragged=card});card.addEventListener('click',function(){selectCard(card)});card.addEventListener('keydown',function(event){if(event.key==='Enter'||event.key===' '){event.preventDefault();selectCard(card)}})}
function makeCard(value){const card=document.createElement('div');card.className='card';card.draggable=true;card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-pressed','false');card.setAttribute('aria-label','数字'+value);card.textContent=String(value);card.dataset.value=String(value);bindCard(card);return card}
function placeCard(slot,card){if(!card)return;if(slot.dataset.value)yard.appendChild(makeCard(slot.dataset.value));slot.dataset.value=card.dataset.value;slot.textContent=card.dataset.value;card.remove();dragged=null;selected=null;status.textContent='已放入车厢，可以继续排列。'}
function renderGame(){document.getElementById('level').textContent=String(level);document.getElementById('score').textContent=String(score);document.getElementById('progress').textContent=String(progress);yard.innerHTML='';selected=null;dragged=null;slots.forEach(function(slot,index){slot.textContent=String(index+1);delete slot.dataset.value});levels[level-1].forEach(function(value){yard.appendChild(makeCard(value))});}
slots.forEach(function(slot){slot.addEventListener('click',function(){placeCard(slot,selected)});slot.addEventListener('dragover',function(event){event.preventDefault()});slot.addEventListener('drop',function(event){event.preventDefault();placeCard(slot,dragged)})});
document.getElementById('submit').addEventListener('click',function(){const values=slots.map(function(slot){return Number(slot.dataset.value)});if(values.some(Number.isNaN)){status.textContent='还有空车厢，请把三张卡片都放好。';return}const won=values.every(function(value,index){return index===0||values[index-1]<value});if(won){score += 10;progress = Math.round(level/levels.length*100);status.textContent=level===levels.length?'全部通关！你是顺序小能手。':'排列正确，进入下一关！';if(level<levels.length){level += 1;setTimeout(renderGame,700)}else{renderHud()}}else{status.textContent='顺序还可以调整。看一看左边是不是更小。';}});
document.getElementById('retry').addEventListener('click',function(){progress = Math.round((level-1)/levels.length*100);status.textContent='本关已重置，再试一次吧。';renderGame()});function renderHud(){document.getElementById('score').textContent=String(score);document.getElementById('progress').textContent=String(progress)}function gameLoop(){requestAnimationFrame(gameLoop)}renderGame();requestAnimationFrame(gameLoop);
</script></body></html>`;
}

function visualizationHtml(): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{margin:0;font-family:"Microsoft YaHei",sans-serif;background:#eef4fb;color:#172b43}.app{display:grid;grid-template-columns:1fr 250px;gap:18px;max-width:980px;margin:auto;padding:20px}canvas{width:100%;height:500px;border-radius:20px;background:linear-gradient(#dceafb,#f9fbff);touch-action:none}.panel{padding:20px;background:#fff;border-radius:20px}h1{font-size:26px;margin-top:0}input{width:100%;accent-color:#4d64b4}.value{font-size:34px;font-weight:800;color:#3d559e}.legend{margin-top:20px;line-height:1.8}.panel button{width:100%;margin-top:18px;border:0;border-radius:12px;padding:12px;background:#2e9187;color:#fff;font-size:16px}@media(max-width:700px){.app{grid-template-columns:1fr}canvas{height:360px}}</style></head><body><main class="app"><canvas id="model-canvas" width="700" height="500" aria-label="可旋转的十连方和个位方块三维模型"></canvas><aside class="panel"><h1>搭一搭十几</h1><p>拖动画面旋转，滚轮缩放。</p><label for="cube-count">数量 11—20</label><input id="cube-count" type="range" min="11" max="20" step="1" value="14"><output id="model-value" class="value">14</output><div id="model-status" class="legend">1个十和4个一</div><button id="reset-view">恢复正面</button></aside></main>${widgetConfigScript(VISUALIZATION_CONFIG)}<script>
const canvas=document.getElementById('model-canvas');const gl=canvas.getContext('webgl');if(!gl)throw new Error('WebGL unavailable');
const vertexSource='attribute vec3 position;uniform mat4 matrix;uniform vec3 offset;varying float depthShade;void main(){vec3 world=position+offset;depthShade=.72+(position.z+.36)*.35;gl_Position=matrix*vec4(world,1.0);}';const fragmentSource='precision mediump float;uniform vec4 color;varying float depthShade;void main(){gl_FragColor=vec4(color.rgb*depthShade,color.a);}';
function shader(type,source){const item=gl.createShader(type);gl.shaderSource(item,source);gl.compileShader(item);return item}const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertexSource));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragmentSource));gl.linkProgram(program);gl.useProgram(program);
const vertices=new Float32Array([
-.35,-.35,.35,.35,-.35,.35,.35,.35,.35,-.35,-.35,.35,.35,.35,.35,-.35,.35,.35,
.35,-.35,-.35,-.35,-.35,-.35,-.35,.35,-.35,.35,-.35,-.35,-.35,.35,-.35,.35,.35,-.35,
-.35,.35,.35,.35,.35,.35,.35,.35,-.35,-.35,.35,.35,.35,.35,-.35,-.35,.35,-.35,
-.35,-.35,-.35,.35,-.35,-.35,.35,-.35,.35,-.35,-.35,-.35,.35,-.35,.35,-.35,-.35,.35,
.35,-.35,.35,.35,-.35,-.35,.35,.35,-.35,.35,-.35,.35,.35,.35,-.35,.35,.35,.35,
-.35,-.35,-.35,-.35,-.35,.35,-.35,.35,.35,-.35,-.35,-.35,-.35,.35,.35,-.35,.35,-.35]);
const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);const position=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
const matrixLocation=gl.getUniformLocation(program,'matrix');const offsetLocation=gl.getUniformLocation(program,'offset');const colorLocation=gl.getUniformLocation(program,'color');const model={rotation:{x:-0.35,y:0.45,z:0},scale:{x:1,y:1,z:1}};let zoom=1;let dragging=false;let lastX=0;let lastY=0;let count=14;
function multiply(a,b){const out=new Float32Array(16);for(let row=0;row<4;row+=1)for(let col=0;col<4;col+=1)for(let k=0;k<4;k+=1)out[col*4+row]+=a[k*4+row]*b[col*4+k];return out}
function perspective(fov,aspect,near,far){const f=1/Math.tan(fov/2),nf=1/(near-far);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0])}
function translation(x,y,z){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1])}function rotateX(angle){const c=Math.cos(angle),s=Math.sin(angle);return new Float32Array([1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1])}function rotateY(angle){const c=Math.cos(angle),s=Math.sin(angle);return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1])}
function matrix(){let value=perspective(Math.PI/3,canvas.width/canvas.height,.1,100);value=multiply(value,translation(0,0,-7/zoom));value=multiply(value,rotateX(model.rotation.x));value=multiply(value,rotateY(model.rotation.y));return value}
function drawCube(x,y,color){gl.uniformMatrix4fv(matrixLocation,false,matrix());gl.uniform3f(offsetLocation,x,y,0);gl.uniform4fv(colorLocation,color);gl.drawArrays(gl.TRIANGLES,0,36)}
function renderModel(){gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(.88,.93,.98,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);for(let i=0;i<10;i+=1)drawCube(-3.4+i*.72,1.1,[.18,.58,.55,1]);for(let i=0;i<count-10;i+=1)drawCube(-2.7+i*.78,-1.2,[.94,.55,.25,1]);document.getElementById('model-value').textContent=String(count);document.getElementById('model-status').textContent=count===20?'2个十':'1个十和'+(count-10)+'个一';}
canvas.addEventListener('pointerdown',function(event){dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId)});canvas.addEventListener('pointermove',function(event){if(!dragging)return;model.rotation.y += (event.clientX-lastX)*.01;model.rotation.x += (event.clientY-lastY)*.01;lastX=event.clientX;lastY=event.clientY;renderModel()});canvas.addEventListener('pointerup',function(){dragging=false});canvas.addEventListener('wheel',function(event){event.preventDefault();zoom=Math.max(.65,Math.min(1.7,zoom-event.deltaY*.001));model.scale.x = zoom;model.scale.y = zoom;model.scale.z = zoom;renderModel()},{passive:false});document.getElementById('cube-count').addEventListener('input',function(event){count=Number(event.target.value);renderModel()});document.getElementById('reset-view').addEventListener('click',function(){model.rotation.x=-.35;model.rotation.y=.45;model.rotation.z=0;zoom=1;model.scale.x=1;model.scale.y=1;model.scale.z=1;renderModel()});renderModel();
</script></body></html>`;
}

function interactiveContent(order: number): GeneratedSceneContent {
  if (order === 3)
    return { html: simulationHtml(), widgetType: 'simulation', widgetConfig: SIMULATION_CONFIG };
  if (order === 5) return { html: gameHtml(), widgetType: 'game', widgetConfig: GAME_CONFIG };
  return {
    html: visualizationHtml(),
    widgetType: 'visualization3d',
    widgetConfig: VISUALIZATION_CONFIG,
  };
}

function contentFor(order: number): GeneratedSceneContent {
  if ([1, 2, 4, 6, 10].includes(order)) return slideContent(order);
  if ([8, 9].includes(order)) return quizContent(order);
  return interactiveContent(order);
}

function actionsFor(order: number, content: GeneratedSceneContent): Action[] {
  const actions: Action[] = [];
  if ('html' in content) {
    actions.push({
      id: `mira-sample-widget-action-${String(order).padStart(2, '0')}`,
      type: 'widget_highlight',
      target: order === 3 ? '#count' : order === 5 ? '#train' : '#model-canvas',
      content: '请操作画面并观察结果。',
    });
  }
  return actions;
}

function stableSpec(plan: MiraSampleStructuralPlan): object {
  return {
    policyVersion: MIRA_SAMPLE_DETERMINISTIC_POLICY_VERSION,
    courseTitle: plan.courseTitle,
    languageDirective: plan.languageDirective,
    agents: plan.agents,
    scenes: plan.outlines.map((outline) => {
      const content = contentFor(outline.order);
      return {
        outline,
        content,
        actions: ensureMiraSampleSceneActions(outline, content, actionsFor(outline.order, content)),
      };
    }),
  };
}

export function miraSampleCanonicalSpecSha256(plan: MiraSampleStructuralPlan): string {
  return sha256(JSON.stringify(stableSpec(plan)));
}

export function assertMiraSampleDeterministicInteractiveContract(scenes: readonly Scene[]): void {
  const expected = new Map<string, WidgetConfigBase>([
    ['simulation', SIMULATION_CONFIG],
    ['game', GAME_CONFIG],
    ['visualization3d', VISUALIZATION_CONFIG],
  ]);
  for (const scene of scenes.filter((item) => item.type === 'interactive')) {
    const content = scene.content;
    const widgetType = content.widgetType || '';
    const config = expected.get(widgetType);
    if (!config || JSON.stringify(content.widgetConfig) !== JSON.stringify(config)) {
      throw new Error(`mira_sample_deterministic_interactive_failed:config:${widgetType}`);
    }
    const match = content.html?.match(
      /<script\b(?=[^>]*\btype=["']application\/json["'])(?=[^>]*\bid=["']widget-config["'])[^>]*>([\s\S]*?)<\/script\s*>/i,
    );
    if (!match || JSON.stringify(JSON.parse(match[1])) !== JSON.stringify(config)) {
      throw new Error(`mira_sample_deterministic_interactive_failed:embedded_config:${widgetType}`);
    }
    const html = content.html || '';
    const complete =
      widgetType === 'simulation'
        ? /<input\b[^>]*type=["']range["']/i.test(html) &&
          /addEventListener\(["']input["']/.test(html) &&
          /\.textContent\s*=/.test(html)
        : widgetType === 'game'
          ? /dragstart/.test(html) &&
            /\bdrop\b/.test(html) &&
            /slot\.addEventListener\(['"]click['"]/.test(html) &&
            /function selectCard\(/.test(html) &&
            /score\s*\+=/.test(html) &&
            /level\s*\+=/.test(html) &&
            /progress\s*=/.test(html) &&
            /requestAnimationFrame\(/.test(html)
          : /<canvas\b/i.test(html) &&
            /getContext\(["']webgl["']\)/.test(html) &&
            /createShader\(/.test(html) &&
            /gl\.enable\(gl\.DEPTH_TEST\)/.test(html) &&
            /function perspective\(/.test(html) &&
            /drawArrays\(gl\.TRIANGLES,0,36\)/.test(html) &&
            /model\.rotation\.[xyz]\s*\+=/.test(html);
    if (!complete) {
      throw new Error(`mira_sample_deterministic_interactive_failed:behavior:${widgetType}`);
    }
  }
}

/**
 * Build and strictly validate the complete deterministic classroom draft.
 * This boundary performs no LLM, media, persistence, or TTS calls, so backend
 * contract validators can inspect the exact 10-scene artifact before any paid
 * speech request is allowed.
 */
export function buildMiraSampleDeterministicDraft(
  plan: MiraSampleStructuralPlan,
  classroomId = nanoid(10),
): {
  stage: Stage;
  scenes: Scene[];
} {
  const ttsPolicy = getMiraTtsPolicy();
  if (!ttsPolicy) {
    throw new Error('mira_sample_deterministic_recovery_requires_qwen3_tts_policy');
  }
  const stageId = classroomId;
  const stage: Stage = {
    id: stageId,
    name: plan.courseTitle,
    languageDirective: plan.languageDirective,
    videoManifest: buildVideoManifestFromOutlines(plan.outlines),
    style: 'interactive',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    generatedAgentConfigs: plan.agents.map((agent, index) => {
      const voiceConfig = getMiraTeacherVoiceConfig(agent.role, ttsPolicy);
      return normalizeMiraSampleTeacherAvatar({
        id: agent.id,
        name: getMiraTeacherName(agent.role, agent.name, ttsPolicy),
        role: agent.role,
        persona: agent.persona || '',
        avatar: AGENT_DEFAULT_AVATARS[index % AGENT_DEFAULT_AVATARS.length],
        color: AGENT_COLOR_PALETTE[index % AGENT_COLOR_PALETTE.length],
        priority: agent.role === 'teacher' ? 10 : 5,
        ...(voiceConfig ? { voiceConfig } : {}),
      });
    }),
  };
  const scenes = plan.outlines.map((outline) => {
    const content = contentFor(outline.order);
    const actions = ensureMiraSampleSceneActions(
      outline,
      content,
      actionsFor(outline.order, content),
    );
    const scene = buildCompleteScene(outline, content, actions, stageId);
    if (!scene) throw new Error(`mira_sample_deterministic_scene_failed:${outline.id}`);
    return scene as Scene;
  });
  assertMiraSampleClassroomStructure(stage, scenes);
  assertMiraSampleDeterministicInteractiveContract(scenes);
  return { stage, scenes };
}

async function audioManifest(stageId: string, storageDirectory: string, scenes: readonly Scene[]) {
  const manifest: Array<{
    actionId: string;
    relativePath: string;
    bytes: number;
    sha256: string;
  }> = [];
  for (const scene of scenes) {
    for (const action of scene.actions || []) {
      if (action.type !== 'speech') continue;
      const speech = action as LegacySpeechAction;
      if (!speech.audioUrl) continue;
      const pathname = new URL(speech.audioUrl, 'http://runtime.invalid').pathname;
      const expectedPrefix = `/api/classroom-media/${stageId}/audio/`;
      if (!pathname.startsWith(expectedPrefix)) {
        throw new Error(`mira_sample_deterministic_audio_path:${action.id}`);
      }
      const filename = path.basename(pathname);
      if (!filename.endsWith('.wav') || filename !== pathname.slice(expectedPrefix.length)) {
        throw new Error(`mira_sample_deterministic_audio_format:${action.id}`);
      }
      const bytes = await fs.readFile(path.join(storageDirectory, 'audio', filename));
      if (
        bytes.length < 44 ||
        bytes.subarray(0, 4).toString('ascii') !== 'RIFF' ||
        bytes.subarray(8, 12).toString('ascii') !== 'WAVE'
      ) {
        throw new Error(`mira_sample_deterministic_audio_header:${action.id}`);
      }
      manifest.push({
        actionId: action.id,
        relativePath: `audio/${filename}`,
        bytes: bytes.length,
        sha256: sha256(bytes),
      });
    }
  }
  if (
    new Set(manifest.map((entry) => entry.actionId)).size !== manifest.length ||
    new Set(manifest.map((entry) => entry.relativePath)).size !== manifest.length ||
    new Set(manifest.map((entry) => entry.sha256)).size !== manifest.length
  ) {
    throw new Error('mira_sample_deterministic_audio_uniqueness');
  }
  return manifest;
}

export async function generateMiraSampleDeterministicClassroom(
  plan: MiraSampleStructuralPlan,
  options: GenerateOptions,
): Promise<MiraSampleDeterministicResult> {
  if (options.baseUrl !== '') {
    throw new Error('mira_sample_deterministic_recovery_requires_relative_urls');
  }
  await options.onProgress?.({
    step: 'initializing',
    progress: 5,
    message: 'Initializing deterministic Mira sample recovery',
    scenesGenerated: 0,
  });
  await options.onProgress?.({
    step: 'generating_outlines',
    progress: 20,
    message: 'Loading server-owned 10-scene lesson specification',
    scenesGenerated: 0,
    totalScenes: 10,
  });
  if (options.storageDirectory && !options.classroomId) {
    throw new Error('mira_sample_deterministic_staging_requires_classroom_id');
  }
  const { stage, scenes } = buildMiraSampleDeterministicDraft(plan, options.classroomId);
  const storageDirectory = options.storageDirectory || path.join(CLASSROOMS_DIR, stage.id);
  await options.onProgress?.({
    step: 'generating_scenes',
    progress: 88,
    message: 'Built and validated 10 deterministic scenes without LLM calls',
    scenesGenerated: 10,
    totalScenes: 10,
  });
  await options.onProgress?.({
    step: 'generating_tts',
    progress: 94,
    message: 'Generating required Qwen3-TTS narration',
    scenesGenerated: 10,
    totalScenes: 10,
  });
  const tts = await generateTTSForClassroom(scenes, stage.id, options.baseUrl, {
    onSpeechAttempted: options.onTtsAttempted,
    onSpeechGenerated: options.onTtsProgress,
    storageDirectory,
    expectedSpeechCount: 10,
  });
  if (tts.speechCount !== 10) {
    throw new Error(`mira_sample_deterministic_tts_count:${tts.speechCount}`);
  }
  assertMiraSampleClassroomStructure(stage, scenes);
  assertMiraSampleDeterministicInteractiveContract(scenes);
  await options.onProgress?.({
    step: 'persisting',
    progress: 98,
    message: 'Persisting deterministic recovery artifact',
    scenesGenerated: 10,
    totalScenes: 10,
  });
  const audio = await audioManifest(stage.id, storageDirectory, scenes);
  if (audio.length !== 10) throw new Error(`mira_sample_deterministic_audio_count:${audio.length}`);
  const contentSha256 = sha256(JSON.stringify({ stage, scenes }));
  const artifactSha256 = sha256(JSON.stringify({ contentSha256, audio }));
  const persisted = options.storageDirectory
    ? {
        id: stage.id,
        stage,
        scenes,
        createdAt: new Date().toISOString(),
        url: `${options.baseUrl}/classroom/${stage.id}`,
      }
    : await persistClassroom({ id: stage.id, stage, scenes }, options.baseUrl);
  if (options.storageDirectory) {
    await writeJsonFileAtomic(path.join(storageDirectory, 'classroom.json'), persisted);
  }
  const deterministicReceipt: MiraSampleDeterministicReceipt = {
    schemaVersion: 'mira.openmaic.deterministic-classroom-receipt.v1',
    kind: MIRA_SAMPLE_DETERMINISTIC_RECOVERY_KIND,
    mode: MIRA_SAMPLE_DETERMINISTIC_RECOVERY_MODE,
    policyVersion: MIRA_SAMPLE_DETERMINISTIC_POLICY_VERSION,
    canonicalSpecSha256: miraSampleCanonicalSpecSha256(plan),
    calls: { llm: 0, webSearch: 0, imageGeneration: 0, videoGeneration: 0, tts: 10 },
    contentSha256,
    artifactSha256,
    audio,
    tts: {
      providerId: String(tts.providerId),
      modelId: tts.modelId,
      voiceId: tts.voiceId,
      speechCount: 10,
      fallbackUsed: false,
    },
  };
  await options.onProgress?.({
    step: 'completed',
    progress: 100,
    message: 'Deterministic Mira sample recovery completed',
    scenesGenerated: 10,
    totalScenes: 10,
  });
  return {
    id: persisted.id,
    url: persisted.url,
    stage,
    scenes,
    scenesCount: scenes.length,
    createdAt: persisted.createdAt,
    deterministicReceipt,
  };
}
