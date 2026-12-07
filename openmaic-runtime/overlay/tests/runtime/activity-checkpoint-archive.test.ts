import { describe, expect, it } from 'vitest';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from '@/lib/mira/activity-checkpoint-archive';
import { CHECKPOINT_VALUE_CODEC } from '@/lib/mira/activity-checkpoint-common-adapters';
import { activityState } from '@/lib/mira/activity-checkpoint-client';
import { PROFILE_CHECKPOINT_RUNTIME } from '@/lib/mira/activity-checkpoint-profile';

type Archive={version:number;codec:string;byteLength:number;checksum:string;chunks:string[]};
type Helpers={encode(value:unknown):Archive;decode(archive:unknown):unknown;portable(value:unknown):unknown;forge(graph:unknown):Archive};
const helpers=()=>new Function(ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME+CHECKPOINT_VALUE_CODEC+`
  return {encode:checkpointArchiveEncode,decode:checkpointArchiveDecode,
    portable:value=>checkpointDecode(checkpointEncode(value)),
    forge(graph){const bytes=new TextEncoder().encode(JSON.stringify(graph)),packed=checkpointArchiveCompress(bytes);
      let binary='';for(const byte of packed)binary+=String.fromCharCode(byte);
      const base64=btoa(binary),chunks=[];for(let i=0;i<base64.length;i+=12000)chunks.push(base64.slice(i,i+12000));
      return {version:1,codec:'mira-lz77',byteLength:bytes.length,checksum:checkpointArchiveCrc(bytes),chunks};}
  };
`)() as Helpers;

function drawing(count:number,circle=false){
  const points=Array.from({length:count},(_,i)=>circle
    ? [200+100*Math.cos(i*.01),200+100*Math.sin(i*.01)] : [i*.327426415,i*.257493355]);
  const work={plant:'mint',crop:{x:20,y:30,size:400},x:30,y:30,scale:.85,
    ink:[{type:'path',points,colour:'#284d36'}]};
  return {state:{work,undo:Array.from({length:20},()=>({plant:'mint',work:structuredClone(work)})),
    saved:[structuredClone(work),structuredClone(work),structuredClone(work)],records:[]}};
}

describe('reviewed-domain lossless checkpoint archives',()=>{
  it('keeps all 48 original undo worlds and their complete decision evidence',()=>{
    const h=helpers();
    const state={phase:'done',speakerId:'alex',listenerId:'lily',pendingQuestion:false,
      decisions:Array.from({length:80},(_,i)=>({operation:'giveFlower',value:'lily',origin:'learner',phase:'pass',
        outcome:{speakerId:'alex',listenerId:'lily',flowerHolder:'lily',turnCount:i,wrongTarget:null}})),
      turnHistory:Array.from({length:200},()=>({speakerId:'alex',listenerId:'lily',responseId:'fine',assisted:false}))};
    const domain={state,undoStack:Array.from({length:48},()=>structuredClone(state)),locked:false,currentCue:'act_p2_s7'};
    expect(()=>activityState({bindings:domain})).toThrow();
    const archive=h.encode(domain);
    expect(h.decode(archive)).toEqual(domain);
    expect(h.decode(h.portable(archive))).toEqual(domain);
    expect(activityState({bindings:{checkpointArchive:archive}})).toEqual({bindings:{checkpointArchive:archive}});
    expect(JSON.stringify(archive).length).toBeLessThan(32*1024);
  });

  it.each([{count:5000,circle:false},{count:2000,circle:true},{count:10_000,circle:true}])(
    'preserves $count exact Float64 stroke samples, 20 undo worlds and all three saved works',({count,circle})=>{
      const h=helpers(),domain=drawing(count,circle),archive=h.encode(domain);
      const restored=h.decode(archive) as ReturnType<typeof drawing>;
      expect(restored).toEqual(domain);
      expect(activityState({bindings:{checkpointArchive:archive}})).toEqual({bindings:{checkpointArchive:archive}});
      restored.state.undo[0].work.ink[0].points[0][0]=999;
      expect(restored.state.work.ink[0].points[0][0]).toBe(domain.state.work.ink[0].points[0][0]);
      expect(restored.state.undo[1].work.ink[0].points[0][0]).toBe(domain.state.work.ink[0].points[0][0]);
      expect(restored.state.saved[0].ink[0].points[0][0]).toBe(domain.state.work.ink[0].points[0][0]);
    });

  it('round-trips Unicode, maps, sets and the precise bits of difficult numbers',()=>{
    const h=helpers(),numbers=Array.from({length:128},(_,i)=>[0,-0,Math.PI,Number.MIN_VALUE,1e-300,
      Number.MAX_SAFE_INTEGER,-Number.MAX_SAFE_INTEGER][i%7]);
    const source={text:'课件原作🙂',set:new Set(['一',2]),map:new Map<string,unknown>([['画',{numbers}]])};
    const restored=h.decode(h.encode(source)) as typeof source;
    expect(restored.text).toBe(source.text);expect(restored.set).toEqual(source.set);
    expect(restored.map instanceof Map).toBe(true);
    const copy=(restored.map.get('画') as {numbers:number[]}).numbers;
    expect(copy.every((number,i)=>Object.is(number,numbers[i]))).toBe(true);
    expect(h.decode(h.encode({mixed:[1,[2,3],[]]}))).toEqual({mixed:[1,[2,3],[]]});
  });

  it('reuses strictly serialized unchanged input without exposing mutable cached data',()=>{
    const h=helpers(),source=drawing(500),saved=h.encode(source),original=structuredClone(saved);
    saved.chunks[0]='corrupt';saved.checksum='00000000';
    expect(h.encode(source)).toEqual(original);
    source.state.work.x=42;
    expect(h.decode(h.encode(source))).toEqual(source);
    expect(h.encode(source)).not.toEqual(original);
  });

  it('does not merge signed-zero scalar or short-path edits in the unchanged-input cache',()=>{
    const h=helpers();
    for(const source of [{x:-0,pair:[0,-0]},{x:0,pair:[-0,0]},{x:-0,pair:[0,-0]}]){
      const restored=h.decode(h.encode(source)) as typeof source;
      expect(Object.is(restored.x,source.x)).toBe(true);
      expect(restored.pair.every((value,index)=>Object.is(value,source.pair[index]))).toBe(true);
    }
  });

  it('restores accepted large evidence arrays and rejects the same expanded-node boundary in both directions',()=>{
    const h=helpers(),source={works:Array.from({length:85_000},()=>({x:1,y:2}))};
    const archive=h.encode(source),restored=h.decode(archive) as typeof source;
    expect(restored).toEqual(source);
    restored.works[0].x=9;
    expect(restored.works[1].x).toBe(1);
    expect(source.works[0].x).toBe(1);
    expect(activityState({bindings:{checkpointArchive:archive}})).toEqual({bindings:{checkpointArchive:archive}});

    const oversized={works:Array.from({length:250_000},()=>({x:1,y:2,z:3}))};
    expect(()=>h.encode(oversized)).toThrow('checkpoint_archive_complexity');
    expect(oversized.works).toHaveLength(250_000);
    // A tiny, valid-checksum DAG can refer to one world many times. Its final
    // expanded nodes remain subject to the same one-million-node ceiling.
    const numbers={count:0,bytes:''};
    const graph={root:[1,1],nodes:[
      [1,[['x',[0,1]],['y',[0,2]],['z',[0,3]]]],
      [0,Array.from({length:250_000},()=>[1,0])],
    ],numbers};
    expect(()=>h.decode(h.forge(graph))).toThrow('checkpoint_archive_complexity');
  });

  it('counts serialized collection and numeric-array wrappers before accepting the depth boundary',()=>{
    const h=helpers();
    const nest=(value:unknown,depth:number)=>{
      for(let i=0;i<depth;i++)value={next:value};
      return value;
    };
    for(const [value,allowedDepth]of [
      [new Set(['leaf']),30],[new Map([['key','leaf']]),29],
      [new Set(),31],[new Map(),31],[Array.from({length:64},(_,i)=>i),30],
    ] as const){
      const accepted=nest(value,allowedDepth);
      expect(h.decode(h.encode(accepted))).toEqual(accepted);
      expect(()=>h.encode(nest(value,allowedDepth+1))).toThrow('checkpoint_archive_complexity');
    }
    let nestedSet:unknown='leaf',nestedMap:unknown='leaf';
    for(let i=0;i<16;i++){nestedSet=new Set([nestedSet]);nestedMap=new Map([['key',nestedMap]]);}
    expect(h.decode(h.encode(nestedSet))).toEqual(nestedSet);
    expect(()=>h.encode(nestedMap)).toThrow('checkpoint_archive_complexity');
    const wrappedMap=new Map(Array.from({length:200_000},(_,i)=>[i,{x:1,y:2}]));
    expect(()=>h.encode(wrappedMap)).toThrow('checkpoint_archive_complexity');
    expect(wrappedMap.size).toBe(200_000);
  });

  it('rejects corruption and allocation bounds before restoring a world',()=>{
    const h=helpers(),archive=h.encode({text:'课堂',world:[1,2,3]});
    const invalid:unknown[]=[null,{...archive,version:2},{...archive,codec:'unknown'},
      {...archive,extra:1},{...archive,checksum:'00000000'},{...archive,chunks:['!']},
      {...archive,chunks:[archive.chunks.join('').slice(0,-4)]},{...archive,byteLength:1},
      {...archive,byteLength:8*1024*1024+1},{...archive,chunks:Array(19).fill('AAAA')}];
    for(const value of invalid)expect(()=>h.decode(value)).toThrow();
    expect(h.decode(archive)).toEqual({text:'课堂',world:[1,2,3]});
  });

  it('rejects cyclic/forward graph edges, prototype keys and expansion bombs even with a valid checksum',()=>{
    const h=helpers(),numbers={count:0,bytes:''};
    const invalid:unknown[]=[
      {root:[1,0],nodes:[[0,[[1,0]]]],numbers},
      {root:[1,0],nodes:[[1,[['constructor',[0,1]]]]],numbers},
      {root:[1,0],nodes:[[1,[['x',[0,1]],['x',[0,2]]]]],numbers},
      {root:[2,0],nodes:[],numbers},
    ];
    const depth:unknown[]=[[0,[[0,'end']]]];
    for(let i=1;i<40;i++)depth.push([0,[[1,i-1]]]);
    invalid.push({root:[1,39],nodes:depth,numbers});
    const bomb:unknown[]=[[0,[[0,'x'.repeat(1024*1024)]]]];
    for(let i=1;i<5;i++)bomb.push([0,[[1,i-1],[1,i-1]]]);
    invalid.push({root:[1,4],nodes:bomb,numbers});
    for(const graph of invalid)expect(()=>h.decode(h.forge(graph))).toThrow();
  });

  it('fails without truncating unsupported, executable or incompressible input',()=>{
    const h=helpers(),cycle:Record<string,unknown>={};cycle.self=cycle;
    for(const value of [cycle,new Date(),{x:()=>1},{x:NaN},{x:Infinity},{checkpointType:'fake'},
      {sparse:Array(64)},new Map([[true,'value']]),JSON.parse('{"__proto__":{}}')])expect(()=>h.encode(value)).toThrow();
    let seed=1;const text=Array.from({length:300_000},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;return String.fromCharCode(33+(seed>>>16)%90);
    }).join('');
    const source={text},before=source.text;
    expect(()=>h.encode(source)).toThrow('checkpoint_archive_capacity');
    expect(source.text).toBe(before);
  });
});

describe('shared reviewed-profile archive opt-in',()=>{
  function profile(source:unknown,archive:boolean){
    return new Function('source','archive',`
      const window={addEventListener(){},miraCancelNarration(){}};
      const document={addEventListener(){},getElementById(){return null;}};
      ${PROFILE_CHECKPOINT_RUNTIME}
      let state=source,writes=0,after=0,validations=0;
      installCheckpointProfile({schema:'exact-reviewed-program.v1',archive,ids:[],
        read:()=>state,write:values=>{writes++;state=values;},cancel(){},render(){},
        validate:values=>{validations++;return !Object.hasOwn(values,'checkpointArchive')&&Array.isArray(values.points);},
        after:values=>{if(Object.hasOwn(values,'checkpointArchive'))throw Error('envelope leaked to alias repair');after++;}
      });
      return {api:window.miraActivityCheckpoint,domain:()=>state,counters:()=>({writes,after,validations})};
    `)(source,archive) as {api:{capture():{schemaVersion:string;bindings:Record<string,unknown>;view:unknown};restore(value:unknown):boolean};
      domain():unknown;counters():{writes:number;after:number;validations:number}};
  }
  it('archives before the small value codec and validates/writes original values in two fresh worlds',()=>{
    const source={points:Array.from({length:5000},(_,i)=>[i*.01731,i*.02751]),history:[],complete:true};
    const first=profile(source,true),saved=first.api.capture();
    expect(saved.bindings).toHaveProperty('checkpointArchive');
    expect(activityState(saved)).toEqual(saved);
    for(let i=0;i<2;i++){
      const fresh=profile({points:[],history:[],complete:false},true);
      expect(fresh.api.restore(saved)).toBe(true);
      expect(fresh.domain()).toEqual(source);
      expect(fresh.api.capture()).toEqual(saved);
      expect(fresh.counters()).toEqual({writes:2,after:1,validations:1});
      const broken=structuredClone(saved);(broken.bindings.checkpointArchive as Archive).checksum='00000000';
      expect(fresh.api.restore(broken)).toBe(false);
      expect(fresh.domain()).toEqual(source);
      expect(fresh.counters()).toEqual({writes:2,after:1,validations:1});
    }
  });
  it('leaves the original small-domain wire representation unchanged by default',()=>{
    const small={points:[[1,2]],history:[],complete:false},current=profile(small,false),saved=current.api.capture();
    expect(saved.bindings).toEqual(small);
    expect(profile(small,false).api.restore(saved)).toBe(true);
  });
});
