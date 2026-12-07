/** Lossless archives for explicitly reviewed legacy programs with large undo or
 * evidence histories. Wire snapshots retain the ordinary bounded JSON API
 * limits. Expanded data has independent byte/node/depth bounds; it never runs
 * code, invokes game actions, drops work, or turns playback into learning credit.
 * Repeated JSON subtrees expand into separate objects, preserving undo isolation.
 * Float64 prediction is reversible XOR of IEEE bits, without coordinate rounding.
 */
export const ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME = String.raw`
  const checkpointArchiveRawLimit=8*1024*1024,checkpointArchiveWireLimit=208*1024;
  const checkpointArchiveNumericCache=new Map();let checkpointArchiveNumericChars=0,checkpointArchiveLastJson=null,checkpointArchiveLastResult=null;
  function checkpointArchivePackArray(shape,numbers){
    const bits=new DataView(new ArrayBuffer(8));let first=2166136261,second=2246822507;
    for(const n of numbers){bits.setFloat64(0,n,true);const low=bits.getUint32(0,true),high=bits.getUint32(4,true);
      first=Math.imul(Math.imul(first^low,16777619)^high,16777619)>>>0;
      second=Math.imul(Math.imul(second^low,3266489917)^high,3266489917)>>>0;}
    const key=shape.join(',')+':'+first.toString(16)+':'+second.toString(16),cached=checkpointArchiveNumericCache.get(key);
    // Hashes select a candidate only; every Float64 bit is compared before a
    // hit, so a collision or in-place stroke edit cannot reuse another work.
    if(cached&&cached.numbers.length===numbers.length&&numbers.every((n,i)=>Object.is(n,cached.numbers[i]))){
      checkpointArchiveNumericCache.delete(key);checkpointArchiveNumericCache.set(key,cached);return cached.marker;
    }
    if(cached){checkpointArchiveNumericChars-=cached.size;checkpointArchiveNumericCache.delete(key);}
    const result={checkpointType:'number-array',shape,bytes:checkpointArchiveNumberBytes(numbers,shape.length>1?shape.at(-1):1)};
    const size=key.length+numbers.length*8+result.bytes.length;
    if(size<=4*1024*1024){checkpointArchiveNumericCache.set(key,{marker:result,numbers:Float64Array.from(numbers),size});checkpointArchiveNumericChars+=size;
      while(checkpointArchiveNumericCache.size>32||checkpointArchiveNumericChars>4*1024*1024){const [oldKey,old]=checkpointArchiveNumericCache.entries().next().value;checkpointArchiveNumericChars-=old.size;checkpointArchiveNumericCache.delete(oldKey);}}
    return result;
  }
  function checkpointArchivePlain(v){return !!v&&typeof v==='object'&&!Array.isArray(v)
    &&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);}
  function checkpointArchiveExact(v,keys){return checkpointArchivePlain(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');}
  function checkpointArchiveNumberBytes(numbers,stride=1){
    const raw=new Uint8Array(numbers.length*8),view=new DataView(raw.buffer),planes=new Uint8Array(raw.length),prediction=new DataView(new ArrayBuffer(8));
    numbers.forEach((n,i)=>{
      const p=i>=2*stride?2*numbers[i-stride]-numbers[i-2*stride]:i>=stride?numbers[i-stride]:0;
      view.setFloat64(i*8,n,true);prediction.setFloat64(0,p,true);
      view.setUint32(i*8,view.getUint32(i*8,true)^prediction.getUint32(0,true),true);
      view.setUint32(i*8+4,view.getUint32(i*8+4,true)^prediction.getUint32(4,true),true);
    });
    for(let p=0;p<8;p++)for(let i=0;i<numbers.length;i++)planes[p*numbers.length+i]=raw[i*8+p];
    let binary='';for(const byte of planes)binary+=String.fromCharCode(byte);return btoa(binary);
  }
  function checkpointArchiveNumbers(count,base64,stride=1){
    if(!Number.isSafeInteger(count)||count<0||count>250000||typeof base64!=='string'||base64.length!==Math.ceil(count*8/3)*4
      ||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))throw Error('checkpoint_archive_vector');
    const binary=atob(base64);if(binary.length!==count*8)throw Error('checkpoint_archive_vector');
    const raw=new Uint8Array(binary.length),view=new DataView(raw.buffer),numbers=[],prediction=new DataView(new ArrayBuffer(8));
    for(let p=0;p<8;p++)for(let i=0;i<count;i++)raw[i*8+p]=binary.charCodeAt(p*count+i);
    for(let i=0;i<count;i++){
      const p=i>=2*stride?2*numbers[i-stride]-numbers[i-2*stride]:i>=stride?numbers[i-stride]:0;prediction.setFloat64(0,p,true);
      view.setUint32(i*8,view.getUint32(i*8,true)^prediction.getUint32(0,true),true);
      view.setUint32(i*8+4,view.getUint32(i*8+4,true)^prediction.getUint32(4,true),true);
      const n=view.getFloat64(i*8,true);if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)throw Error('checkpoint_archive_number');numbers.push(n);
    }return numbers;
  }
  function checkpointArchiveNumericArray(value){
    const numbers=[];
    function scan(v,depth){
      if(!Array.isArray(v)||!v.length||depth>4)return null;
      let childShape=null,kind=null;
      for(const item of v){
        const nextKind=Array.isArray(item)?'array':'number';if(kind&&kind!==nextKind)return null;kind=nextKind;
        if(Array.isArray(item)){const shape=scan(item,depth+1);if(!shape||childShape&&shape.join(',')!==childShape.join(','))return null;childShape=shape;}
        else{if(childShape||typeof item!=='number'||!Number.isFinite(item)||Math.abs(item)>Number.MAX_SAFE_INTEGER)return null;numbers.push(item);}
        if(numbers.length>250000)throw Error('checkpoint_archive_vector');
      }
      return childShape?[v.length,...childShape]:[v.length];
    }
    const shape=scan(value,0);return shape&&numbers.length>=64?{shape,numbers}:null;
  }
  function checkpointArchiveValue(value,decode=false,depth=0,budget={nodes:0,path:new Set(),bytes:0}){
    if(++budget.nodes>1000000||depth>32)throw Error('checkpoint_archive_complexity');
    const charge=n=>{budget.bytes+=n;if(budget.bytes>checkpointArchiveRawLimit)throw Error('checkpoint_archive_capacity');};
    if(value===null||typeof value==='boolean'){charge(6);return value;}
    if(typeof value==='number'){if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)throw Error('checkpoint_archive_number');if(!decode&&Object.is(value,-0))budget.negativeZeros?.push(budget.nodes);charge(String(value).length+1);return value;}
    if(typeof value==='string'){if(value.length>checkpointArchiveRawLimit)throw Error('checkpoint_archive_string');charge(new TextEncoder().encode(JSON.stringify(value)).length+1);return value;}
    if(budget.path.has(value))throw Error('checkpoint_archive_cycle');budget.path.add(value);
    const next=v=>checkpointArchiveValue(v,decode,depth+1,budget);
    try{
      if(!decode&&value instanceof Set){
        if(value.size>250000)throw Error('checkpoint_archive_collection');
        // The marker string and values array are real nodes in the serialized
        // graph; its members sit two levels below this original Set.
        budget.nodes+=2;if(budget.nodes>1000000||depth+1>32)throw Error('checkpoint_archive_complexity');
        return {checkpointType:'set',values:Array.from(value,v=>checkpointArchiveValue(v,false,depth+2,budget))};
      }
      if(!decode&&value instanceof Map){
        if(value.size>250000||![...value.keys()].every(key=>['string','number'].includes(typeof key)))throw Error('checkpoint_archive_map');
        // Each serialized entry also has a pair array, so key/value nodes are
        // three levels below the Map. Fail here if its archive cannot restore.
        budget.nodes+=2+value.size;if(budget.nodes>1000000||depth+1>32||value.size&&depth+2>32)throw Error('checkpoint_archive_complexity');
        return {checkpointType:'map',values:Array.from(value,entry=>entry.map(v=>checkpointArchiveValue(v,false,depth+3,budget)))};
      }
      if(Array.isArray(value)){
        if(value.length>250000)throw Error('checkpoint_archive_array');for(let i=0;i<value.length;i++)if(!Object.hasOwn(value,i))throw Error('checkpoint_archive_array');charge(value.length+2);
        if(!decode){const numeric=checkpointArchiveNumericArray(value);if(numeric){
          if(depth+2>32)throw Error('checkpoint_archive_complexity');
          budget.nodes+=numeric.numbers.length*2;if(budget.nodes>1000000)throw Error('checkpoint_archive_complexity');
          charge(numeric.numbers.length*8);
          return checkpointArchivePackArray(numeric.shape,numeric.numbers);
        }}return value.map(next);
      }
      if(!checkpointArchivePlain(value))throw Error('checkpoint_archive_type');
      if(decode&&Object.hasOwn(value,'checkpointType')){
        if(value.checkpointType==='number-array'){
          if(!checkpointArchiveExact(value,['checkpointType','shape','bytes'])||!Array.isArray(value.shape)||!value.shape.length||value.shape.length>5
            ||!value.shape.every(n=>Number.isSafeInteger(n)&&n>0&&n<=250000))throw Error('checkpoint_archive_vector');
          const count=value.shape.reduce((a,b)=>a*b,1);if(count>250000)throw Error('checkpoint_archive_vector');
          const numbers=checkpointArchiveNumbers(count,value.bytes,value.shape.length>1?value.shape.at(-1):1);budget.nodes+=count*2;
          if(budget.nodes>1000000)throw Error('checkpoint_archive_complexity');charge(numbers.length*8);
          let offset=0;const build=i=>Array.from({length:value.shape[i]},()=>i===value.shape.length-1?numbers[offset++]:build(i+1));return build(0);
        }
        if(!checkpointArchiveExact(value,['checkpointType','values'])||!Array.isArray(value.values))throw Error('checkpoint_archive_collection');
        if(value.checkpointType==='set'){const items=value.values.map(next),result=new Set(items);if(result.size!==items.length)throw Error('checkpoint_archive_duplicate');return result;}
        if(value.checkpointType==='map'){
          if(!value.values.every(p=>Array.isArray(p)&&p.length===2&&['string','number'].includes(typeof p[0])))throw Error('checkpoint_archive_map');
          const pairs=value.values.map(p=>p.map(next)),result=new Map(pairs);if(result.size!==pairs.length)throw Error('checkpoint_archive_duplicate');return result;
        }throw Error('checkpoint_archive_collection');
      }
      const result={};
      for(const key of Object.keys(value)){
        if(!key||key.length>128||['__proto__','prototype','constructor','checkpointType'].includes(key))throw Error('checkpoint_archive_key');
        charge(key.length+4);result[key]=next(value[key]);
      }return result;
    }finally{budget.path.delete(value);}
  }
  function checkpointArchiveCrc(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return((crc^0xffffffff)>>>0).toString(16).padStart(8,'0');}
  function checkpointArchiveIntern(value){
    const nodes=[],dictionary=new Map(),numbers=[],numberIds=new Map();
    function edge(item){
      if(typeof item==='number'){
        const key=Object.is(item,-0)?'-0':item;let index=numberIds.get(key);
        if(index===undefined){index=numbers.length;numberIds.set(key,index);numbers.push(item);}return [2,index];
      }
      if(item===null||typeof item!=='object')return [0,item];
      const node=Array.isArray(item)?[0,item.map(edge)]:[1,Object.entries(item).map(([key,v])=>[key,edge(v)])];
      const signature=JSON.stringify(node);let index=dictionary.get(signature);
      if(index===undefined){index=nodes.length;dictionary.set(signature,index);nodes.push(node);}return [1,index];
    }
    const root=edge(value);return {root,nodes,numbers:{count:numbers.length,bytes:checkpointArchiveNumberBytes(numbers)}};
  }
  function checkpointArchiveExpand(graph){
    if(!checkpointArchiveExact(graph,['root','nodes','numbers'])||!Array.isArray(graph.nodes)||graph.nodes.length>250000
      ||!checkpointArchiveExact(graph.numbers,['count','bytes'])||!Number.isSafeInteger(graph.numbers.count)||graph.numbers.count<0||graph.numbers.count>250000
      ||typeof graph.numbers.bytes!=='string'||graph.numbers.bytes.length!==Math.ceil(graph.numbers.count*8/3)*4
      ||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(graph.numbers.bytes))throw Error('checkpoint_archive_graph');
    const numbers=checkpointArchiveNumbers(graph.numbers.count,graph.numbers.bytes);
    let count=0,bytes=0;
    function charge(size){bytes+=size;if(bytes>checkpointArchiveRawLimit)throw Error('checkpoint_archive_capacity');}
    function literal(item){
      if(item===null||typeof item==='boolean')return true;
      if(typeof item==='number')return Number.isFinite(item)&&Math.abs(item)<=Number.MAX_SAFE_INTEGER;
      return typeof item==='string'&&item.length<=checkpointArchiveRawLimit;
    }
    function validEdge(item,parent){return Array.isArray(item)&&item.length===2&&(item[0]===0&&literal(item[1])
      ||item[0]===1&&Number.isSafeInteger(item[1])&&item[1]>=0&&item[1]<parent
      ||item[0]===2&&Number.isSafeInteger(item[1])&&item[1]>=0&&item[1]<numbers.length);}
    for(let i=0;i<graph.nodes.length;i++){
      const node=graph.nodes[i];
      if(!Array.isArray(node)||node.length!==2||![0,1].includes(node[0])||!Array.isArray(node[1]))throw Error('checkpoint_archive_graph');
      if(node[0]===0){if(!node[1].every(item=>validEdge(item,i)))throw Error('checkpoint_archive_graph');}
      else{
        const keys=new Set();
        for(const pair of node[1]){
          if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!pair[0]||pair[0].length>128
            ||['__proto__','prototype','constructor'].includes(pair[0])||keys.has(pair[0])||!validEdge(pair[1],i))throw Error('checkpoint_archive_graph');
          keys.add(pair[0]);
        }
      }
    }
    if(!validEdge(graph.root,graph.nodes.length))throw Error('checkpoint_archive_graph');
    function expand(edge,depth){
      if(++count>1000000||depth>32)throw Error('checkpoint_archive_complexity');
      if(edge[0]===0){charge(new TextEncoder().encode(JSON.stringify(edge[1])).length);return edge[1];}
      if(edge[0]===2){charge(String(numbers[edge[1]]).length);return numbers[edge[1]];}
      const [kind,items]=graph.nodes[edge[1]];charge(2+Math.max(0,items.length-1));
      if(kind===0)return items.map(item=>expand(item,depth+1));
      const result={};for(const [key,value]of items){charge(new TextEncoder().encode(JSON.stringify(key)).length+1);result[key]=expand(value,depth+1);}return result;
    }
    return expand(graph.root,0);
  }
  function checkpointArchiveCompress(bytes){
    const table=new Uint32Array(65536),out=new Uint8Array(bytes.length+Math.ceil(bytes.length/15)+16);
    const hash=i=>Math.imul((bytes[i]|bytes[i+1]<<8|bytes[i+2]<<16|bytes[i+3]<<24)>>>0,2654435761)>>>16;
    let i=0,anchor=0,offset=0;
    function extra(value){while(value>=255){out[offset++]=255;value-=255;}out[offset++]=value;}
    while(i+4<=bytes.length){
      const key=hash(i),ref=table[key]-1;table[key]=i+1;
      if(ref<0||i-ref>16777215||bytes[ref]!==bytes[i]||bytes[ref+1]!==bytes[i+1]||bytes[ref+2]!==bytes[i+2]||bytes[ref+3]!==bytes[i+3]){i++;continue;}
      let match=4;while(i+match<bytes.length&&bytes[ref+match]===bytes[i+match])match++;
      const literals=i-anchor,body=match-4;
      out[offset++]=Math.min(15,literals)*16+Math.min(15,body);
      if(literals>=15)extra(literals-15);
      out.set(bytes.subarray(anchor,i),offset);offset+=literals;
      const distance=i-ref;out[offset++]=distance&255;out[offset++]=(distance>>>8)&255;out[offset++]=distance>>>16;
      if(body>=15)extra(body-15);
      for(let k=i+1;k<i+match&&k+4<=bytes.length;k++)table[hash(k)]=k+1;
      i+=match;anchor=i;
    }
    if(anchor<bytes.length){const length=bytes.length-anchor;out[offset++]=Math.min(15,length)*16;
      if(length>=15)extra(length-15);out.set(bytes.subarray(anchor),offset);offset+=length;}
    return out.subarray(0,offset);
  }
  function checkpointArchiveInflate(bytes,length){
    const out=new Uint8Array(length);let i=0,offset=0;
    function extent(base){if(base!==15)return base;let byte;do{if(i>=bytes.length)throw Error('checkpoint_archive_stream');byte=bytes[i++];base+=byte;}while(byte===255);return base;}
    while(i<bytes.length){
      const token=bytes[i++],literals=extent(token>>>4);
      if(i+literals>bytes.length||offset+literals>out.length)throw Error('checkpoint_archive_length');
      out.set(bytes.subarray(i,i+literals),offset);i+=literals;offset+=literals;
      if(i===bytes.length)break;if(i+3>bytes.length)throw Error('checkpoint_archive_stream');
      const distance=bytes[i++]|bytes[i++]<<8|bytes[i++]<<16;
      if(!distance||distance>offset)throw Error('checkpoint_archive_stream');
      const match=extent(token&15)+4;
      if(offset+match>out.length)throw Error('checkpoint_archive_length');
      for(let j=0;j<match;j++){out[offset]=out[offset-distance];offset++;}
    }
    if(offset!==out.length)throw Error('checkpoint_archive_length');return out;
  }
  function checkpointArchiveEncode(value){
    const budget={nodes:0,path:new Set(),bytes:0,negativeZeros:[]};
    const normalized=checkpointArchiveValue(value,false,0,budget),json=JSON.stringify(normalized);
    // Ordinary JSON merges -0 with +0. Their deterministic traversal offsets
    // distinguish the private equality key without serializing large worlds
    // twice. Numeric vectors already encode every IEEE bit in their bytes.
    const cacheJson=budget.negativeZeros.join(',')+':'+json;
    if(cacheJson===checkpointArchiveLastJson)return {...checkpointArchiveLastResult,chunks:checkpointArchiveLastResult.chunks.slice()};
    const plain=new TextEncoder().encode(json);
    if(plain.length>checkpointArchiveRawLimit)throw Error('checkpoint_archive_capacity');
    const bytes=new TextEncoder().encode(JSON.stringify(checkpointArchiveIntern(normalized)));
    if(!bytes.length||bytes.length>checkpointArchiveRawLimit)throw Error('checkpoint_archive_capacity');
    const compressed=checkpointArchiveCompress(bytes);
    let binary='';for(const byte of compressed)binary+=String.fromCharCode(byte);
    const base64=btoa(binary),chunks=[];for(let i=0;i<base64.length;i+=12000)chunks.push(base64.slice(i,i+12000));
    const result={version:1,codec:'mira-lz77',byteLength:bytes.length,checksum:checkpointArchiveCrc(bytes),chunks};
    if(JSON.stringify(result).length>checkpointArchiveWireLimit)throw Error('checkpoint_archive_capacity');
    checkpointArchiveLastJson=cacheJson;checkpointArchiveLastResult=result;return {...result,chunks:result.chunks.slice()};
  }
  function checkpointArchiveDecode(archive){
    if(!checkpointArchiveExact(archive,['version','codec','byteLength','checksum','chunks'])||archive.version!==1||archive.codec!=='mira-lz77'
      ||!Number.isSafeInteger(archive.byteLength)||archive.byteLength<1||archive.byteLength>checkpointArchiveRawLimit
      ||typeof archive.checksum!=='string'||!/^[a-f0-9]{8}$/.test(archive.checksum)||!Array.isArray(archive.chunks)
      ||archive.chunks.length<1||archive.chunks.length>18||!archive.chunks.every(c=>typeof c==='string'&&c.length>0&&c.length<=12000)
      ||JSON.stringify(archive).length>checkpointArchiveWireLimit)throw Error('checkpoint_archive_invalid');
    const base64=archive.chunks.join('');
    if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))throw Error('checkpoint_archive_base64');
    const binary=atob(base64),compressed=Uint8Array.from(binary,c=>c.charCodeAt(0));
    const out=checkpointArchiveInflate(compressed,archive.byteLength);
    if(checkpointArchiveCrc(out)!==archive.checksum)throw Error('checkpoint_archive_integrity');
    const json=new TextDecoder('utf-8',{fatal:true}).decode(out);
    return checkpointArchiveValue(checkpointArchiveExpand(JSON.parse(json)),true);
  }
`;
